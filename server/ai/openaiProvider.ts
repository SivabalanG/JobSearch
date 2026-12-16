import type {
  AiTokenUsage,
  AnalyzeBatchItemResult,
  DiscoveredJob,
  JobExpectations,
  StaticCandidateProfile,
} from '../../src/types.ts';
import { AiServiceError } from './errors.ts';
import {
  BATCH_JOB_EVALUATION_SCHEMA,
  BATCH_JOB_SYSTEM_INSTRUCTION,
  SINGLE_JOB_EVALUATION_SCHEMA,
  SINGLE_JOB_SYSTEM_INSTRUCTION,
  buildBatchJobPrompt,
  buildSingleJobPrompt,
  estimateCostUsd,
  parseJsonSafe,
  toStrictOpenAiSchema,
} from './promptBuilder.ts';
import {
  type RawGeminiRecruitmentResponse,
  validateAndNormalizeEvaluation,
} from './scoringRubric.ts';
import type {
  AiProvider,
  AiProviderHealthCheckResult,
  AiProviderStatus,
  AnalyzedAndMatchedJob,
  BatchAnalysisExecutionResult,
} from './types.ts';

const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
const OPENAI_BASE_URL = 'https://api.openai.com/v1';

function getApiKey(): string {
  return (process.env.OPENAI_API_KEY || '').trim();
}

function parseRetryAfterMs(headers: Headers): number | null {
  const raw = headers.get('retry-after');
  if (!raw) return null;
  const sec = Number(raw);
  if (Number.isFinite(sec) && sec > 0) {
    return Math.min(12000, Math.round(sec * 1000));
  }
  return null;
}

interface OpenAiChatResponse {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string;
      refusal?: string;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: {
    message?: string;
    type?: string;
    code?: string;
  };
}

async function callOpenAiChat(params: {
  model: string;
  systemInstruction: string;
  prompt: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxAttempts?: number;
  timeoutMs?: number;
}): Promise<{
  content: string;
  modelUsed: string;
  tokenUsage: AiTokenUsage;
  durationMs: number;
}> {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new AiServiceError(
      'OPENAI_API_KEY is not configured in Settings → Secrets.',
      503,
      'MISSING_API_KEY',
      false
    );
  }

  const maxAttempts = params.maxAttempts ?? 3;
  const timeoutMs = params.timeoutMs ?? 42000;
  const strictSchema = toStrictOpenAiSchema(params.schema);
  let lastError: AiServiceError | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = Date.now();

    try {
      const res = await fetch(`${OPENAI_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: params.model,
          temperature: 0.1,
          messages: [
            { role: 'system', content: params.systemInstruction },
            { role: 'user', content: params.prompt },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: params.schemaName,
              strict: true,
              schema: strictSchema,
            },
          },
        }),
        signal: controller.signal,
      });

      const durationMs = Date.now() - started;
      const body = (await res.json().catch(() => ({}))) as OpenAiChatResponse;

      if (!res.ok) {
        const errMsg = body?.error?.message || `HTTP ${res.status}`;
        const errCode = body?.error?.code || body?.error?.type || '';
        const isInsufficientQuota =
          errCode === 'insufficient_quota' ||
          errMsg.toLowerCase().includes('exceeded your current quota');

        const retryable =
          !isInsufficientQuota &&
          (res.status === 429 || (res.status >= 500 && res.status <= 599));

        lastError = new AiServiceError(
          isInsufficientQuota
            ? 'OpenAI API quota exceeded (insufficient_quota). ChatGPT Plus/Pro does not include API credits; check OpenAI API billing.'
            : res.status === 401
            ? 'OpenAI API key was rejected (401). Check OPENAI_API_KEY in Settings → Secrets.'
            : `OpenAI error (${res.status}): ${errMsg.slice(0, 200)}`,
          res.status,
          isInsufficientQuota
            ? 'INSUFFICIENT_QUOTA'
            : res.status === 401
            ? 'INVALID_API_KEY'
            : res.status === 429
            ? 'RATE_LIMITED'
            : 'OPENAI_UPSTREAM_ERROR',
          retryable || isInsufficientQuota
        );

        console.warn(
          `[OpenAI] ${params.model} attempt ${attempt}/${maxAttempts} failed (${res.status} ${errCode}): ${errMsg.slice(0, 160)}`
        );

        if (!retryable || attempt >= maxAttempts) {
          throw lastError;
        }

        const backoff =
          parseRetryAfterMs(res.headers) ??
          Math.min(10000, 1200 * 2 ** (attempt - 1));
        await new Promise((r) => setTimeout(r, backoff));
        continue;
      }

      const content = body.choices?.[0]?.message?.content;
      if (!content) {
        throw new AiServiceError(
          body.choices?.[0]?.message?.refusal ||
            'OpenAI returned empty content.',
          502,
          'EMPTY_AI_RESPONSE',
          true
        );
      }

      const tokenUsage: AiTokenUsage = {
        inputTokens: body.usage?.prompt_tokens ?? 0,
        outputTokens: body.usage?.completion_tokens ?? 0,
        totalTokens: body.usage?.total_tokens ?? 0,
      };
      const modelUsed = body.model || params.model;

      console.log(
        `[OpenAI] ${params.schemaName} succeeded on ${modelUsed} in ${durationMs}ms (tokens: in=${tokenUsage.inputTokens}, out=${tokenUsage.outputTokens}, total=${tokenUsage.totalTokens})`
      );

      return { content, modelUsed, tokenUsage, durationMs };
    } catch (err) {
      if (err instanceof AiServiceError) {
        if (!err.retryable || attempt >= maxAttempts) throw err;
        lastError = err;
      } else if ((err as { name?: string })?.name === 'AbortError') {
        lastError = new AiServiceError(
          `OpenAI call (${params.model}) exceeded ${Math.round(
            timeoutMs / 1000
          )}s timeout.`,
          504,
          'OPENAI_TIMEOUT',
          true
        );
        if (attempt >= maxAttempts) throw lastError;
      } else {
        lastError = new AiServiceError(
          `OpenAI network failure: ${
            err instanceof Error ? err.message : String(err)
          }`,
          502,
          'OPENAI_NETWORK_ERROR',
          true
        );
        if (attempt >= maxAttempts) throw lastError;
      }
      await new Promise((r) => setTimeout(r, 1200 * 2 ** (attempt - 1)));
    } finally {
      clearTimeout(timer);
    }
  }

  throw (
    lastError ??
    new AiServiceError('OpenAI request failed.', 502, 'OPENAI_ERROR', true)
  );
}

export class OpenAiProvider implements AiProvider {
  readonly id = 'openai' as const;
  readonly name = 'OpenAI';
  readonly defaultModel = DEFAULT_OPENAI_MODEL;

  isKeyConfigured(): boolean {
    return getApiKey().length > 0;
  }

  getStatus(modelOverride?: string): AiProviderStatus {
    const configured = this.isKeyConfigured();
    const model = modelOverride || DEFAULT_OPENAI_MODEL;
    return {
      configured,
      provider: 'openai',
      model,
      message: configured
        ? `OpenAI API key present (${model}).`
        : 'OPENAI_API_KEY is not configured in Settings → Secrets.',
    };
  }

  async testConnection(
    modelOverride?: string
  ): Promise<AiProviderHealthCheckResult> {
    const testedModel = modelOverride || DEFAULT_OPENAI_MODEL;
    const checkedAt = new Date().toISOString();
    const apiKey = getApiKey();

    if (!apiKey) {
      return {
        providerId: 'openai',
        keyConfigured: false,
        connectionState: 'requires_config',
        testedModel,
        message: 'OPENAI_API_KEY is not configured in Settings → Secrets.',
        checkedAt,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(
        `${OPENAI_BASE_URL}/models/${encodeURIComponent(testedModel)}`,
        {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: controller.signal,
        }
      );

      if (res.ok) {
        return {
          providerId: 'openai',
          keyConfigured: true,
          connectionState: 'connected',
          testedModel,
          message: `OpenAI API key verified and model "${testedModel}" is accessible.`,
          checkedAt,
        };
      }

      const body = (await res.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      return {
        providerId: 'openai',
        keyConfigured: true,
        connectionState: 'error',
        testedModel,
        message:
          res.status === 401
            ? 'OpenAI API key rejected (401 Unauthorized).'
            : res.status === 404
            ? `OpenAI key valid, but model "${testedModel}" was not found for this account.`
            : body.error?.message || `OpenAI returned HTTP ${res.status}.`,
        checkedAt,
      };
    } catch (err) {
      return {
        providerId: 'openai',
        keyConfigured: true,
        connectionState: 'error',
        testedModel,
        message:
          err instanceof Error
            ? `OpenAI connection check failed: ${err.message}`
            : 'OpenAI connection check failed.',
        checkedAt,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async analyzeAndMatchJob(
    profile: StaticCandidateProfile,
    expectations: JobExpectations,
    job: DiscoveredJob,
    modelOverride?: string
  ): Promise<AnalyzedAndMatchedJob> {
    const model = modelOverride || DEFAULT_OPENAI_MODEL;
    const prompt = buildSingleJobPrompt(profile, expectations, job);
    const res = await callOpenAiChat({
      model,
      systemInstruction: SINGLE_JOB_SYSTEM_INSTRUCTION,
      prompt,
      schemaName: 'single_job_evaluation',
      schema: SINGLE_JOB_EVALUATION_SCHEMA,
    });

    const parsed = parseJsonSafe<RawGeminiRecruitmentResponse>(
      res.content,
      `job evaluation for ${job.company}`,
      'OpenAI'
    );
    const costUsd = estimateCostUsd('openai', res.modelUsed, res.tokenUsage);
    const validated = validateAndNormalizeEvaluation(
      parsed,
      profile,
      expectations,
      job,
      `OpenAI (${res.modelUsed})`,
      {
        providerUsed: 'openai',
        modelUsed: res.modelUsed,
        tokenUsage: res.tokenUsage,
        processingDurationMs: res.durationMs,
        estimatedCostUsd: costUsd,
      }
    );

    return {
      ...validated,
      providerUsed: 'openai',
      modelUsed: res.modelUsed,
      tokenUsage: res.tokenUsage,
      processingDurationMs: res.durationMs,
      estimatedCostUsd: costUsd,
    };
  }

  async analyzeAndMatchJobsBatch(
    profile: StaticCandidateProfile,
    expectations: JobExpectations,
    jobs: DiscoveredJob[],
    modelOverride?: string
  ): Promise<BatchAnalysisExecutionResult> {
    const model = modelOverride || DEFAULT_OPENAI_MODEL;
    const cappedJobs = jobs.slice(0, 3);
    const totalUsage: AiTokenUsage = {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
    };
    const items: AnalyzeBatchItemResult[] = [];
    const batchStart = Date.now();

    if (cappedJobs.length === 0) {
      return {
        items,
        providerUsed: 'openai',
        modelUsed: model,
        tokenUsage: totalUsage,
        processingDurationMs: 0,
        estimatedCostUsd: 0,
      };
    }

    const prompt = buildBatchJobPrompt(profile, expectations, cappedJobs);
    const res = await callOpenAiChat({
      model,
      systemInstruction: BATCH_JOB_SYSTEM_INSTRUCTION,
      prompt,
      schemaName: 'batch_job_evaluation',
      schema: BATCH_JOB_EVALUATION_SCHEMA,
    });

    totalUsage.inputTokens += res.tokenUsage.inputTokens;
    totalUsage.outputTokens += res.tokenUsage.outputTokens;
    totalUsage.totalTokens += res.tokenUsage.totalTokens;

    const parsed = parseJsonSafe<{
      evaluations?: Array<RawGeminiRecruitmentResponse & { jobId?: string }>;
    }>(res.content, 'batch job evaluation', 'OpenAI');

    const returnedById = new Map<string, RawGeminiRecruitmentResponse>();
    for (const rawItem of parsed.evaluations || []) {
      if (rawItem.jobId) returnedById.set(rawItem.jobId, rawItem);
    }

    const perJobDuration = Math.round(res.durationMs / cappedJobs.length);
    const totalCost = estimateCostUsd('openai', res.modelUsed, totalUsage);
    const perJobCost =
      totalCost !== null
        ? Number((totalCost / cappedJobs.length).toFixed(6))
        : null;
    const perJobUsage: AiTokenUsage = {
      inputTokens: Math.round(totalUsage.inputTokens / cappedJobs.length),
      outputTokens: Math.round(totalUsage.outputTokens / cappedJobs.length),
      totalTokens: Math.round(totalUsage.totalTokens / cappedJobs.length),
    };

    for (const job of cappedJobs) {
      const rawItem = returnedById.get(job.id);
      if (!rawItem) {
        items.push({
          jobId: job.id,
          ok: false,
          providerUsed: 'openai',
          modelUsed: res.modelUsed,
          error: 'OpenAI batch response omitted this jobId.',
        });
        continue;
      }

      const normalized = validateAndNormalizeEvaluation(
        rawItem,
        profile,
        expectations,
        job,
        `OpenAI (${res.modelUsed})`,
        {
          providerUsed: 'openai',
          modelUsed: res.modelUsed,
          tokenUsage: perJobUsage,
          processingDurationMs: perJobDuration,
          estimatedCostUsd: perJobCost,
        }
      );

      items.push({
        jobId: job.id,
        ok: true,
        extractedRequiredSkills: normalized.extractedRequiredSkills,
        extractedPreferredSkills: normalized.extractedPreferredSkills,
        extractedResponsibilities: normalized.extractedResponsibilities,
        evaluation: normalized.evaluation,
        providerUsed: 'openai',
        modelUsed: res.modelUsed,
        tokenUsage: perJobUsage,
        processingDurationMs: perJobDuration,
        estimatedCostUsd: perJobCost,
      });
    }

    return {
      items,
      providerUsed: 'openai',
      modelUsed: res.modelUsed,
      tokenUsage: totalUsage,
      processingDurationMs: Date.now() - batchStart,
      estimatedCostUsd: estimateCostUsd('openai', res.modelUsed, totalUsage),
    };
  }
}
