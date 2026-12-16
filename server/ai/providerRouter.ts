import { AI_PROVIDER_META, AI_PROVIDER_MODELS } from '../../src/data/jobs.ts';
import type {
  AiProviderConnectionState,
  AiProviderHealthStatus,
  AiProviderId,
  AiProviderRoutingConfig,
  AiProvidersOverviewResponse,
  AiTokenUsage,
  AnalyzeBatchItemResult,
  DiscoveredJob,
  JobExpectations,
  StaticCandidateProfile,
} from '../../src/types.ts';
import { AnthropicProvider } from './anthropicProvider.ts';
import { AiServiceError } from './errors.ts';
import { GeminiAiProvider } from './geminiProvider.ts';
import { OpenAiProvider } from './openaiProvider.ts';
import type {
  AiProvider,
  AiProviderStatus,
  AnalyzedAndMatchedJob,
  BatchAnalysisExecutionResult,
} from './types.ts';
import {
  checkProviderSpendingPolicy,
  getHealthSnapshot,
  getProviderMonthlyUsage,
  getRoutingConfig,
  mergeRoutingConfig,
  recordHealthSnapshot,
  recordProviderUsage,
  resolveEnvPrimaryProvider,
} from './usageLedger.ts';

const PROVIDERS: Record<AiProviderId, AiProvider> = {
  gemini: new GeminiAiProvider(),
  openai: new OpenAiProvider(),
  claude: new AnthropicProvider(),
};

const PROVIDER_ORDER: AiProviderId[] = ['gemini', 'openai', 'claude'];

export function getProviderInstance(id: AiProviderId): AiProvider {
  return PROVIDERS[id] || PROVIDERS.gemini;
}

export function getActivePrimaryStatus(
  routingOverride?: Partial<AiProviderRoutingConfig>
): AiProviderStatus {
  const routing = routingOverride
    ? mergeRoutingConfig(routingOverride)
    : getRoutingConfig();
  const primary = getProviderInstance(routing.primaryProvider);
  const policy = routing.providers[routing.primaryProvider];
  return primary.getStatus(policy?.model);
}

function buildProviderHealthStatus(
  id: AiProviderId,
  routing: AiProviderRoutingConfig
): AiProviderHealthStatus {
  const provider = PROVIDERS[id];
  const meta = AI_PROVIDER_META[id];
  const policy = routing.providers[id];
  const keyConfigured = provider.isKeyConfigured();
  const monthlyUsage = getProviderMonthlyUsage(id);
  const snapshot = getHealthSnapshot(id);

  let connectionState: AiProviderConnectionState;
  let statusMessage: string;

  if (!keyConfigured) {
    connectionState = 'requires_config';
    statusMessage = `Missing ${meta.secretEnvVar} in AI Studio Settings → Secrets.`;
  } else if (!policy.spendingAuthorized) {
    connectionState = 'budget_blocked';
    statusMessage =
      'API key detected, but paid spending permission is disabled in AI Providers settings.';
  } else if (
    policy.monthlyBudgetUsd <= 0 ||
    monthlyUsage.estimatedCostUsd >= policy.monthlyBudgetUsd
  ) {
    connectionState = 'budget_blocked';
    statusMessage = `Monthly USD cap ($${policy.monthlyBudgetUsd.toFixed(
      2
    )}) reached ($${monthlyUsage.estimatedCostUsd.toFixed(4)} used).`;
  } else if (snapshot) {
    connectionState = snapshot.connectionState;
    statusMessage = snapshot.statusMessage;
  } else {
    connectionState = 'untested';
    statusMessage = `${meta.secretEnvVar} present. Click Test Connection to verify live API access.`;
  }

  return {
    id,
    name: meta.name,
    secretEnvVar: meta.secretEnvVar,
    keyConfigured,
    connectionState,
    selectedModel: policy.model,
    availableModels: AI_PROVIDER_MODELS[id],
    spendingAuthorized: policy.spendingAuthorized,
    monthlyBudgetUsd: policy.monthlyBudgetUsd,
    monthlyUsage,
    statusMessage,
    subscriptionNote: meta.subscriptionNote,
    lastCheckedAt: snapshot?.lastCheckedAt,
  };
}

export function getProvidersOverview(
  routingOverride?: Partial<AiProviderRoutingConfig>
): AiProvidersOverviewResponse {
  const routing = routingOverride
    ? mergeRoutingConfig(routingOverride)
    : getRoutingConfig();

  return {
    envPrimaryProvider: resolveEnvPrimaryProvider(),
    routing,
    providers: PROVIDER_ORDER.map((id) =>
      buildProviderHealthStatus(id, routing)
    ),
  };
}

export async function testProviderConnection(
  providerId: AiProviderId,
  routingOverride?: Partial<AiProviderRoutingConfig>
): Promise<{
  tested: AiProviderHealthStatus;
  overview: AiProvidersOverviewResponse;
}> {
  const routing = routingOverride
    ? mergeRoutingConfig(routingOverride)
    : getRoutingConfig();
  const provider = getProviderInstance(providerId);
  const selectedModel = routing.providers[providerId]?.model;

  const check = await provider.testConnection(selectedModel);
  recordHealthSnapshot(providerId, {
    connectionState: check.connectionState,
    statusMessage: check.message,
    lastCheckedAt: check.checkedAt,
  });

  const overview = getProvidersOverview();
  const tested =
    overview.providers.find((p) => p.id === providerId) ||
    buildProviderHealthStatus(providerId, routing);

  return { tested, overview };
}

function buildRoutingChain(routing: AiProviderRoutingConfig): AiProviderId[] {
  const chain: AiProviderId[] = [routing.primaryProvider];
  if (!routing.allowFallbackOnFailure) {
    return chain;
  }
  const candidates: Array<AiProviderId | 'none'> = [
    routing.fallbackProvider1,
    routing.fallbackProvider2,
  ];
  for (const candidate of candidates) {
    if (candidate !== 'none' && !chain.includes(candidate)) {
      chain.push(candidate);
    }
  }
  return chain;
}

export async function routeSingleJobEvaluation(params: {
  profile: StaticCandidateProfile;
  expectations: JobExpectations;
  job: DiscoveredJob;
  routingOverride?: Partial<AiProviderRoutingConfig>;
}): Promise<AnalyzedAndMatchedJob> {
  const routing = params.routingOverride
    ? mergeRoutingConfig(params.routingOverride)
    : getRoutingConfig();
  const chain = buildRoutingChain(routing);
  const errors: string[] = [];

  for (let idx = 0; idx < chain.length; idx++) {
    const providerId = chain[idx];
    const provider = getProviderInstance(providerId);
    const policy = routing.providers[providerId];

    const guard = checkProviderSpendingPolicy({
      providerId,
      keyConfigured: provider.isKeyConfigured(),
      routing,
    });

    if (!guard.allowed) {
      errors.push(`${provider.name}: ${guard.reason}`);
      continue;
    }

    try {
      const result = await provider.analyzeAndMatchJob(
        params.profile,
        params.expectations,
        params.job,
        policy.model
      );
      recordProviderUsage({
        providerId,
        succeededJobs: 1,
        failedJobs: 0,
        tokenUsage: result.tokenUsage,
        estimatedCostUsd: result.estimatedCostUsd,
      });
      recordHealthSnapshot(providerId, {
        connectionState: 'connected',
        statusMessage: `Active (${result.modelUsed}).`,
        lastCheckedAt: new Date().toISOString(),
      });
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Provider call failed.';
      errors.push(`${provider.name}: ${msg}`);
      recordProviderUsage({
        providerId,
        succeededJobs: 0,
        failedJobs: 1,
        tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        estimatedCostUsd: 0,
        errorMessage: msg,
      });
    }
  }

  throw new AiServiceError(
    `All configured AI providers failed or are blocked by policy. ${errors.join(
      ' | '
    )}`,
    503,
    'ALL_PROVIDERS_FAILED'
  );
}

export async function routeBatchJobEvaluation(params: {
  profile: StaticCandidateProfile;
  expectations: JobExpectations;
  jobs: DiscoveredJob[];
  routingOverride?: Partial<AiProviderRoutingConfig>;
}): Promise<BatchAnalysisExecutionResult> {
  const routing = params.routingOverride
    ? mergeRoutingConfig(params.routingOverride)
    : getRoutingConfig();
  const cappedJobs = params.jobs.slice(0, 3);
  const batchStart = Date.now();
  const chain = buildRoutingChain(routing);
  const attemptsLog: string[] = [];

  if (cappedJobs.length === 0) {
    const primaryModel = routing.providers[routing.primaryProvider].model;
    return {
      items: [],
      providerUsed: routing.primaryProvider,
      modelUsed: primaryModel,
      tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      processingDurationMs: 0,
      estimatedCostUsd: 0,
    };
  }

  for (let idx = 0; idx < chain.length; idx++) {
    const providerId = chain[idx];
    const provider = getProviderInstance(providerId);
    const policy = routing.providers[providerId];

    const guard = checkProviderSpendingPolicy({
      providerId,
      keyConfigured: provider.isKeyConfigured(),
      routing,
    });

    if (!guard.allowed) {
      attemptsLog.push(`${provider.name}: ${guard.reason}`);
      continue;
    }

    try {
      const exec = await provider.analyzeAndMatchJobsBatch(
        params.profile,
        params.expectations,
        cappedJobs,
        policy.model
      );

      const succeeded = exec.items.filter((i) => i.ok).length;
      const failed = exec.items.filter((i) => !i.ok).length;

      recordProviderUsage({
        providerId,
        succeededJobs: succeeded,
        failedJobs: failed,
        tokenUsage: exec.tokenUsage,
        estimatedCostUsd: exec.estimatedCostUsd,
      });
      recordHealthSnapshot(providerId, {
        connectionState: 'connected',
        statusMessage: `Active (${exec.modelUsed}).`,
        lastCheckedAt: new Date().toISOString(),
      });

      const fallbackNotice =
        idx > 0
          ? `Primary provider unavailable (${attemptsLog[0]}); evaluated batch via fallback ${provider.name} (${exec.modelUsed}).`
          : exec.notice;

      return {
        ...exec,
        notice: fallbackNotice,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Batch call failed.';
      attemptsLog.push(`${provider.name}: ${msg}`);
      recordProviderUsage({
        providerId,
        succeededJobs: 0,
        failedJobs: cappedJobs.length,
        tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        estimatedCostUsd: 0,
        errorMessage: msg,
      });
      console.warn(
        `[AI Router] ${provider.name} batch failed (${msg}); ${
          idx + 1 < chain.length
            ? `checking fallback ${chain[idx + 1]}`
            : 'no remaining fallback providers'
        }`
      );
    }
  }

  const combinedNotice = `All eligible AI providers failed or are blocked by policy. Collected jobs are preserved for retry. Details: ${attemptsLog.join(
    ' | '
  )}`;

  const failedItems: AnalyzeBatchItemResult[] = cappedJobs.map((job) => ({
    jobId: job.id,
    ok: false,
    providerUsed: routing.primaryProvider,
    modelUsed: routing.providers[routing.primaryProvider].model,
    error: combinedNotice,
  }));

  const primaryUsage: AiTokenUsage = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };

  return {
    items: failedItems,
    providerUsed: routing.primaryProvider,
    modelUsed: routing.providers[routing.primaryProvider].model,
    tokenUsage: primaryUsage,
    processingDurationMs: Date.now() - batchStart,
    estimatedCostUsd: null,
    notice: combinedNotice,
  };
}
