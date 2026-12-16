import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { DEFAULT_AI_PROVIDER_CONFIG } from '../data/jobs';
import {
  saveAiProviderRoutingConfig,
  testAiProviderConnection,
} from '../services/aiClient';
import type {
  AiProviderConnectionState,
  AiProviderHealthStatus,
  AiProviderId,
  AiProviderRoutingConfig,
  AiProvidersOverviewResponse,
} from '../types';

interface AiProvidersViewProps {
  aiConfig: AiProviderRoutingConfig;
  overview: AiProvidersOverviewResponse | null;
  onUpdateAiConfig: (next: AiProviderRoutingConfig) => void;
  onUpdateOverview: (next: AiProvidersOverviewResponse) => void;
  onRefreshOverview: () => Promise<void>;
}

const PROVIDER_LABELS: Record<AiProviderId, string> = {
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  claude: 'Anthropic Claude',
};

function getConnectionText(state: AiProviderConnectionState): {
  label: string;
  className: string;
} {
  switch (state) {
    case 'connected':
      return { label: 'Connected', className: 'text-emerald-400' };
    case 'untested':
      return { label: 'Key Ready (Untested)', className: 'text-sky-300' };
    case 'budget_blocked':
      return { label: 'Blocked by Cost Policy', className: 'text-amber-400' };
    case 'error':
      return { label: 'Error', className: 'text-rose-400' };
    case 'requires_config':
    default:
      return { label: 'Key Missing', className: 'text-amber-300' };
  }
}

export function AiProvidersView({
  aiConfig,
  overview,
  onUpdateAiConfig,
  onUpdateOverview,
  onRefreshOverview,
}: AiProvidersViewProps) {
  const [testingId, setTestingId] = useState<AiProviderId | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const providers: AiProviderHealthStatus[] = overview?.providers ?? [];

  const syncConfigToServer = async (nextConfig: AiProviderRoutingConfig) => {
    onUpdateAiConfig(nextConfig);
    setSaving(true);
    setBannerError(null);
    try {
      const updated = await saveAiProviderRoutingConfig(nextConfig);
      onUpdateOverview(updated);
      setBannerMessage('AI routing and monthly cost limits saved.');
      setTimeout(() => setBannerMessage(null), 2500);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Failed to save AI configuration.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setBannerError(null);
    try {
      await onRefreshOverview();
    } finally {
      setRefreshing(false);
    }
  };

  const handleTestProvider = async (providerId: AiProviderId) => {
    setTestingId(providerId);
    setBannerError(null);
    setBannerMessage(null);
    try {
      const res = await testAiProviderConnection(providerId, aiConfig);
      onUpdateOverview(res.overview);
      setBannerMessage(
        `${PROVIDER_LABELS[providerId]} check: ${res.tested.statusMessage}`
      );
    } catch (err) {
      setBannerError(
        err instanceof Error
          ? err.message
          : `Failed testing ${PROVIDER_LABELS[providerId]}.`
      );
    } finally {
      setTestingId(null);
    }
  };

  const updateProviderPolicy = (
    providerId: AiProviderId,
    patch: Partial<AiProviderRoutingConfig['providers'][AiProviderId]>
  ) => {
    const next: AiProviderRoutingConfig = {
      ...aiConfig,
      providers: {
        ...aiConfig.providers,
        [providerId]: {
          ...aiConfig.providers[providerId],
          ...patch,
        },
      },
    };
    void syncConfigToServer(next);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <section className="rounded-xl border border-slate-800/90 bg-[#111827] p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2 text-xs text-blue-400 font-semibold uppercase tracking-wider">
              <Cpu className="h-3.5 w-3.5" />
              <span>Multi-Provider AI Engine &amp; Cost Controls</span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-50">
              AI Providers, Fallback Order &amp; Monthly Caps
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Configure Primary, Fallback 1, and Fallback 2 execution across Google
              Gemini, OpenAI, and Anthropic Claude. All providers share the same
              40/25/15/10/10 rubric and server-side score validation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              Refresh Status
            </button>
            <button
              type="button"
              onClick={() => void syncConfigToServer(DEFAULT_AI_PROVIDER_CONFIG)}
              disabled={saving}
              className="rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-60"
            >
              Restore Defaults
            </button>
          </div>
        </div>

        {bannerMessage && (
          <div className="mt-4 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
            {bannerMessage}
          </div>
        )}
        {bannerError && (
          <div className="mt-4 rounded-md border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-300">
            {bannerError}
          </div>
        )}
      </section>

      {/* Routing & Fallback Chain */}
      <section className="rounded-xl border border-slate-800/90 bg-[#111827] p-6 space-y-5">
        <div className="flex flex-col justify-between gap-2 border-b border-slate-800 pb-4 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Controlled Fallback Routing Order
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Primary runs first with exponential backoff on rate limits, 5xx, or
              timeouts. Fallback runs only when retries fail, never across all 3
              models simultaneously, and never to bypass quotas.
            </p>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            Env AI_PROVIDER: {overview?.envPrimaryProvider || 'gemini'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Primary AI Provider
            </label>
            <select
              value={aiConfig.primaryProvider}
              onChange={(e) =>
                void syncConfigToServer({
                  ...aiConfig,
                  primaryProvider: e.target.value as AiProviderId,
                })
              }
              className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="gemini">Google Gemini (Recommended Default)</option>
              <option value="openai">OpenAI</option>
              <option value="claude">Anthropic Claude</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Fallback Provider 1
            </label>
            <select
              value={aiConfig.fallbackProvider1}
              onChange={(e) =>
                void syncConfigToServer({
                  ...aiConfig,
                  fallbackProvider1: e.target.value as AiProviderId | 'none',
                })
              }
              className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="openai">OpenAI</option>
              <option value="claude">Anthropic Claude</option>
              <option value="gemini">Google Gemini</option>
              <option value="none">Disabled (No Fallback 1)</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Fallback Provider 2
            </label>
            <select
              value={aiConfig.fallbackProvider2}
              onChange={(e) =>
                void syncConfigToServer({
                  ...aiConfig,
                  fallbackProvider2: e.target.value as AiProviderId | 'none',
                })
              }
              className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="claude">Anthropic Claude</option>
              <option value="openai">OpenAI</option>
              <option value="gemini">Google Gemini</option>
              <option value="none">Disabled (No Fallback 2)</option>
            </select>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={aiConfig.allowFallbackOnFailure}
            onChange={(e) =>
              void syncConfigToServer({
                ...aiConfig,
                allowFallbackOnFailure: e.target.checked,
              })
            }
            className="h-3.5 w-3.5 rounded border-slate-600 bg-[#090D16] text-blue-600"
          />
          <span>
            Allow fallback to next configured &amp; spending-authorized provider
            only after primary retries fail
          </span>
        </label>
      </section>

      {/* Provider | Connection | Model | Usage | Status Matrix */}
      <section className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
        <div className="border-b border-slate-800 px-6 py-4">
          <h3 className="text-sm font-semibold text-slate-100">
            Provider Connections, Models &amp; Monthly Spending Controls
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            API keys live exclusively in server-side environment secrets (
            <span className="font-mono text-slate-300">
              GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY
            </span>
            ). Never enter keys in client code.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-[#0B1120] text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-3 font-semibold">Provider</th>
                <th className="px-5 py-3 font-semibold">Connection</th>
                <th className="px-5 py-3 font-semibold">Model</th>
                <th className="px-5 py-3 font-semibold">Usage &amp; Cap</th>
                <th className="px-5 py-3 font-semibold">Status &amp; Policy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {providers.map((p) => {
                const conn = getConnectionText(p.connectionState);
                const policy = aiConfig.providers[p.id];
                const isTesting = testingId === p.id;
                const budgetPct =
                  policy.monthlyBudgetUsd > 0
                    ? Math.min(
                        100,
                        Math.round(
                          (p.monthlyUsage.estimatedCostUsd /
                            policy.monthlyBudgetUsd) *
                            100
                        )
                      )
                    : 100;

                return (
                  <tr key={p.id} className="align-top hover:bg-slate-900/30">
                    {/* Provider */}
                    <td className="px-5 py-4 min-w-[180px]">
                      <p className="font-semibold text-slate-100">{p.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                        {p.secretEnvVar}
                      </p>
                      <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                        {p.subscriptionNote}
                      </p>
                    </td>

                    {/* Connection */}
                    <td className="px-5 py-4 min-w-[165px]">
                      <div className="flex items-center gap-1.5 font-medium">
                        {p.connectionState === 'connected' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : p.connectionState === 'requires_config' ? (
                          <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                        ) : p.connectionState === 'error' ? (
                          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                        )}
                        <span className={conn.className}>{conn.label}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleTestProvider(p.id)}
                        disabled={isTesting}
                        className="mt-2.5 rounded border border-slate-700 bg-[#0B1120] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60"
                      >
                        {isTesting ? 'Testing...' : 'Test Provider'}
                      </button>
                      {p.lastCheckedAt && (
                        <p className="mt-1.5 text-[10px] text-slate-500 tabular-nums">
                          Checked{' '}
                          {new Date(p.lastCheckedAt).toLocaleTimeString()}
                        </p>
                      )}
                    </td>

                    {/* Model */}
                    <td className="px-5 py-4 min-w-[230px]">
                      <select
                        value={policy.model}
                        onChange={(e) =>
                          updateProviderPolicy(p.id, { model: e.target.value })
                        }
                        className="w-full rounded border border-slate-700 bg-[#0B1120] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                      >
                        {p.availableModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                      {(() => {
                        const selected =
                          p.availableModels.find(
                            (m) => m.id === policy.model
                          ) || p.availableModels[0];
                        return selected ? (
                          <p className="mt-1.5 font-mono text-[10px] text-slate-400 tabular-nums">
                            Est. ${selected.inputPer1MUsd}/1M in · $
                            {selected.outputPer1MUsd}/1M out
                          </p>
                        ) : null;
                      })()}
                    </td>

                    {/* Usage */}
                    <td className="px-5 py-4 min-w-[200px] space-y-2">
                      <div className="font-mono text-[11px] text-slate-200 tabular-nums">
                        ${p.monthlyUsage.estimatedCostUsd.toFixed(4)} / $
                        {policy.monthlyBudgetUsd.toFixed(2)} ({p.monthlyUsage.month})
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full ${
                            budgetPct >= 95
                              ? 'bg-rose-500'
                              : budgetPct >= 75
                              ? 'bg-amber-400'
                              : 'bg-blue-500'
                          }`}
                          style={{ width: `${budgetPct}%` }}
                        />
                      </div>
                      <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {p.monthlyUsage.requests} reqs ·{' '}
                        {p.monthlyUsage.totalTokens.toLocaleString()} tokens ·{' '}
                        {p.monthlyUsage.succeededJobs} ok /{' '}
                        {p.monthlyUsage.failedJobs} fail
                      </p>
                      <div className="flex items-center gap-1.5 pt-1">
                        <span className="text-[11px] text-slate-400">
                          Monthly Cap ($):
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={500}
                          step={0.5}
                          value={policy.monthlyBudgetUsd}
                          onChange={(e) =>
                            updateProviderPolicy(p.id, {
                              monthlyBudgetUsd: Math.max(
                                0,
                                Number(e.target.value)
                              ),
                            })
                          }
                          className="w-20 rounded border border-slate-700 bg-[#0B1120] px-2 py-1 font-mono text-[11px] text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </td>

                    {/* Status & Permission */}
                    <td className="px-5 py-4 min-w-[230px] space-y-2.5">
                      <p className="text-xs leading-relaxed text-slate-300">
                        {p.statusMessage}
                      </p>
                      <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={policy.spendingAuthorized}
                          onChange={(e) =>
                            updateProviderPolicy(p.id, {
                              spendingAuthorized: e.target.checked,
                            })
                          }
                          className="h-3.5 w-3.5 rounded border-slate-600 bg-[#090D16] text-blue-600"
                        />
                        <span>Allow API calls / spending</span>
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Security & Cost Guarantees */}
      <section className="rounded-xl border border-slate-800/90 bg-[#0B1120] p-5 flex items-start gap-3 text-xs text-slate-400">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <div className="space-y-1">
          <p className="font-semibold text-slate-200">
            Strict Cost &amp; Credential Guardrails Active
          </p>
          <p>
            No automatic paid top-ups are enabled. Paid provider calls are
            refused whenever an API secret is missing, spending permission is
            unchecked, or the monthly USD cap is reached.
          </p>
        </div>
      </section>
    </div>
  );
}
