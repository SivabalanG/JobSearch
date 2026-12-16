import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Cpu,
  History,
  Menu,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { CinematicBackdrop } from './components/CinematicBackdrop';
import { ThemeSettingsModal } from './components/ThemeSettingsModal';
import {
  DEFAULT_AI_PROVIDER_CONFIG,
  DEFAULT_JOB_EXPECTATIONS,
  DEFAULT_SOURCE_CONFIG,
  DEFAULT_THEME_PREFERENCES,
  STATIC_CANDIDATE_PROFILE,
} from './data/jobs';
import {
  AiJobHuntView,
  type AnalysisProgressState,
} from './modules/AiJobHuntView';
import { AiProvidersView } from './modules/AiProvidersView';
import { JobExpectationsView } from './modules/JobExpectationsView';
import { JobSourcesView } from './modules/JobSourcesView';
import { MyProfileView } from './modules/MyProfileView';
import { SearchHistoryView } from './modules/SearchHistoryView';
import {
  analyzeJobsBatch,
  collectHuntJobs,
  fetchAiProvidersOverview,
  fetchAiStatus,
  fetchSourcesStatus,
  saveAiProviderRoutingConfig,
} from './services/aiClient';
import type {
  AiProviderId,
  AiProviderRoutingConfig,
  AiProvidersOverviewResponse,
  AiServiceStatus,
  AiTokenUsage,
  DiscoveredJob,
  HuntRunResponse,
  JobExpectations,
  JobMatchEvaluation,
  NavTab,
  RankedJobOpportunity,
  SavedJobState,
  SearchHistoryReport,
  SourceAdapterStatus,
  SourceToggleConfig,
  StaticCandidateProfile,
  ThemePreferences,
} from './types';
import { loadFromStorage, saveToStorage } from './utils/matchEngine';

const STORAGE_KEYS = {
  profile: 'sjh_static_profile_v3',
  expectations: 'sjh_job_expectations_v3',
  sourceConfig: 'sjh_source_config_v4',
  aiConfig: 'sjh_ai_providers_v1',
  latestHunt: 'sjh_latest_hunt_v4',
  history: 'sjh_search_history_v4',
  savedStates: 'sjh_saved_job_states_v3',
  themePrefs: 'sjh_theme_prefs_v1',
};

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'profile', label: 'My Profile', icon: UserCheck },
  { id: 'expectations', label: 'Job Expectations', icon: SlidersHorizontal },
  { id: 'sources', label: 'Job Sources', icon: Radar },
  { id: 'hunt', label: 'AI Job Hunt', icon: Sparkles },
  { id: 'providers', label: 'AI Providers', icon: Cpu },
  { id: 'history', label: 'Search History', icon: History },
];

function recomputeSummaryAndRank(
  hunt: HuntRunResponse,
  telemetry?: {
    tokenUsage?: AiTokenUsage;
    providerUsed?: AiProviderId;
    modelUsed?: string;
    estimatedCostUsd?: number | null;
    processingDurationMs?: number;
    notice?: string;
  }
): HuntRunResponse {
  const ranked = [...hunt.opportunities]
    .sort((a, b) => {
      const scoreA = a.evaluation?.overallMatch ?? -1;
      const scoreB = b.evaluation?.overallMatch ?? -1;
      if (scoreB !== scoreA) return scoreB - scoreA;
      if (
        a.job.verificationStatus === 'Verified Active' &&
        b.job.verificationStatus !== 'Verified Active'
      ) {
        return -1;
      }
      if (
        b.job.verificationStatus === 'Verified Active' &&
        a.job.verificationStatus !== 'Verified Active'
      ) {
        return 1;
      }
      return b.job.postedAt.localeCompare(a.job.postedAt);
    })
    .slice(0, 50)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  const aiSucceededCount = ranked.filter((r) => Boolean(r.evaluation)).length;
  const aiFailedCount = ranked.filter(
    (r) => !r.evaluation && Boolean(r.aiError)
  ).length;

  return {
    ...hunt,
    opportunities: ranked,
    summary: {
      ...hunt.summary,
      excellentMatches: ranked.filter(
        (r) => r.evaluation?.matchCategory === 'Excellent'
      ).length,
      strongMatches: ranked.filter(
        (r) => r.evaluation?.matchCategory === 'Strong'
      ).length,
      goodMatches: ranked.filter(
        (r) => r.evaluation?.matchCategory === 'Good'
      ).length,
      potentialMatches: ranked.filter(
        (r) => r.evaluation?.matchCategory === 'Potential'
      ).length,
      exploreFurtherMatches: ranked.filter(
        (r) => r.evaluation?.matchCategory === 'Explore Further'
      ).length,
      poorMatches: ranked.filter(
        (r) => r.evaluation?.matchCategory === 'Poor Match'
      ).length,
      aiAnalysisAvailable: aiSucceededCount > 0,
      aiSucceededCount,
      aiFailedCount,
      aiTokenUsage: telemetry?.tokenUsage ?? hunt.summary.aiTokenUsage,
      aiProviderUsed: telemetry?.providerUsed ?? hunt.summary.aiProviderUsed,
      aiModelUsed: telemetry?.modelUsed ?? hunt.summary.aiModelUsed,
      aiEstimatedCostUsd:
        telemetry?.estimatedCostUsd !== undefined
          ? telemetry.estimatedCostUsd
          : hunt.summary.aiEstimatedCostUsd,
      aiProcessingDurationMs:
        telemetry?.processingDurationMs !== undefined
          ? telemetry.processingDurationMs
          : hunt.summary.aiProcessingDurationMs,
      aiNotice:
        telemetry?.notice !== undefined
          ? telemetry.notice
          : hunt.summary.aiNotice,
    },
  };
}

function toHistoryReport(hunt: HuntRunResponse): SearchHistoryReport {
  const failedSourcesCount = hunt.sourceReports.filter(
    (r) => r.status === 'failed'
  ).length;

  return {
    id: hunt.runId,
    executedAt: hunt.executedAt,
    sourceReports: hunt.sourceReports,
    summary: hunt.summary,
    failedSourcesCount,
    jobFingerprints: hunt.opportunities.map((o) => o.job.fingerprint),
    snapshotOpportunities: hunt.opportunities.slice(0, 50),
    topOpportunities: hunt.opportunities.slice(0, 25).map((o) => ({
      fingerprint: o.job.fingerprint,
      title: o.job.title,
      company: o.job.company,
      location: o.job.location,
      sourceName: o.job.sourceName,
      applyUrl: o.job.employerApplyUrl || o.job.applyUrl,
      overallMatch: o.evaluation?.overallMatch ?? null,
      matchCategory: o.evaluation?.matchCategory ?? null,
      verificationStatus: o.job.verificationStatus,
      collectionOrigin: o.job.collectionOrigin,
    })),
  };
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('profile');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);

  const [themePrefs, setThemePrefs] = useState<ThemePreferences>(() =>
    loadFromStorage(STORAGE_KEYS.themePrefs, DEFAULT_THEME_PREFERENCES)
  );
  const [profile, setProfile] = useState<StaticCandidateProfile>(() =>
    loadFromStorage(STORAGE_KEYS.profile, STATIC_CANDIDATE_PROFILE)
  );
  const [expectations, setExpectations] = useState<JobExpectations>(() =>
    loadFromStorage(STORAGE_KEYS.expectations, DEFAULT_JOB_EXPECTATIONS)
  );
  const [sourceConfig, setSourceConfig] = useState<SourceToggleConfig>(() => {
    const loaded = loadFromStorage(
      STORAGE_KEYS.sourceConfig,
      DEFAULT_SOURCE_CONFIG
    );
    return {
      ...DEFAULT_SOURCE_CONFIG,
      ...loaded,
      apify: {
        ...DEFAULT_SOURCE_CONFIG.apify,
        ...(loaded?.apify || {}),
        postedWithinDays: loaded?.apify?.postedWithinDays ?? 30,
      },
    };
  });
  const [aiConfig, setAiConfig] = useState<AiProviderRoutingConfig>(() =>
    loadFromStorage(STORAGE_KEYS.aiConfig, DEFAULT_AI_PROVIDER_CONFIG)
  );
  const [huntResult, setHuntResult] = useState<HuntRunResponse | null>(() =>
    loadFromStorage(STORAGE_KEYS.latestHunt, null)
  );
  const [historyReports, setHistoryReports] = useState<SearchHistoryReport[]>(
    () => loadFromStorage(STORAGE_KEYS.history, [])
  );
  const [savedStates, setSavedStates] = useState<Record<string, SavedJobState>>(
    () => loadFromStorage(STORAGE_KEYS.savedStates, {})
  );

  const [aiStatus, setAiStatus] = useState<AiServiceStatus | null>(null);
  const [providersOverview, setProvidersOverview] =
    useState<AiProvidersOverviewResponse | null>(null);
  const [sourcesStatus, setSourcesStatus] = useState<SourceAdapterStatus[]>([]);
  const [isHunting, setIsHunting] = useState(false);
  const [huntError, setHuntError] = useState('');
  const [analysisProgress, setAnalysisProgress] =
    useState<AnalysisProgressState | null>(null);

  const refreshStatuses = async () => {
    try {
      const [ai, sources, overview] = await Promise.all([
        fetchAiStatus(),
        fetchSourcesStatus(),
        fetchAiProvidersOverview(),
      ]);
      setAiStatus(ai);
      setSourcesStatus(sources);
      setProvidersOverview(overview);
    } catch {
      // Keep current state if server is restarting
    }
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themePrefs.theme);
    document.documentElement.setAttribute(
      'data-reduced-motion',
      themePrefs.reducedMotion ? 'true' : 'false'
    );
    saveToStorage(STORAGE_KEYS.themePrefs, themePrefs);
  }, [themePrefs]);

  useEffect(() => {
    void saveAiProviderRoutingConfig(aiConfig)
      .then((overview) => setProvidersOverview(overview))
      .catch(() => {})
      .finally(() => {
        void refreshStatuses();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.profile, profile);
  }, [profile]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.expectations, expectations);
  }, [expectations]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.sourceConfig, sourceConfig);
  }, [sourceConfig]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.aiConfig, aiConfig);
  }, [aiConfig]);

  useEffect(() => {
    if (huntResult) {
      saveToStorage(STORAGE_KEYS.latestHunt, huntResult);
    }
  }, [huntResult]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.history, historyReports);
  }, [historyReports]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.savedStates, savedStates);
  }, [savedStates]);

  const upsertHistoryReport = (hunt: HuntRunResponse) => {
    const rep = toHistoryReport(hunt);
    setHistoryReports((prev) => {
      const idx = prev.findIndex((r) => r.id === rep.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = rep;
        return copy;
      }
      return [rep, ...prev].slice(0, 20);
    });
  };

  const runBatchedAiAnalysis = async (
    baseHunt: HuntRunResponse,
    targetJobs: DiscoveredJob[]
  ) => {
    if (targetJobs.length === 0) return;

    const BATCH_SIZE = 3;
    let workingHunt = baseHunt;
    const accumulatedUsage: AiTokenUsage = {
      inputTokens: baseHunt.summary.aiTokenUsage?.inputTokens ?? 0,
      outputTokens: baseHunt.summary.aiTokenUsage?.outputTokens ?? 0,
      totalTokens: baseHunt.summary.aiTokenUsage?.totalTokens ?? 0,
    };
    let analyzedCount = 0;
    let succeededThisRun = 0;
    let failedThisRun = 0;
    let providerUsed: AiProviderId =
      baseHunt.summary.aiProviderUsed || aiConfig.primaryProvider;
    let modelUsed =
      baseHunt.summary.aiModelUsed ||
      aiConfig.providers[aiConfig.primaryProvider].model;
    let totalCostUsd = baseHunt.summary.aiEstimatedCostUsd ?? 0;
    let hasCost = typeof baseHunt.summary.aiEstimatedCostUsd === 'number';
    let totalDurationMs = baseHunt.summary.aiProcessingDurationMs ?? 0;
    let lastNotice: string | undefined = baseHunt.summary.aiNotice;

    setAnalysisProgress({
      phase: 'analyzing',
      collectedCount: baseHunt.opportunities.length,
      targetCount: targetJobs.length,
      analyzedCount: 0,
      succeededCount: 0,
      failedCount: 0,
      providerUsed,
      modelUsed,
      tokenUsage: accumulatedUsage,
      processingDurationMs: totalDurationMs,
      estimatedCostUsd: hasCost ? totalCostUsd : null,
    });

    for (let i = 0; i < targetJobs.length; i += BATCH_SIZE) {
      const batch = targetJobs.slice(i, i + BATCH_SIZE);
      try {
        const batchRes = await analyzeJobsBatch({
          profile,
          expectations,
          jobs: batch,
          aiConfig,
        });

        providerUsed = batchRes.providerUsed;
        modelUsed = batchRes.modelUsed;
        accumulatedUsage.inputTokens += batchRes.tokenUsage.inputTokens;
        accumulatedUsage.outputTokens += batchRes.tokenUsage.outputTokens;
        accumulatedUsage.totalTokens += batchRes.tokenUsage.totalTokens;
        totalDurationMs += batchRes.processingDurationMs;
        if (typeof batchRes.estimatedCostUsd === 'number') {
          totalCostUsd += batchRes.estimatedCostUsd;
          hasCost = true;
        }
        if (batchRes.notice) lastNotice = batchRes.notice;

        const resultMap = new Map(batchRes.results.map((r) => [r.jobId, r]));

        workingHunt = {
          ...workingHunt,
          opportunities: workingHunt.opportunities.map(
            (opp): RankedJobOpportunity => {
              const resItem = resultMap.get(opp.job.id);
              if (!resItem) return opp;
              if (resItem.ok && resItem.evaluation) {
                return {
                  ...opp,
                  job: {
                    ...opp.job,
                    requiredSkills:
                      resItem.extractedRequiredSkills || opp.job.requiredSkills,
                    preferredSkills:
                      resItem.extractedPreferredSkills ||
                      opp.job.preferredSkills,
                    responsibilities:
                      resItem.extractedResponsibilities ||
                      opp.job.responsibilities,
                  },
                  evaluation: resItem.evaluation,
                  aiError: undefined,
                };
              }
              return {
                ...opp,
                aiError: resItem.error || 'AI analysis failed.',
              };
            }
          ),
        };

        analyzedCount += batch.length;
        succeededThisRun += batchRes.succeededCount;
        failedThisRun += batchRes.failedCount;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Batch AI analysis request failed.';
        lastNotice = msg;
        const batchIds = new Set(batch.map((b) => b.id));
        workingHunt = {
          ...workingHunt,
          opportunities: workingHunt.opportunities.map((opp) =>
            batchIds.has(opp.job.id) ? { ...opp, aiError: msg } : opp
          ),
        };
        analyzedCount += batch.length;
        failedThisRun += batch.length;
      }

      const estimatedCostVal = hasCost
        ? Number(totalCostUsd.toFixed(6))
        : null;

      workingHunt = recomputeSummaryAndRank(workingHunt, {
        tokenUsage: { ...accumulatedUsage },
        providerUsed,
        modelUsed,
        estimatedCostUsd: estimatedCostVal,
        processingDurationMs: totalDurationMs,
        notice: lastNotice,
      });
      setHuntResult(workingHunt);
      upsertHistoryReport(workingHunt);

      setAnalysisProgress({
        phase: analyzedCount >= targetJobs.length ? 'complete' : 'analyzing',
        collectedCount: workingHunt.opportunities.length,
        targetCount: targetJobs.length,
        analyzedCount,
        succeededCount: succeededThisRun,
        failedCount: failedThisRun,
        providerUsed,
        modelUsed,
        tokenUsage: { ...accumulatedUsage },
        processingDurationMs: totalDurationMs,
        estimatedCostUsd: estimatedCostVal,
      });
    }

    void refreshStatuses();
  };

  const handleStartHunt = async () => {
    setActiveTab('hunt');
    setIsHunting(true);
    setHuntError('');
    setAnalysisProgress({
      phase: 'collecting',
      collectedCount: 0,
      targetCount: 0,
      analyzedCount: 0,
      succeededCount: 0,
      failedCount: 0,
    });

    const seenSet = new Set<string>();
    for (const rep of historyReports) {
      for (const fp of rep.jobFingerprints) {
        seenSet.add(fp);
      }
    }

    try {
      const collected = await collectHuntJobs({
        expectations,
        sourceConfig,
        previouslySeenFingerprints: Array.from(seenSet),
      });

      setHuntResult(collected);
      upsertHistoryReport(collected);

      const eligibleJobs = collected.opportunities
        .map((o) => o.job)
        .filter((j) => j.verificationStatus !== 'Expired/Unavailable');

      setAnalysisProgress({
        phase: eligibleJobs.length > 0 ? 'analyzing' : 'complete',
        collectedCount: collected.opportunities.length,
        targetCount: eligibleJobs.length,
        analyzedCount: 0,
        succeededCount: 0,
        failedCount: 0,
      });

      if (eligibleJobs.length > 0) {
        await runBatchedAiAnalysis(collected, eligibleJobs);
      }
    } catch (err) {
      setHuntError(
        err instanceof Error ? err.message : 'Failed to run AI Job Hunt.'
      );
      setAnalysisProgress(null);
    } finally {
      setIsHunting(false);
    }
  };

  const handleRetryUnscored = async (overrideHunt?: HuntRunResponse) => {
    const targetHunt = overrideHunt || huntResult;
    if (!targetHunt || isHunting) return;

    const unscoredJobs = targetHunt.opportunities
      .filter(
        (o) =>
          !o.evaluation && o.job.verificationStatus !== 'Expired/Unavailable'
      )
      .map((o) => o.job);

    if (unscoredJobs.length === 0) return;

    setIsHunting(true);
    setHuntError('');
    try {
      const clearedBase: HuntRunResponse = {
        ...targetHunt,
        summary: {
          ...targetHunt.summary,
          aiNotice: undefined,
        },
      };
      await runBatchedAiAnalysis(clearedBase, unscoredJobs);
    } catch (err) {
      setHuntError(
        err instanceof Error ? err.message : 'Retry batch analysis failed.'
      );
    } finally {
      setIsHunting(false);
    }
  };

  const handleReopenHistoryReport = (report: SearchHistoryReport) => {
    if (!report.snapshotOpportunities) return;
    const restoredHunt: HuntRunResponse = {
      runId: report.id,
      executedAt: report.executedAt,
      sourceReports: report.sourceReports,
      summary: report.summary,
      opportunities: report.snapshotOpportunities,
    };
    setHuntResult(restoredHunt);
    setAnalysisProgress(null);
    setHuntError('');
    setActiveTab('hunt');
  };

  const handleRetryHistoryReportAi = async (report: SearchHistoryReport) => {
    if (!report.snapshotOpportunities || isHunting) return;
    const restoredHunt: HuntRunResponse = {
      runId: report.id,
      executedAt: report.executedAt,
      sourceReports: report.sourceReports,
      summary: report.summary,
      opportunities: report.snapshotOpportunities,
    };
    setHuntResult(restoredHunt);
    setActiveTab('hunt');
    await handleRetryUnscored(restoredHunt);
  };

  const handleUpdateJobEvaluation = (
    jobId: string,
    evaluation: JobMatchEvaluation
  ) => {
    setHuntResult((prev) => {
      if (!prev) return prev;
      const updated = recomputeSummaryAndRank({
        ...prev,
        opportunities: prev.opportunities.map((opp) =>
          opp.job.id === jobId
            ? { ...opp, evaluation, aiError: undefined }
            : opp
        ),
      });
      upsertHistoryReport(updated);
      return updated;
    });
    void refreshStatuses();
  };

  const handleUpdateSavedState = (
    fingerprint: string,
    patch: Partial<SavedJobState>
  ) => {
    setSavedStates((prev) => {
      const current = prev[fingerprint] || {
        saved: false,
        applied: false,
        notes: '',
      };
      return {
        ...prev,
        [fingerprint]: { ...current, ...patch },
      };
    });
  };

  const handleUpdateSingleSourceStatus = (updated: SourceAdapterStatus) => {
    setSourcesStatus((prev) =>
      prev.map((s) => (s.id === updated.id ? updated : s))
    );
  };

  const activeNavMeta =
    NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  return (
    <div className="relative flex min-h-screen sjh-shell">
      <CinematicBackdrop theme={themePrefs.theme} />

      {/* Desktop Sidebar */}
      <aside
        className={`relative z-10 hidden shrink-0 flex-col border-r sjh-sidebar transition-all duration-200 md:flex ${
          sidebarCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-4">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sjh-btn-primary">
                <Briefcase className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="font-display truncate text-xs font-bold tracking-wider text-slate-50">
                  SOLO JOB HUNTER
                </p>
                <p className="truncate text-[10px] text-slate-400">
                  AI Job Hunting Machine
                </p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((p) => !p)}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--sjh-surface-selected)] sjh-accent-text'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                }`}
                title={item.label}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800/80 p-3 space-y-3">
          <button
            type="button"
            onClick={() => setThemeModalOpen(true)}
            className="flex w-full items-center gap-3 rounded-lg border border-slate-800/80 sjh-card-deep px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100 whitespace-nowrap"
            title="Theme & Motion Settings"
          >
            <Palette className="h-4 w-4 shrink-0 sjh-accent-text" />
            {!sidebarCollapsed && <span>Settings &amp; Themes</span>}
          </button>

          {!sidebarCollapsed && (
            <div className="px-1 text-[11px] text-slate-400 space-y-1">
              <p className="font-semibold text-slate-200">{profile.name}</p>
              <p>{profile.professionalExperienceLabel} · India</p>
              <p className="text-slate-500 truncate">
                Primary AI: {aiConfig.primaryProvider.toUpperCase()} (
                {aiConfig.providers[aiConfig.primaryProvider].model})
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col border-r sjh-sidebar p-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span className="font-display text-xs font-bold tracking-wider text-slate-50">
                SOLO JOB HUNTER
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md p-1 text-slate-400 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="mt-4 flex-1 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium ${
                      active
                        ? 'bg-[var(--sjh-surface-selected)] sjh-accent-text'
                        : 'text-slate-400 hover:bg-slate-800/70'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setThemeModalOpen(true);
              }}
              className="mt-3 flex w-full items-center gap-2 rounded-lg border border-slate-800 sjh-card-deep px-3 py-2 text-xs text-slate-300"
            >
              <Palette className="h-4 w-4 sjh-accent-text" />
              <span>Settings &amp; Themes</span>
            </button>
          </aside>
        </div>
      )}

      {/* Main Viewport */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b sjh-header px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-sm font-semibold text-slate-100">
                {activeNavMeta.label}
              </h1>
              <p className="text-[11px] text-slate-400">
                SOLO JOB HUNTER — Your Personal AI Job Hunting Machine
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="hidden text-slate-400 sm:inline tabular-nums">
              Target: ₹{expectations.expectedCtcLpa} LPA ·{' '}
              {expectations.preferredLocations.slice(0, 3).join(', ')}
            </span>
            <button
              type="button"
              onClick={() => setThemeModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 sjh-card-deep px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
              title="Switch Cinematic Theme & Motion Settings"
            >
              <Palette className="h-3.5 w-3.5 sjh-accent-text" />
              <span className="hidden sm:inline">Theme</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {activeTab === 'profile' && (
            <MyProfileView
              profile={profile}
              expectations={expectations}
              sourceConfig={sourceConfig}
              sourcesStatus={sourcesStatus}
              aiStatus={aiStatus}
              lastSearchDate={historyReports[0]?.executedAt ?? null}
              isHunting={isHunting}
              onStartHunt={handleStartHunt}
              onUpdateProfile={setProfile}
              onResetProfile={() => setProfile(STATIC_CANDIDATE_PROFILE)}
              onNavigate={(tab) => setActiveTab(tab)}
              onOpenThemeSettings={() => setThemeModalOpen(true)}
            />
          )}

          {activeTab === 'expectations' && (
            <JobExpectationsView
              expectations={expectations}
              onUpdateExpectations={setExpectations}
              onResetExpectations={() =>
                setExpectations(DEFAULT_JOB_EXPECTATIONS)
              }
              onNextStep={() => setActiveTab('sources')}
            />
          )}

          {activeTab === 'sources' && (
            <JobSourcesView
              sourceConfig={sourceConfig}
              sourcesStatus={sourcesStatus}
              onUpdateSourceConfig={setSourceConfig}
              onUpdateSourceStatus={handleUpdateSingleSourceStatus}
              onRefreshAllStatuses={refreshStatuses}
              onStartHunt={handleStartHunt}
            />
          )}

          {activeTab === 'hunt' && (
            <AiJobHuntView
              profile={profile}
              expectations={expectations}
              aiStatus={aiStatus}
              aiConfig={aiConfig}
              huntResult={huntResult}
              isHunting={isHunting}
              huntError={huntError}
              analysisProgress={analysisProgress}
              savedStates={savedStates}
              onStartHunt={handleStartHunt}
              onRetryUnscored={() => handleRetryUnscored()}
              onUpdateJobEvaluation={handleUpdateJobEvaluation}
              onUpdateSavedState={handleUpdateSavedState}
            />
          )}

          {activeTab === 'providers' && (
            <AiProvidersView
              aiConfig={aiConfig}
              overview={providersOverview}
              onUpdateAiConfig={setAiConfig}
              onUpdateOverview={setProvidersOverview}
              onRefreshOverview={refreshStatuses}
            />
          )}

          {activeTab === 'history' && (
            <SearchHistoryView
              reports={historyReports}
              savedStates={savedStates}
              isHunting={isHunting}
              onReopenReport={handleReopenHistoryReport}
              onRetryReportAi={handleRetryHistoryReportAi}
              onUpdateSavedState={handleUpdateSavedState}
              onClearHistory={() => setHistoryReports([])}
            />
          )}
        </main>
      </div>

      <ThemeSettingsModal
        open={themeModalOpen}
        preferences={themePrefs}
        onClose={() => setThemeModalOpen(false)}
        onChangePreferences={setThemePrefs}
      />
    </div>
  );
}

export default App;
