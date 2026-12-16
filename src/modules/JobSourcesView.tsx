import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { DEFAULT_SOURCE_CONFIG } from '../data/jobs';
import { testSourceConnection } from '../services/aiClient';
import type {
  ApifyPlatformId,
  SourceAdapterStatus,
  SourceToggleConfig,
} from '../types';

interface JobSourcesViewProps {
  sourceConfig: SourceToggleConfig;
  sourcesStatus: SourceAdapterStatus[];
  onUpdateSourceConfig: (next: SourceToggleConfig) => void;
  onUpdateSourceStatus: (updated: SourceAdapterStatus) => void;
  onRefreshAllStatuses: () => Promise<void>;
  onStartHunt: () => void;
}

const PLATFORM_ORDER: ApifyPlatformId[] = ['linkedin', 'naukri', 'indeed'];

export function JobSourcesView({
  sourceConfig,
  sourcesStatus,
  onUpdateSourceConfig,
  onUpdateSourceStatus,
  onRefreshAllStatuses,
  onStartHunt,
}: JobSourcesViewProps) {
  const [testingApify, setTestingApify] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [apifyTitles, setApifyTitles] = useState(
    sourceConfig.apify.jobTitles.join(', ')
  );
  const [apifyLocations, setApifyLocations] = useState(
    sourceConfig.apify.locations.join(', ')
  );

  const apifyStatus = sourcesStatus.find((s) => s.id === 'apify');
  const mockStatus = sourcesStatus.find((s) => s.id === 'mock_demo');

  const handleTestApify = async () => {
    setTestingApify(true);
    try {
      const status = await testSourceConnection('apify', sourceConfig);
      onUpdateSourceStatus(status);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test request failed';
      if (apifyStatus) {
        onUpdateSourceStatus({
          ...apifyStatus,
          state: 'error',
          message: msg,
          lastTestedAt: new Date().toISOString(),
        });
      }
    } finally {
      setTestingApify(false);
    }
  };

  const handleRefreshAll = async () => {
    setRefreshing(true);
    try {
      await onRefreshAllStatuses();
    } finally {
      setRefreshing(false);
    }
  };

  const applyApifySearchFields = () => {
    onUpdateSourceConfig({
      ...sourceConfig,
      apify: {
        ...sourceConfig.apify,
        jobTitles: apifyTitles
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        locations: apifyLocations
          .split(',')
          .map((l) => l.trim())
          .filter(Boolean),
      },
    });
  };

  const togglePlatform = (platform: ApifyPlatformId) => {
    const current = sourceConfig.apify.platforms[platform];
    onUpdateSourceConfig({
      ...sourceConfig,
      apify: {
        ...sourceConfig.apify,
        platforms: {
          ...sourceConfig.apify.platforms,
          [platform]: {
            ...current,
            enabled: !current.enabled,
          },
        },
      },
    });
  };

  const updatePlatformActorId = (platform: ApifyPlatformId, actorId: string) => {
    const current = sourceConfig.apify.platforms[platform];
    onUpdateSourceConfig({
      ...sourceConfig,
      apify: {
        ...sourceConfig.apify,
        platforms: {
          ...sourceConfig.apify.platforms,
          [platform]: {
            ...current,
            actorId,
          },
        },
      },
    });
  };

  const resetActorDefaults = () => {
    onUpdateSourceConfig({
      ...sourceConfig,
      apify: {
        ...sourceConfig.apify,
        platforms: DEFAULT_SOURCE_CONFIG.apify.platforms,
      },
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <section className="rounded-xl border sjh-card p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-50">
              Unified Apify Job Collection
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              One integration (<span className="font-mono text-slate-300">APIFY_API_TOKEN</span>) powers publicly accessible job collection across LinkedIn, Naukri, and Indeed using verified Apify Store Actors—no separate LinkedIn, Naukri, or Indeed tokens required.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 sjh-card-deep px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              Refresh Status
            </button>
            <button
              type="button"
              onClick={onStartHunt}
              className="rounded-md sjh-btn-primary px-4 py-2 text-xs font-semibold whitespace-nowrap"
            >
              START AI JOB HUNT →
            </button>
          </div>
        </div>
      </section>

      {/* Primary Apify Integration Card */}
      <section className="rounded-xl border sjh-card p-6 space-y-5">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-slate-100">
                Apify Multi-Source Collector
              </h3>
              <span className="text-xs text-slate-500">
                · LinkedIn + Naukri + Indeed
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              {apifyStatus?.state === 'connected' && (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="font-medium text-emerald-400">
                    APIFY_API_TOKEN Ready
                  </span>
                </>
              )}
              {(!apifyStatus || apifyStatus.state === 'requires_config') && (
                <>
                  <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                  <span className="font-medium text-amber-400">
                    Requires APIFY_API_TOKEN in Settings → Secrets
                  </span>
                </>
              )}
              {apifyStatus?.state === 'error' && (
                <>
                  <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
                  <span className="font-medium text-rose-400">
                    Connection Error
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-slate-400">
              {apifyStatus?.message ||
                'Add APIFY_API_TOKEN in AI Studio Settings → Secrets. Token stays strictly server-side.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onUpdateSourceConfig({
                  ...sourceConfig,
                  apify: {
                    ...sourceConfig.apify,
                    enabled: !sourceConfig.apify.enabled,
                  },
                })
              }
              className={`rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                sourceConfig.apify.enabled
                  ? 'border-blue-500/60 bg-blue-600/20 text-blue-300'
                  : 'border-slate-700/80 sjh-card-deep text-slate-400'
              }`}
            >
              {sourceConfig.apify.enabled ? 'Apify Enabled' : 'Apify Disabled'}
            </button>
            <button
              type="button"
              onClick={handleTestApify}
              disabled={testingApify}
              className="rounded-md border border-slate-700/80 sjh-card-deep px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
            >
              {testingApify ? 'Testing...' : 'Test Apify & Actors'}
            </button>
          </div>
        </div>

        {/* Verified Platform Actors behind Apify */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Verified Apify Store Actors (No Login Cookies / No CAPTCHA Bypass)
            </p>
            <button
              type="button"
              onClick={resetActorDefaults}
              className="text-[11px] text-slate-400 hover:text-slate-200"
            >
              Restore Verified Actor IDs
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {PLATFORM_ORDER.map((platform) => {
              const p = sourceConfig.apify.platforms[platform];
              return (
                <div
                  key={platform}
                  className="flex flex-col justify-between rounded-lg border sjh-card-deep p-4 space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-100">
                        {p.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => togglePlatform(platform)}
                        className={`rounded border px-2 py-1 text-[11px] font-medium ${
                          p.enabled
                            ? 'border-blue-500/60 bg-blue-600/20 text-blue-300'
                            : 'border-slate-700 bg-[#090D16] text-slate-400'
                        }`}
                      >
                        {p.enabled ? 'Active' : 'Paused'}
                      </button>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500">
                        Actor ID
                      </label>
                      <input
                        type="text"
                        value={p.actorId}
                        onChange={(e) =>
                          updatePlatformActorId(platform, e.target.value)
                        }
                        className="w-full rounded border border-slate-700 bg-[#090D16] px-2.5 py-1.5 font-mono text-[11px] text-slate-100 focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <p className="text-[11px] text-slate-400">
                      {p.verifiedSchemaNote}
                    </p>
                  </div>

                  <p className="border-t border-slate-800/80 pt-2 font-mono text-[10px] text-slate-500">
                    {p.pricingEstimate}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Search Parameters Sent to Apify */}
        <div className="border-t border-slate-800/80 pt-5 space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Parameters Sent to Apify Actors
            </p>
            <button
              type="button"
              onClick={applyApifySearchFields}
              className="rounded-md border border-slate-700/80 sjh-card-deep px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              Save Search Filters
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="sm:col-span-2 lg:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Target Job Titles (comma-separated)
              </label>
              <input
                type="text"
                value={apifyTitles}
                onChange={(e) => setApifyTitles(e.target.value)}
                onBlur={applyApifySearchFields}
                className="w-full rounded-md border border-slate-700/80 sjh-card-deep px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Preferred Locations (comma-separated)
              </label>
              <input
                type="text"
                value={apifyLocations}
                onChange={(e) => setApifyLocations(e.target.value)}
                onBlur={applyApifySearchFields}
                className="w-full rounded-md border border-slate-700/80 sjh-card-deep px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Experience Filter (Years)
              </label>
              <input
                type="number"
                min={0}
                max={20}
                step={0.5}
                value={sourceConfig.apify.experienceYears}
                onChange={(e) =>
                  onUpdateSourceConfig({
                    ...sourceConfig,
                    apify: {
                      ...sourceConfig.apify,
                      experienceYears: Math.max(0, Number(e.target.value)),
                    },
                  })
                }
                className="w-full rounded-md border border-slate-700/80 sjh-card-deep px-3 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Posting Date Window
              </label>
              <select
                value={sourceConfig.apify.postedWithinDays ?? 30}
                onChange={(e) =>
                  onUpdateSourceConfig({
                    ...sourceConfig,
                    apify: {
                      ...sourceConfig.apify,
                      postedWithinDays: Number(e.target.value) as
                        | 1
                        | 7
                        | 14
                        | 30,
                    },
                  })
                }
                className="w-full rounded-md border border-slate-700/80 sjh-card-deep px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value={1}>Last 24 Hours</option>
                <option value={7}>Last 7 Days</option>
                <option value={14}>Last 14 Days</option>
                <option value={30}>Last 30 Days</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Max Results / Platform (5–50)
              </label>
              <input
                type="number"
                min={5}
                max={50}
                value={sourceConfig.apify.maxResultsPerSource}
                onChange={(e) =>
                  onUpdateSourceConfig({
                    ...sourceConfig,
                    apify: {
                      ...sourceConfig.apify,
                      maxResultsPerSource: Math.min(
                        50,
                        Math.max(5, Number(e.target.value))
                      ),
                    },
                  })
                }
                className="w-full rounded-md border border-slate-700/80 sjh-card-deep px-3 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Opt-In Mock Demonstration Card */}
      <section className="rounded-xl border sjh-card p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-violet-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                Offline Mock Demonstration Dataset
              </h3>
              <span className="text-xs text-violet-400">
                · Labeled Mock Demonstration
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {mockStatus?.message ||
                'Optional sample India .NET roles for testing AI matching without spending Apify credits.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdateSourceConfig({
                ...sourceConfig,
                includeMockDemo: !sourceConfig.includeMockDemo,
              })
            }
            className={`rounded-md border px-3.5 py-2 text-xs font-medium shrink-0 whitespace-nowrap ${
              sourceConfig.includeMockDemo
                ? 'border-violet-500/60 bg-violet-600/20 text-violet-300'
                : 'border-slate-700/80 sjh-card-deep text-slate-400 hover:text-slate-200'
            }`}
          >
            {sourceConfig.includeMockDemo
              ? 'Demo Enabled'
              : 'Enable Demo Testing'}
          </button>
        </div>
      </section>
    </div>
  );
}
