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

const DEFAULT_CLAUDE_MODEL = 'claude-3-5-haiku-latest';
const ANTHROPIC_BASE_URL = 'https://api.anthropic.com/v1';
const ANTHROPIC_VERSION = '2023-06-01';

function getApiKey(): string {
  return (process.env.ANTHROPIC_API_KEY || '').trim();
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

interface AnthropicMessagesResponse {
  model?: string;
  content?: Array<{
    type: string;
    name?: string;
    input?: unknown;
    text?: string;
  }>;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
  error?: {
    type?: string;
    message?: string;
  };
}

async function callAnthropicMessages<T>(params: {
  model: string;
  systemInstruction: string;
  prompt: string;
  toolName: string;
  toolDescription: string;
  inputSchema: Record<string, unknown>;
  maxAttempts?: number;
  timeoutMs?: number;
}): Promise<{
  inputJson: T;
  modelUsed: string;
  tokenUsage: AiTokenUsage;
  durationMs: number;
}> {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new AiServiceError(
      'ANTHROPIC_API_KEY is not configured in Settings → Secrets.',
      503,
      'MISSING_API_KEY',
      false
    );
  }

  const maxAttempts = params.maxAttempts ?? 3;
  const timeoutMs = params.timeoutMs ?? 45000;
  let lastError: AiServiceError | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = Date.now();

    try {
      const res = await fetch(`${ANTHROPIC_BASE_URL}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        body: JSON.stringify({
          model: params.model,
          max_tokens: 4096,
          temperature: 0.1,
          system: params.systemInstruction,
          messages: [{ role: 'user', content: params.prompt }],
          tools: [
            {
              name: params.toolName,
              description: params.toolDescription,
              input_schema: params.inputSchema,
            },
          ],
          tool_choice: { type: 'tool', name: params.toolName },
        }),
        signal: controller.signal,
      });

      const durationMs = Date.now() - started;
      const body = (await res
        .json()
        .catch(() => ({}))) as AnthropicMessagesResponse;

      if (!res.ok) {
        const errMsg = body?.error?.message || `HTTP ${res.status}`;
        const errType = body?.error?.type || '';
        const isCreditExhausted =
          errMsg.toLowerCase().includes('credit balance') ||
          errMsg.toLowerCase().includes('billing');
        const retryable =
          !isCreditExhausted &&
          (res.status === 429 ||
            res.status === 529 ||
            (res.status >= 500 && res.status <= 599));

        lastError = new AiServiceError(
          isCreditExhausted
            ? 'Anthropic API credit balance is too low. Claude Pro consumer plans do not include API credits; check Anthropic Console billing.'
            : res.status === 401
            ? 'Anthropic API key was rejected (401). Check ANTHROPIC_API_KEY in Settings → Secrets.'
            : `Claude error (${res.status}): ${errMsg.slice(0, 200)}`,
          res.status,
          isCreditExhausted
            ? 'INSUFFICIENT_QUOTA'
            : res.status === 401
            ? 'INVALID_API_KEY'
            : res.status === 429
            ? 'RATE_LIMITED'
            : 'CLAUDE_UPSTREAM_ERROR',
          retryable || isCreditExhausted
        );

        console.warn(
          `[Claude] ${params.model} attempt ${attempt}/${maxAttempts} failed (${res.status} ${errType}): ${errMsg.slice(0, 160)}`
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

      const toolUse = (body.content || []).find(
        (block) => block.type === 'tool_use' && block.name === params.toolName
      );

      if (!toolUse || !toolUse.input || typeof toolUse.input !== 'object') {
        throw new AiServiceError(
          'Claude did not return structured tool output.',
          502,
          'INVALID_AI_JSON',
          true
        );
      }

      const inTok = body.usage?.input_tokens ?? 0;
      const outTok = body.usage?.output_tokens ?? 0;
      const tokenUsage: AiTokenUsage = {
        inputTokens: inTok,
        outputTokens: outTok,
        totalTokens: inTok + outTok,
      };
      const modelUsed = body.model || params.model;

      console.log(
        `[Claude] ${params.toolName} succeeded on ${modelUsed} in ${durationMs}ms (tokens: in=${tokenUsage.inputTokens}, out=${tokenUsage.outputTokens}, total=${tokenUsage.totalTokens})`
      );

      return {
        inputJson: toolUse.input as T,
        modelUsed,
        tokenUsage,
        durationMs,
      };
    } catch (err) {
      if (err instanceof AiServiceError) {
        if (!err.retryable || attempt >= maxAttempts) throw err;
        lastError = err;
      } else if ((err as { name?: string })?.name === 'AbortError') {
        lastError = new AiServiceError(
          `Claude call (${params.model}) exceeded ${Math.round(
            timeoutMs / 1000
          )}s timeout.`,
          504,
          'CLAUDE_TIMEOUT',
          true
        );
        if (attempt >= maxAttempts) throw lastError;
      } else {
        lastError = new AiServiceError(
          `Claude network failure: ${
            err instanceof Error ? err.message : String(err)
          }`,
          502,
          'CLAUDE_NETWORK_ERROR',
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
    new AiServiceError('Claude request failed.', 502, 'CLAUDE_ERROR', true)
  );
}

export class AnthropicProvider implements AiProvider {
  readonly id = 'claude' as const;
  readonly name = 'Anthropic Claude';
  readonly defaultModel = DEFAULT_CLAUDE_MODEL;

  isKeyConfigured(): boolean {
    return getApiKey().length > 0;
  }

  getStatus(modelOverride?: string): AiProviderStatus {
    const configured = this.isKeyConfigured();
    const model = modelOverride || DEFAULT_CLAUDE_MODEL;
    return {
      configured,
      provider: 'claude',
      model,
      message: configured
        ? `Anthropic API key present (${model}).`
        : 'ANTHROPIC_API_KEY is not configured in Settings → Secrets.',
    };
  }

  async testConnection(
    modelOverride?: string
  ): Promise<AiProviderHealthCheckResult> {
    const testedModel = modelOverride || DEFAULT_CLAUDE_MODEL;
    const checkedAt = new Date().toISOString();
    const apiKey = getApiKey();

    if (!apiKey) {
      return {
        providerId: 'claude',
        keyConfigured: false,
        connectionState: 'requires_config',
        testedModel,
        message: 'ANTHROPIC_API_KEY is not configured in Settings → Secrets.',
        checkedAt,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(`${ANTHROPIC_BASE_URL}/models`, {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        },
        signal: controller.signal,
      });

      if (res.ok) {
        return {
          providerId: 'claude',
          keyConfigured: true,
          connectionState: 'connected',
          testedModel,
          message: `Anthropic API key verified (${testedModel} selected).`,
          checkedAt,
        };
      }

      const body = (await res.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      return {
        providerId: 'claude',
        keyConfigured: true,
        connectionState: 'error',
        testedModel,
        message:
          res.status === 401
            ? 'Anthropic API key rejected (401 Unauthorized).'
            : body.error?.message || `Anthropic returned HTTP ${res.status}.`,
        checkedAt,
      };
    } catch (err) {
      return {
        providerId: 'claude',
        keyConfigured: true,
        connectionState: 'error',
        testedModel,
        message:
          err instanceof Error
            ? `Anthropic connection check failed: ${err.message}`
            : 'Anthropic connection check failed.',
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
    const model = modelOverride || DEFAULT_CLAUDE_MODEL;
    const prompt = buildSingleJobPrompt(profile, expectations, job);
    const res = await callAnthropicMessages<RawGeminiRecruitmentResponse>({
      model,
      systemInstruction: SINGLE_JOB_SYSTEM_INSTRUCTION,
      prompt,
      toolName: 'submit_job_evaluation',
      toolDescription:
        'Submit structured 40/25/15/10/10 rubric evaluation for a single job listing.',
      inputSchema: SINGLE_JOB_EVALUATION_SCHEMA,
    });

    const costUsd = estimateCostUsd('claude', res.modelUsed, res.tokenUsage);
    const validated = validateAndNormalizeEvaluation(
      res.inputJson,
      profile,
      expectations,
      job,
      `Claude (${res.modelUsed})`,
      {
        providerUsed: 'claude',
        modelUsed: res.modelUsed,
        tokenUsage: res.tokenUsage,
        processingDurationMs: res.durationMs,
        estimatedCostUsd: costUsd,
      }
    );

    return {
      ...validated,
      providerUsed: 'claude',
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
    const model = modelOverride || DEFAULT_CLAUDE_MODEL;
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
        providerUsed: 'claude',
        modelUsed: model,
        tokenUsage: totalUsage,
        processingDurationMs: 0,
        estimatedCostUsd: 0,
      };
    }

    const prompt = buildBatchJobPrompt(profile, expectations, cappedJobs);
    const res = await callAnthropicMessages<{
      evaluations?: Array<RawGeminiRecruitmentResponse & { jobId?: string }>;
    }>({
      model,
      systemInstruction: BATCH_JOB_SYSTEM_INSTRUCTION,
      prompt,
      toolName: 'submit_batch_job_evaluations',
      toolDescription:
        'Submit structured 40/25/15/10/10 rubric evaluations for all jobIds in the batch.',
      inputSchema: BATCH_JOB_EVALUATION_SCHEMA,
    });

    totalUsage.inputTokens += res.tokenUsage.inputTokens;
    totalUsage.outputTokens += res.tokenUsage.outputTokens;
    totalUsage.totalTokens += res.tokenUsage.totalTokens;

    const returnedById = new Map<string, RawGeminiRecruitmentResponse>();
    for (const rawItem of res.inputJson.evaluations || []) {
      if (rawItem.jobId) returnedById.set(rawItem.jobId, rawItem);
    }

    const perJobDuration = Math.round(res.durationMs / cappedJobs.length);
    const totalCost = estimateCostUsd('claude', res.modelUsed, totalUsage);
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
          providerUsed: 'claude',
          modelUsed: res.modelUsed,
          error: 'Claude batch response omitted this jobId.',
        });
        continue;
      }

      const normalized = validateAndNormalizeEvaluation(
        rawItem,
        profile,
        expectations,
        job,
        `Claude (${res.modelUsed})`,
        {
          providerUsed: 'claude',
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
        providerUsed: 'claude',
        modelUsed: res.modelUsed,
        tokenUsage: perJobUsage,
        processingDurationMs: perJobDuration,
        estimatedCostUsd: perJobCost,
      });
    }

    return {
      items,
      providerUsed: 'claude',
      modelUsed: res.modelUsed,
      tokenUsage: totalUsage,
      processingDurationMs: Date.now() - batchStart,
      estimatedCostUsd: estimateCostUsd('claude', res.modelUsed, totalUsage),
    };
  }
}
