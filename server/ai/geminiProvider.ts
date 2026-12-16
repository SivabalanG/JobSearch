import { GoogleGenAI } from '@google/genai';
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

export { AiServiceError };

const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';

function getApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

function createClient(): GoogleGenAI {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new AiServiceError(
      'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in AI Studio Settings → Secrets.',
      503,
      'MISSING_API_KEY',
      false
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 35000,
    },
  });
}

function extractRetryAfterMs(err: unknown): number | null {
  const anyErr = err as { headers?: Record<string, string> } | undefined;
  const rawHeader =
    anyErr?.headers?.['retry-after'] ?? anyErr?.headers?.['Retry-After'];
  if (!rawHeader) return null;

  const seconds = Number(rawHeader);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(12000, Math.round(seconds * 1000));
  }
  const dateMs = Date.parse(rawHeader);
  if (!Number.isNaN(dateMs)) {
    const diff = dateMs - Date.now();
    if (diff > 0) return Math.min(12000, diff);
  }
  return null;
}

function extractHttpStatus(err: unknown): number | null {
  const anyErr = err as { status?: number; statusCode?: number } | undefined;
  if (typeof anyErr?.status === 'number') return anyErr.status;
  if (typeof anyErr?.statusCode === 'number') return anyErr.statusCode;
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

function isDailyQuotaExhausted(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('per day') ||
    msg.includes('requests per day') ||
    msg.includes('Please retry in')
  );
}

function isRetryableStatus(status: number | null): boolean {
  return status === 429 || (status !== null && status >= 500 && status <= 599);
}

function mapGeminiError(err: unknown): AiServiceError {
  if (err instanceof AiServiceError) return err;
  const msg = err instanceof Error ? err.message : String(err);

  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
    return new AiServiceError(
      'Gemini API key was rejected. Check GEMINI_API_KEY in AI Studio Settings → Secrets.',
      403,
      'INVALID_API_KEY',
      false
    );
  }
  if (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('429') ||
    msg.toLowerCase().includes('rate limit')
  ) {
    return new AiServiceError(
      'Gemini rate limit reached (429). Retry shortly or route through configured fallback provider.',
      429,
      'RATE_LIMITED',
      true
    );
  }
  const status = extractHttpStatus(err);
  return new AiServiceError(
    `Gemini request failed: ${msg.slice(0, 220)}`,
    status ?? 502,
    'GEMINI_UPSTREAM_ERROR',
    isRetryableStatus(status)
  );
}

async function callWithRetryAndTimeout<T>(
  label: string,
  fn: () => Promise<T>,
  maxAttempts = 3,
  timeoutMs = 42000
): Promise<T> {
  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        fn(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(
              new AiServiceError(
                `Gemini call (${label}) exceeded ${Math.round(
                  timeoutMs / 1000
                )}s timeout.`,
                504,
                'GEMINI_TIMEOUT',
                true
              )
            );
          }, timeoutMs);
        }),
      ]);
    } catch (err) {
      lastErr = err;
      const status = extractHttpStatus(err);
      const retryAfterMs = extractRetryAfterMs(err);

      console.warn(
        `[Gemini] ${label} attempt ${attempt}/${maxAttempts} failed (status=${
          status ?? 'unknown'
        }): ${err instanceof Error ? err.message.slice(0, 180) : String(err)}`
      );

      if (isDailyQuotaExhausted(err)) {
        break;
      }

      if (!isRetryableStatus(status) || attempt >= maxAttempts) {
        break;
      }

      const backoffMs =
        retryAfterMs ??
        Math.min(
          10000,
          1200 * 2 ** (attempt - 1) + Math.floor(Math.random() * 400)
        );
      await new Promise((r) => setTimeout(r, backoffMs));
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  throw mapGeminiError(lastErr);
}

function extractTokenUsage(interaction: unknown): AiTokenUsage {
  const anyInt = interaction as {
    usage?: {
      total_input_tokens?: number;
      total_output_tokens?: number;
      total_tokens?: number;
    };
  };
  return {
    inputTokens: anyInt?.usage?.total_input_tokens ?? 0,
    outputTokens: anyInt?.usage?.total_output_tokens ?? 0,
    totalTokens: anyInt?.usage?.total_tokens ?? 0,
  };
}

let primaryCooldownUntilMs = 0;

export class GeminiAiProvider implements AiProvider {
  readonly id = 'gemini' as const;
  readonly name = 'Google Gemini';
  readonly defaultModel = PRIMARY_GEMINI_MODEL;

  isKeyConfigured(): boolean {
    return getApiKey().length > 0;
  }

  getStatus(modelOverride?: string): AiProviderStatus {
    const configured = this.isKeyConfigured();
    const preferred = modelOverride || PRIMARY_GEMINI_MODEL;
    const activeModel =
      preferred === PRIMARY_GEMINI_MODEL && Date.now() < primaryCooldownUntilMs
        ? FALLBACK_GEMINI_MODEL
        : preferred;
    return {
      configured,
      provider: 'gemini',
      model: activeModel,
      message: configured
        ? `Google Gemini ready (${activeModel}).`
        : 'GEMINI_API_KEY is not configured in Settings → Secrets.',
    };
  }

  async testConnection(
    modelOverride?: string
  ): Promise<AiProviderHealthCheckResult> {
    const testedModel = modelOverride || PRIMARY_GEMINI_MODEL;
    const checkedAt = new Date().toISOString();

    if (!this.isKeyConfigured()) {
      return {
        providerId: 'gemini',
        keyConfigured: false,
        connectionState: 'requires_config',
        testedModel,
        message: 'GEMINI_API_KEY is not configured in Settings → Secrets.',
        checkedAt,
      };
    }

    const ai = createClient();
    const pingSchema = {
      type: 'object',
      properties: { ok: { type: 'boolean' } },
      required: ['ok'],
    };

    try {
      await callWithRetryAndTimeout(
        `healthcheck[${testedModel}]`,
        () =>
          ai.interactions.create({
            model: testedModel,
            input: 'Return {"ok": true}',
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: pingSchema,
            },
            store: false,
          }),
        1,
        20000
      );

      return {
        providerId: 'gemini',
        keyConfigured: true,
        connectionState: 'connected',
        testedModel,
        message: `Connected to Google Gemini (${testedModel}).`,
        checkedAt,
      };
    } catch (err) {
      const status = extractHttpStatus(err);
      if (
        testedModel === PRIMARY_GEMINI_MODEL &&
        (status === 429 || status === 503 || status === 504)
      ) {
        try {
          await callWithRetryAndTimeout(
            `healthcheck[${FALLBACK_GEMINI_MODEL}]`,
            () =>
              ai.interactions.create({
                model: FALLBACK_GEMINI_MODEL,
                input: 'Return {"ok": true}',
                response_format: {
                  type: 'text',
                  mime_type: 'application/json',
                  schema: pingSchema,
                },
                store: false,
              }),
            1,
            20000
          );
          primaryCooldownUntilMs = Date.now() + 15 * 60 * 1000;
          return {
            providerId: 'gemini',
            keyConfigured: true,
            connectionState: 'connected',
            testedModel: FALLBACK_GEMINI_MODEL,
            message: `${PRIMARY_GEMINI_MODEL} hit free-tier daily quota (429); verified ${FALLBACK_GEMINI_MODEL} is active.`,
            checkedAt,
          };
        } catch (fallbackErr) {
          return {
            providerId: 'gemini',
            keyConfigured: true,
            connectionState: 'error',
            testedModel,
            message:
              fallbackErr instanceof Error
                ? fallbackErr.message
                : 'Gemini health check failed.',
            checkedAt,
          };
        }
      }

      return {
        providerId: 'gemini',
        keyConfigured: true,
        connectionState: 'error',
        testedModel,
        message:
          err instanceof Error ? err.message : 'Gemini health check failed.',
        checkedAt,
      };
    }
  }

  private async runInteractionWithModelFallback(params: {
    label: string;
    systemInstruction: string;
    prompt: string;
    schema: Record<string, unknown>;
    preferredModel?: string;
  }): Promise<{
    outputText: string | undefined;
    modelUsed: string;
    tokenUsage: AiTokenUsage;
    durationMs: number;
    fallbackNotice?: string;
  }> {
    const ai = createClient();
    const preferred = params.preferredModel || PRIMARY_GEMINI_MODEL;
    const skipPrimary =
      preferred === FALLBACK_GEMINI_MODEL ||
      (preferred === PRIMARY_GEMINI_MODEL &&
        Date.now() < primaryCooldownUntilMs);

    const modelsToTry =
      preferred === FALLBACK_GEMINI_MODEL
        ? [FALLBACK_GEMINI_MODEL]
        : skipPrimary
        ? [FALLBACK_GEMINI_MODEL]
        : [preferred, FALLBACK_GEMINI_MODEL];

    let fallbackNotice: string | undefined =
      skipPrimary && preferred === PRIMARY_GEMINI_MODEL
        ? `Gemini primary model (${PRIMARY_GEMINI_MODEL}) is in daily quota cooldown; analyzing via ${FALLBACK_GEMINI_MODEL}.`
        : undefined;
    let lastError: unknown;

    for (let i = 0; i < modelsToTry.length; i++) {
      const candidateModel = modelsToTry[i];
      const genConfig =
        candidateModel === PRIMARY_GEMINI_MODEL
          ? { thinking_level: 'low' as const }
          : undefined;

      try {
        const started = Date.now();
        const interaction = await callWithRetryAndTimeout(
          `${params.label} [${candidateModel}]`,
          () =>
            ai.interactions.create({
              model: candidateModel,
              system_instruction: params.systemInstruction,
              input: params.prompt,
              generation_config: genConfig,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: params.schema,
              },
              store: false,
            })
        );

        const durationMs = Date.now() - started;
        const tokenUsage = extractTokenUsage(interaction);
        console.log(
          `[Gemini] ${params.label} succeeded on ${candidateModel} in ${durationMs}ms (tokens: in=${tokenUsage.inputTokens}, out=${tokenUsage.outputTokens}, total=${tokenUsage.totalTokens})`
        );

        return {
          outputText: interaction.output_text,
          modelUsed: candidateModel,
          tokenUsage,
          durationMs,
          fallbackNotice,
        };
      } catch (err) {
        lastError = err;
        const status = extractHttpStatus(err);
        if (
          candidateModel !== FALLBACK_GEMINI_MODEL &&
          i + 1 < modelsToTry.length &&
          (status === 429 || status === 504 || status === 503)
        ) {
          primaryCooldownUntilMs = Date.now() + 15 * 60 * 1000;
          fallbackNotice = `Gemini ${candidateModel} hit rate limit/capacity; completed via ${FALLBACK_GEMINI_MODEL}.`;
          console.warn(
            `[Gemini] Switching to ${FALLBACK_GEMINI_MODEL} (15m primary cooldown)`
          );
          continue;
        }
        throw mapGeminiError(err);
      }
    }

    throw mapGeminiError(lastError);
  }

  async analyzeAndMatchJob(
    profile: StaticCandidateProfile,
    expectations: JobExpectations,
    job: DiscoveredJob,
    modelOverride?: string
  ): Promise<AnalyzedAndMatchedJob> {
    const prompt = buildSingleJobPrompt(profile, expectations, job);
    const res = await this.runInteractionWithModelFallback({
      label: `single:${job.id}`,
      systemInstruction: SINGLE_JOB_SYSTEM_INSTRUCTION,
      prompt,
      schema: SINGLE_JOB_EVALUATION_SCHEMA,
      preferredModel: modelOverride,
    });

    const parsed = parseJsonSafe<RawGeminiRecruitmentResponse>(
      res.outputText,
      `job evaluation for ${job.company}`,
      'Gemini'
    );
    const costUsd = estimateCostUsd('gemini', res.modelUsed, res.tokenUsage);

    const validated = validateAndNormalizeEvaluation(
      parsed,
      profile,
      expectations,
      job,
      `Gemini (${res.modelUsed})`,
      {
        providerUsed: 'gemini',
        modelUsed: res.modelUsed,
        tokenUsage: res.tokenUsage,
        processingDurationMs: res.durationMs,
        estimatedCostUsd: costUsd,
      }
    );

    return {
      ...validated,
      providerUsed: 'gemini',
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
        providerUsed: 'gemini',
        modelUsed: modelOverride || PRIMARY_GEMINI_MODEL,
        tokenUsage: totalUsage,
        processingDurationMs: 0,
        estimatedCostUsd: 0,
      };
    }

    const prompt = buildBatchJobPrompt(profile, expectations, cappedJobs);
    const res = await this.runInteractionWithModelFallback({
      label: `batch(${cappedJobs.length})`,
      systemInstruction: BATCH_JOB_SYSTEM_INSTRUCTION,
      prompt,
      schema: BATCH_JOB_EVALUATION_SCHEMA,
      preferredModel: modelOverride,
    });

    const modelUsed = res.modelUsed;
    const notice = res.fallbackNotice;
    totalUsage.inputTokens += res.tokenUsage.inputTokens;
    totalUsage.outputTokens += res.tokenUsage.outputTokens;
    totalUsage.totalTokens += res.tokenUsage.totalTokens;

    const parsed = parseJsonSafe<{
      evaluations?: Array<RawGeminiRecruitmentResponse & { jobId?: string }>;
    }>(res.outputText, 'batch job evaluation', 'Gemini');

    const returnedById = new Map<string, RawGeminiRecruitmentResponse>();
    for (const rawItem of parsed.evaluations || []) {
      if (rawItem.jobId) returnedById.set(rawItem.jobId, rawItem);
    }

    const perJobDuration = Math.round(res.durationMs / cappedJobs.length);
    const totalBatchCost = estimateCostUsd('gemini', modelUsed, totalUsage);
    const perJobCost =
      totalBatchCost !== null
        ? Number((totalBatchCost / cappedJobs.length).toFixed(6))
        : null;
    const perJobUsage: AiTokenUsage = {
      inputTokens: Math.round(totalUsage.inputTokens / cappedJobs.length),
      outputTokens: Math.round(totalUsage.outputTokens / cappedJobs.length),
      totalTokens: Math.round(totalUsage.totalTokens / cappedJobs.length),
    };

    for (const job of cappedJobs) {
      const rawItem = returnedById.get(job.id);
      if (!rawItem) {
        try {
          const single = await this.analyzeAndMatchJob(
            profile,
            expectations,
            job,
            modelUsed
          );
          totalUsage.inputTokens += single.tokenUsage.inputTokens;
          totalUsage.outputTokens += single.tokenUsage.outputTokens;
          totalUsage.totalTokens += single.tokenUsage.totalTokens;
          items.push({
            jobId: job.id,
            ok: true,
            extractedRequiredSkills: single.extractedRequiredSkills,
            extractedPreferredSkills: single.extractedPreferredSkills,
            extractedResponsibilities: single.extractedResponsibilities,
            evaluation: single.evaluation,
            providerUsed: 'gemini',
            modelUsed: single.modelUsed,
            tokenUsage: single.tokenUsage,
            processingDurationMs: single.processingDurationMs,
            estimatedCostUsd: single.estimatedCostUsd,
          });
        } catch (singleErr) {
          items.push({
            jobId: job.id,
            ok: false,
            providerUsed: 'gemini',
            modelUsed,
            error:
              singleErr instanceof Error
                ? singleErr.message
                : 'Gemini evaluation failed.',
          });
        }
        continue;
      }

      const normalized = validateAndNormalizeEvaluation(
        rawItem,
        profile,
        expectations,
        job,
        `Gemini (${modelUsed})`,
        {
          providerUsed: 'gemini',
          modelUsed,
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
        providerUsed: 'gemini',
        modelUsed,
        tokenUsage: perJobUsage,
        processingDurationMs: perJobDuration,
        estimatedCostUsd: perJobCost,
      });
    }

    return {
      items,
      providerUsed: 'gemini',
      modelUsed,
      tokenUsage: totalUsage,
      processingDurationMs: Date.now() - batchStart,
      estimatedCostUsd: estimateCostUsd('gemini', modelUsed, totalUsage),
      notice,
    };
  }
}
