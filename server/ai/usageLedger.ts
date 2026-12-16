import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_AI_PROVIDER_CONFIG } from '../../src/data/jobs.ts';
import type {
  AiProviderConnectionState,
  AiProviderId,
  AiProviderMonthlyUsage,
  AiProviderRoutingConfig,
  AiTokenUsage,
} from '../../src/types.ts';

interface ProviderHealthSnapshot {
  connectionState: AiProviderConnectionState;
  statusMessage: string;
  lastCheckedAt?: string;
}

interface PersistedLedgerState {
  routing: AiProviderRoutingConfig;
  usageByMonth: Record<string, Record<AiProviderId, AiProviderMonthlyUsage>>;
  healthSnapshots: Partial<Record<AiProviderId, ProviderHealthSnapshot>>;
}

const LEDGER_PATH = path.join(os.tmpdir(), 'solo-job-hunter-ai-ledger-v1.json');

export function getCurrentMonthKey(): string {
  return new Date().toISOString().slice(0, 7); // YYYY-MM
}

function createEmptyMonthlyUsage(month: string): AiProviderMonthlyUsage {
  return {
    month,
    requests: 0,
    succeededJobs: 0,
    failedJobs: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    estimatedCostUsd: 0,
  };
}

export function resolveEnvPrimaryProvider(): AiProviderId {
  const raw = (process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();
  if (raw === 'openai') return 'openai';
  if (raw === 'claude' || raw === 'anthropic') return 'claude';
  return 'gemini';
}

function buildDefaultState(): PersistedLedgerState {
  const envPrimary = resolveEnvPrimaryProvider();
  const fallbackOrder: AiProviderId[] = (
    ['gemini', 'openai', 'claude'] as AiProviderId[]
  ).filter((p) => p !== envPrimary);

  return {
    routing: {
      ...DEFAULT_AI_PROVIDER_CONFIG,
      primaryProvider: envPrimary,
      fallbackProvider1: fallbackOrder[0] ?? 'none',
      fallbackProvider2: fallbackOrder[1] ?? 'none',
      providers: {
        gemini: { ...DEFAULT_AI_PROVIDER_CONFIG.providers.gemini },
        openai: { ...DEFAULT_AI_PROVIDER_CONFIG.providers.openai },
        claude: { ...DEFAULT_AI_PROVIDER_CONFIG.providers.claude },
      },
    },
    usageByMonth: {},
    healthSnapshots: {},
  };
}

function sanitizeRoutingConfig(
  incoming: Partial<AiProviderRoutingConfig> | undefined,
  current: AiProviderRoutingConfig
): AiProviderRoutingConfig {
  if (!incoming) return current;
  const validIds: AiProviderId[] = ['gemini', 'openai', 'claude'];
  const primaryProvider = validIds.includes(
    incoming.primaryProvider as AiProviderId
  )
    ? (incoming.primaryProvider as AiProviderId)
    : current.primaryProvider;

  const validFallback = (v: unknown, def: AiProviderId | 'none'): AiProviderId | 'none' =>
    v === 'none' || validIds.includes(v as AiProviderId)
      ? (v as AiProviderId | 'none')
      : def;

  const fallbackProvider1 = validFallback(
    incoming.fallbackProvider1,
    current.fallbackProvider1
  );
  const fallbackProvider2 = validFallback(
    incoming.fallbackProvider2,
    current.fallbackProvider2
  );

  const providers = { ...current.providers };
  for (const id of validIds) {
    const patch = incoming.providers?.[id];
    if (!patch) continue;
    const budget =
      typeof patch.monthlyBudgetUsd === 'number' &&
      Number.isFinite(patch.monthlyBudgetUsd)
        ? Math.max(0, Math.min(1000, Number(patch.monthlyBudgetUsd.toFixed(2))))
        : current.providers[id].monthlyBudgetUsd;

    providers[id] = {
      model:
        typeof patch.model === 'string' && patch.model.trim()
          ? patch.model.trim()
          : current.providers[id].model,
      spendingAuthorized:
        typeof patch.spendingAuthorized === 'boolean'
          ? patch.spendingAuthorized
          : current.providers[id].spendingAuthorized,
      monthlyBudgetUsd: budget,
    };
  }

  return {
    primaryProvider,
    fallbackProvider1,
    fallbackProvider2,
    allowFallbackOnFailure:
      typeof incoming.allowFallbackOnFailure === 'boolean'
        ? incoming.allowFallbackOnFailure
        : current.allowFallbackOnFailure,
    providers,
  };
}

function loadState(): PersistedLedgerState {
  try {
    if (fs.existsSync(LEDGER_PATH)) {
      const raw = fs.readFileSync(LEDGER_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedLedgerState>;
      const base = buildDefaultState();
      return {
        routing: sanitizeRoutingConfig(parsed.routing, base.routing),
        usageByMonth: parsed.usageByMonth || {},
        healthSnapshots: parsed.healthSnapshots || {},
      };
    }
  } catch {
    // Recover safely with default state
  }
  return buildDefaultState();
}

function saveState(state: PersistedLedgerState): void {
  try {
    fs.writeFileSync(LEDGER_PATH, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.warn('[AI Ledger] Failed persisting ledger:', err);
  }
}

let cachedState: PersistedLedgerState = loadState();

export function getRoutingConfig(): AiProviderRoutingConfig {
  return cachedState.routing;
}

export function mergeRoutingConfig(
  incoming?: Partial<AiProviderRoutingConfig>
): AiProviderRoutingConfig {
  if (!incoming) return cachedState.routing;
  cachedState = {
    ...cachedState,
    routing: sanitizeRoutingConfig(incoming, cachedState.routing),
  };
  saveState(cachedState);
  return cachedState.routing;
}

export function getProviderMonthlyUsage(
  providerId: AiProviderId,
  month = getCurrentMonthKey()
): AiProviderMonthlyUsage {
  const monthBucket = cachedState.usageByMonth[month];
  if (!monthBucket || !monthBucket[providerId]) {
    return createEmptyMonthlyUsage(month);
  }
  return monthBucket[providerId];
}

export function getHealthSnapshot(
  providerId: AiProviderId
): ProviderHealthSnapshot | undefined {
  return cachedState.healthSnapshots[providerId];
}

export function recordHealthSnapshot(
  providerId: AiProviderId,
  snapshot: ProviderHealthSnapshot
): void {
  cachedState = {
    ...cachedState,
    healthSnapshots: {
      ...cachedState.healthSnapshots,
      [providerId]: snapshot,
    },
  };
  saveState(cachedState);
}

export function recordProviderUsage(params: {
  providerId: AiProviderId;
  succeededJobs: number;
  failedJobs: number;
  tokenUsage: AiTokenUsage;
  estimatedCostUsd: number | null;
  errorMessage?: string;
}): void {
  const month = getCurrentMonthKey();
  const prevMonth = cachedState.usageByMonth[month] || {
    gemini: createEmptyMonthlyUsage(month),
    openai: createEmptyMonthlyUsage(month),
    claude: createEmptyMonthlyUsage(month),
  };
  const current = prevMonth[params.providerId] || createEmptyMonthlyUsage(month);

  const nextCost = Number(
    (current.estimatedCostUsd + (params.estimatedCostUsd ?? 0)).toFixed(6)
  );

  cachedState = {
    ...cachedState,
    usageByMonth: {
      ...cachedState.usageByMonth,
      [month]: {
        ...prevMonth,
        [params.providerId]: {
          month,
          requests: current.requests + 1,
          succeededJobs: current.succeededJobs + params.succeededJobs,
          failedJobs: current.failedJobs + params.failedJobs,
          inputTokens: current.inputTokens + (params.tokenUsage?.inputTokens ?? 0),
          outputTokens:
            current.outputTokens + (params.tokenUsage?.outputTokens ?? 0),
          totalTokens: current.totalTokens + (params.tokenUsage?.totalTokens ?? 0),
          estimatedCostUsd: nextCost,
          lastUsedAt: new Date().toISOString(),
          lastError: params.errorMessage ?? current.lastError,
        },
      },
    },
  };
  saveState(cachedState);
}

export function checkProviderSpendingPolicy(params: {
  providerId: AiProviderId;
  keyConfigured: boolean;
  routing: AiProviderRoutingConfig;
}): { allowed: boolean; reason?: string; code?: string } {
  const { providerId, keyConfigured, routing } = params;
  const policy = routing.providers[providerId];
  const usage = getProviderMonthlyUsage(providerId);

  if (!keyConfigured) {
    return {
      allowed: false,
      code: 'MISSING_API_KEY',
      reason: `${providerId.toUpperCase()} API key is not configured in server environment secrets.`,
    };
  }

  if (!policy.spendingAuthorized) {
    return {
      allowed: false,
      code: 'SPENDING_NOT_AUTHORIZED',
      reason: `Paid API spending permission is disabled for ${providerId} (no automatic top-ups or unpermitted calls allowed).`,
    };
  }

  if (policy.monthlyBudgetUsd <= 0 || usage.estimatedCostUsd >= policy.monthlyBudgetUsd) {
    return {
      allowed: false,
      code: 'MONTHLY_BUDGET_REACHED',
      reason: `Monthly usage cap ($${policy.monthlyBudgetUsd.toFixed(
        2
      )}) reached for ${providerId} (current $${usage.estimatedCostUsd.toFixed(
        4
      )}).`,
    };
  }

  return { allowed: true };
}
