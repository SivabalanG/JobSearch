import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Filter,
  Play,
  RotateCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { evaluateSingleJob } from '../services/aiClient';
import type {
  AiProviderId,
  AiProviderRoutingConfig,
  AiServiceStatus,
  AiTokenUsage,
  ApplicationStatus,
  DiscoveredJob,
  HuntRunResponse,
  JobExpectations,
  JobMatchEvaluation,
  RankedJobOpportunity,
  SavedJobState,
  StaticCandidateProfile,
  VerificationStatus,
} from '../types';
import {
  getCategoryTextStyle,
  getPriorityTextStyle,
  getVerificationTextStyle,
} from '../utils/matchEngine';

export interface AnalysisProgressState {
  phase: 'collecting' | 'analyzing' | 'complete';
  collectedCount: number;
  targetCount: number;
  analyzedCount: number;
  succeededCount: number;
  failedCount: number;
  providerUsed?: AiProviderId;
  modelUsed?: string;
  tokenUsage?: AiTokenUsage;
  processingDurationMs?: number;
  estimatedCostUsd?: number | null;
}

interface AiJobHuntViewProps {
  profile: StaticCandidateProfile;
  expectations: JobExpectations;
  aiStatus: AiServiceStatus | null;
  aiConfig: AiProviderRoutingConfig;
  huntResult: HuntRunResponse | null;
  isHunting: boolean;
  huntError: string;
  analysisProgress: AnalysisProgressState | null;
  savedStates: Record<string, SavedJobState>;
  onStartHunt: () => void;
  onRetryUnscored: () => void;
  onUpdateJobEvaluation: (
    jobId: string,
    evaluation: JobMatchEvaluation
  ) => void;
  onUpdateSavedState: (
    fingerprint: string,
    patch: Partial<SavedJobState>
  ) => void;
}

const APPLICATION_STATUS_OPTIONS: ApplicationStatus[] = [
  'Interested',
  'Saved',
  'Applied',
  'Recruiter Contacted',
  'Interview',
  'Rejected',
  'Offer Received',
];

const VERIFICATION_STATUS_OPTIONS: VerificationStatus[] = [
  'Verified Active',
  'Unverified',
  'Collected',
  'Reposted',
  'Duplicate',
  'Expired/Unavailable',
  'Mock Demonstration',
];

type SortByOption =
  | 'highest_match'
  | 'latest_posting'
  | 'highest_salary'
  | 'best_experience';

function isValidHttpUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function resolveApplicationTarget(job: DiscoveredJob): {
  url: string | null;
  isEmployerDirect: boolean;
  disabled: boolean;
  reason?: string;
} {
  if (job.verificationStatus === 'Expired/Unavailable') {
    return {
      url: null,
      isEmployerDirect: false,
      disabled: true,
      reason: 'Listing expired or unavailable',
    };
  }
  if (isValidHttpUrl(job.employerApplyUrl)) {
    return {
      url: job.employerApplyUrl!,
      isEmployerDirect: true,
      disabled: false,
    };
  }
  if (isValidHttpUrl(job.applyUrl)) {
    return {
      url: job.applyUrl,
      isEmployerDirect: false,
      disabled: false,
    };
  }
  return {
    url: null,
    isEmployerDirect: false,
    disabled: true,
    reason: 'Application link unavailable',
  };
}

function getEffectiveAppStatus(state?: SavedJobState): ApplicationStatus | null {
  if (!state) return null;
  if (state.status) return state.status;
  if (state.applied) return 'Applied';
  if (state.saved) return 'Saved';
  return null;
}

function getAppStatusTextClass(status: ApplicationStatus | null): string {
  switch (status) {
    case 'Applied':
    case 'Recruiter Contacted':
      return 'text-emerald-400';
    case 'Interview':
    case 'Offer Received':
      return 'text-cyan-300';
    case 'Rejected':
      return 'text-rose-400';
    case 'Saved':
    case 'Interested':
      return 'text-blue-400';
    default:
      return 'text-slate-400';
  }
}

function daysSincePosted(postedAt: string): number | null {
  const ts = Date.parse(postedAt);
  if (Number.isNaN(ts)) return null;
  return Math.max(0, (Date.now() - ts) / 86_400_000);
}

export function AiJobHuntView({
  profile,
  expectations,
  aiStatus,
  aiConfig,
  huntResult,
  isHunting,
  huntError,
  analysisProgress,
  savedStates,
  onStartHunt,
  onRetryUnscored,
  onUpdateJobEvaluation,
  onUpdateSavedState,
}: AiJobHuntViewProps) {
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [minMatchFilter, setMinMatchFilter] = useState<number>(70);
  const [locationFilter, setLocationFilter] = useState<string>('ALL');
  const [experienceFilter, setExperienceFilter] = useState<
    'ALL' | '0-2' | '2-5' | '5+'
  >('ALL');
  const [salaryFilter, setSalaryFilter] = useState<
    'ALL' | 'disclosed' | '9plus' | '6to8'
  >('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [companyFilter, setCompanyFilter] = useState<string>('ALL');
  const [postingDateFilter, setPostingDateFilter] = useState<
    'ALL' | '1d' | '7d' | '30d'
  >('ALL');
  const [verificationFilter, setVerificationFilter] = useState<
    'ALL' | VerificationStatus
  >('ALL');
  const [appStatusFilter, setAppStatusFilter] = useState<
    'ALL' | 'untracked' | ApplicationStatus
  >('ALL');
  const [sortBy, setSortBy] = useState<SortByOption>('highest_match');

  const [showLowRelevance, setShowLowRelevance] = useState(false);
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [evalError, setEvalError] = useState('');

  const opportunities = huntResult?.opportunities ?? [];

  const unscoredEligibleCount = useMemo(
    () =>
      opportunities.filter(
        (o) =>
          !o.evaluation && o.job.verificationStatus !== 'Expired/Unavailable'
      ).length,
    [opportunities]
  );

  const filterFacetOptions = useMemo(() => {
    const locations = new Set<string>();
    const companies = new Set<string>();
    const sources = new Set<string>();

    for (const item of opportunities) {
      const city = item.job.location.split(',')[0]?.trim();
      if (city) locations.add(city);
      if (item.job.company) companies.add(item.job.company);
      if (item.job.sourcePlatform) sources.add(item.job.sourcePlatform);
      else if (item.job.sourceName) sources.add(item.job.sourceName);
    }

    return {
      locations: Array.from(locations).sort((a, b) => a.localeCompare(b)),
      companies: Array.from(companies).sort((a, b) => a.localeCompare(b)),
      sources: Array.from(sources).sort((a, b) => a.localeCompare(b)),
    };
  }, [opportunities]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    minMatchFilter !== 70 ||
    locationFilter !== 'ALL' ||
    experienceFilter !== 'ALL' ||
    salaryFilter !== 'ALL' ||
    sourceFilter !== 'ALL' ||
    companyFilter !== 'ALL' ||
    postingDateFilter !== 'ALL' ||
    verificationFilter !== 'ALL' ||
    appStatusFilter !== 'ALL' ||
    sortBy !== 'highest_match';

  const resetAllFilters = () => {
    setSearchQuery('');
    setMinMatchFilter(70);
    setLocationFilter('ALL');
    setExperienceFilter('ALL');
    setSalaryFilter('ALL');
    setSourceFilter('ALL');
    setCompanyFilter('ALL');
    setPostingDateFilter('ALL');
    setVerificationFilter('ALL');
    setAppStatusFilter('ALL');
    setSortBy('highest_match');
  };

  const { mainList, lowRelevanceList } = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const matchesFilters = (item: RankedJobOpportunity) => {
      const { job } = item;

      if (query) {
        const haystack = [
          job.title,
          job.company,
          job.location,
          job.sourceName,
          ...job.requiredSkills,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      if (
        locationFilter !== 'ALL' &&
        !job.location.toLowerCase().includes(locationFilter.toLowerCase())
      ) {
        return false;
      }

      if (companyFilter !== 'ALL' && job.company !== companyFilter) {
        return false;
      }

      if (sourceFilter !== 'ALL') {
        const platform = job.sourcePlatform || job.sourceName;
        if (platform !== sourceFilter && job.sourceName !== sourceFilter) {
          return false;
        }
      }

      if (
        verificationFilter !== 'ALL' &&
        job.verificationStatus !== verificationFilter
      ) {
        return false;
      }

      if (experienceFilter !== 'ALL') {
        const minY = job.minYearsRequired ?? 0;
        const maxY = job.maxYearsRequired ?? minY;
        if (experienceFilter === '0-2' && minY > 2) return false;
        if (experienceFilter === '2-5' && (maxY < 2 || minY > 5)) return false;
        if (experienceFilter === '5+' && maxY < 5) return false;
      }

      if (salaryFilter !== 'ALL') {
        if (salaryFilter === 'disclosed' && !job.salaryDisclosed) return false;
        if (
          salaryFilter === '9plus' &&
          (!job.salaryDisclosed || (job.salaryMaxLpa ?? 0) < 9)
        ) {
          return false;
        }
        if (
          salaryFilter === '6to8' &&
          (!job.salaryDisclosed ||
            (job.salaryMinLpa ?? 99) > 8.5 ||
            (job.salaryMaxLpa ?? 0) < 6)
        ) {
          return false;
        }
      }

      if (postingDateFilter !== 'ALL') {
        const ageDays = daysSincePosted(job.postedAt);
        if (ageDays !== null) {
          if (postingDateFilter === '1d' && ageDays > 1.5) return false;
          if (postingDateFilter === '7d' && ageDays > 7.5) return false;
          if (postingDateFilter === '30d' && ageDays > 30.5) return false;
        }
      }

      if (appStatusFilter !== 'ALL') {
        const effStatus = getEffectiveAppStatus(savedStates[job.fingerprint]);
        if (appStatusFilter === 'untracked' && effStatus !== null) return false;
        if (appStatusFilter !== 'untracked' && effStatus !== appStatusFilter) {
          return false;
        }
      }

      return true;
    };

    const main: RankedJobOpportunity[] = [];
    const low: RankedJobOpportunity[] = [];

    for (const item of opportunities) {
      if (!matchesFilters(item)) continue;

      const score = item.evaluation?.overallMatch ?? null;

      if (score !== null && score < 50 && minMatchFilter > 0) {
        low.push(item);
        continue;
      }

      if (score !== null && score < minMatchFilter) {
        continue;
      }

      main.push(item);
    }

    const comparator = (a: RankedJobOpportunity, b: RankedJobOpportunity) => {
      if (sortBy === 'latest_posting') {
        return b.job.postedAt.localeCompare(a.job.postedAt);
      }
      if (sortBy === 'highest_salary') {
        const salA = a.job.salaryMaxLpa ?? a.job.salaryMinLpa ?? -1;
        const salB = b.job.salaryMaxLpa ?? b.job.salaryMinLpa ?? -1;
        if (salB !== salA) return salB - salA;
      }
      if (sortBy === 'best_experience') {
        const expA = a.evaluation?.experienceMatch.score ?? -1;
        const expB = b.evaluation?.experienceMatch.score ?? -1;
        if (expB !== expA) return expB - expA;
      }
      const scoreA = a.evaluation?.overallMatch ?? -1;
      const scoreB = b.evaluation?.overallMatch ?? -1;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.job.postedAt.localeCompare(a.job.postedAt);
    };

    main.sort(comparator);
    low.sort(comparator);

    return { mainList: main, lowRelevanceList: low };
  }, [
    opportunities,
    searchQuery,
    minMatchFilter,
    locationFilter,
    experienceFilter,
    salaryFilter,
    sourceFilter,
    companyFilter,
    postingDateFilter,
    verificationFilter,
    appStatusFilter,
    sortBy,
    savedStates,
  ]);

  const activeItem = useMemo(() => {
    return (
      opportunities.find((o) => o.job.id === selectedJobId) ||
      mainList[0] ||
      lowRelevanceList[0] ||
      opportunities[0] ||
      null
    );
  }, [opportunities, selectedJobId, mainList, lowRelevanceList]);

  const handleEvaluateJob = async (job: DiscoveredJob) => {
    setEvaluatingId(job.id);
    setEvalError('');
    try {
      const { evaluation } = await evaluateSingleJob({
        profile,
        expectations,
        job,
        aiConfig,
      });
      onUpdateJobEvaluation(job.id, evaluation);
    } catch (err) {
      setEvalError(
        err instanceof Error ? err.message : 'Failed to run AI evaluation.'
      );
    } finally {
      setEvaluatingId(null);
    }
  };

  const handleMarkAsApplied = (job: DiscoveredJob) => {
    const existing = savedStates[job.fingerprint];
    const currentStatus = getEffectiveAppStatus(existing);
    if (
      existing?.applied ||
      currentStatus === 'Applied' ||
      currentStatus === 'Recruiter Contacted' ||
      currentStatus === 'Interview' ||
      currentStatus === 'Offer Received'
    ) {
      // Prevent duplicate accidental overwrites once applied
      return;
    }

    const target = resolveApplicationTarget(job);
    onUpdateSavedState(job.fingerprint, {
      applied: true,
      saved: true,
      status: 'Applied',
      appliedAt: new Date().toISOString(),
      jobTitle: job.title,
      company: job.company,
      location: job.location,
      applyUrl: target.url || job.applyUrl,
      sourceName: job.sourceName,
    });
  };

  const handleChangeAppStatus = (
    job: DiscoveredJob,
    nextStatus: ApplicationStatus
  ) => {
    const existing = savedStates[job.fingerprint];
    const target = resolveApplicationTarget(job);
    const isAppliedStage =
      nextStatus === 'Applied' ||
      nextStatus === 'Recruiter Contacted' ||
      nextStatus === 'Interview' ||
      nextStatus === 'Offer Received';

    onUpdateSavedState(job.fingerprint, {
      status: nextStatus,
      saved: nextStatus !== 'Rejected',
      applied: isAppliedStage,
      appliedAt:
        isAppliedStage && !existing?.appliedAt
          ? new Date().toISOString()
          : existing?.appliedAt,
      jobTitle: job.title,
      company: job.company,
      location: job.location,
      applyUrl: target.url || job.applyUrl,
      sourceName: job.sourceName,
    });
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Top Hunt Control + Summary Bar */}
      <section className="rounded-xl border sjh-card p-5 space-y-4">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-50">
              AI Job Hunt &amp; Explainable Matching
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Collects openings from active sources, removes duplicates, checks
              employer/source application links, and ranks fit with unified
              40/25/15/10/10 scoring. Showing 70%+ matches by default.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {unscoredEligibleCount > 0 && (
              <button
                type="button"
                onClick={onRetryUnscored}
                disabled={isHunting}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-500/50 bg-blue-600/15 px-4 py-2.5 text-xs font-semibold text-blue-300 hover:bg-blue-600/25 disabled:opacity-60 whitespace-nowrap"
              >
                <RotateCw
                  className={`h-3.5 w-3.5 ${isHunting ? 'animate-spin' : ''}`}
                />
                Retry Unscored ({unscoredEligibleCount})
              </button>
            )}
            <button
              type="button"
              onClick={onStartHunt}
              disabled={isHunting}
              className="inline-flex items-center justify-center gap-2 rounded-lg sjh-btn-primary px-5 py-2.5 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {isHunting ? 'Processing...' : 'START AI JOB HUNT'}
            </button>
          </div>
        </div>

        {/* Live Batch Progress Strip */}
        {(analysisProgress ||
          (huntResult &&
            (huntResult.summary.aiSucceededCount ||
              huntResult.summary.aiFailedCount))) && (
          <div className="rounded-lg border sjh-card-deep p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-200 tabular-nums">
                {analysisProgress?.phase === 'collecting'
                  ? 'Collecting & verifying live listings via Apify...'
                  : analysisProgress
                  ? `${analysisProgress.collectedCount} jobs collected · ${analysisProgress.analyzedCount} / ${analysisProgress.targetCount} jobs analysed (batches of 3)`
                  : `${huntResult?.summary.totalDiscovered ?? 0} jobs collected · ${
                      huntResult?.summary.aiSucceededCount ?? 0
                    } scored · ${huntResult?.summary.aiFailedCount ?? 0} failed`}
              </span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                Succeeded:{' '}
                <strong className="text-emerald-400">
                  {analysisProgress?.succeededCount ??
                    huntResult?.summary.aiSucceededCount ??
                    0}
                </strong>{' '}
                · Failed:{' '}
                <strong
                  className={
                    (analysisProgress?.failedCount ??
                      huntResult?.summary.aiFailedCount ??
                      0) > 0
                      ? 'text-rose-400'
                      : 'text-slate-300'
                  }
                >
                  {analysisProgress?.failedCount ??
                    huntResult?.summary.aiFailedCount ??
                    0}
                </strong>
                {(analysisProgress?.providerUsed ||
                  huntResult?.summary.aiProviderUsed) &&
                  ` · ${
                    analysisProgress?.providerUsed ||
                    huntResult?.summary.aiProviderUsed
                  }`}
                {(analysisProgress?.modelUsed ||
                  huntResult?.summary.aiModelUsed) &&
                  ` (${
                    analysisProgress?.modelUsed ||
                    huntResult?.summary.aiModelUsed
                  })`}
                {(analysisProgress?.tokenUsage?.totalTokens ||
                  huntResult?.summary.aiTokenUsage?.totalTokens) ? (
                  <>
                    {' '}
                    ·{' '}
                    {(
                      analysisProgress?.tokenUsage?.totalTokens ??
                      huntResult?.summary.aiTokenUsage?.totalTokens ??
                      0
                    ).toLocaleString()}{' '}
                    tokens
                  </>
                ) : null}
                {typeof (analysisProgress?.estimatedCostUsd ??
                  huntResult?.summary.aiEstimatedCostUsd) === 'number' && (
                  <>
                    {' '}
                    · $
                    {(
                      (analysisProgress?.estimatedCostUsd ??
                        huntResult?.summary.aiEstimatedCostUsd) as number
                    ).toFixed(4)}
                  </>
                )}
                {typeof (analysisProgress?.processingDurationMs ??
                  huntResult?.summary.aiProcessingDurationMs) === 'number' &&
                  (analysisProgress?.processingDurationMs ??
                    huntResult?.summary.aiProcessingDurationMs ??
                    0) > 0 && (
                    <>
                      {' '}
                      ·{' '}
                      {(
                        ((analysisProgress?.processingDurationMs ??
                          huntResult?.summary.aiProcessingDurationMs ??
                          0) as number) / 1000
                      ).toFixed(1)}
                      s
                    </>
                  )}
              </span>
            </div>
            {analysisProgress && analysisProgress.targetCount > 0 && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-blue-500 transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (analysisProgress.analyzedCount /
                          analysisProgress.targetCount) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
            )}
          </div>
        )}

        {huntError && (
          <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {huntError}
          </div>
        )}

        {huntResult?.summary.aiNotice && (
          <div className="flex items-start gap-2.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{huntResult.summary.aiNotice}</span>
          </div>
        )}

        {!aiStatus?.configured && !huntResult?.summary.aiNotice && (
          <div className="flex items-start gap-2.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Primary AI provider ({aiConfig.primaryProvider.toUpperCase()})
              secret is not configured in Settings → Secrets yet. Live job
              collection and URL verification still run, and configured fallback
              providers remain available if enabled in AI Providers.
            </span>
          </div>
        )}

        {huntResult && (
          <>
            {/* Summary Counters */}
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 lg:grid-cols-10">
              <MetricCell
                label="Discovered"
                value={huntResult.summary.totalDiscovered}
              />
              <MetricCell
                label="Verified Active"
                value={huntResult.summary.verifiedActive}
                accent="text-emerald-400"
              />
              <MetricCell
                label="Excellent 90+"
                value={huntResult.summary.excellentMatches}
                accent="text-emerald-400"
              />
              <MetricCell
                label="Strong 80–89"
                value={huntResult.summary.strongMatches}
                accent="text-blue-400"
              />
              <MetricCell
                label="Good 70–79"
                value={huntResult.summary.goodMatches}
                accent="text-sky-300"
              />
              <MetricCell
                label="Potential 50–69"
                value={
                  huntResult.summary.potentialMatches +
                  huntResult.summary.exploreFurtherMatches
                }
                accent="text-amber-400"
              />
              <MetricCell
                label="Unverified"
                value={huntResult.summary.unverifiedJobs}
                accent="text-amber-300"
              />
              <MetricCell
                label="Expired"
                value={huntResult.summary.expiredOrUnavailable}
                accent="text-rose-400"
              />
              <MetricCell
                label="Dupes Removed"
                value={huntResult.summary.duplicatesRemoved}
              />
              <MetricCell
                label="Cross-Source"
                value={huntResult.summary.crossPlatformDuplicates ?? 0}
                accent="text-cyan-300"
              />
            </div>

            {/* Source Run Breakdown */}
            <div className="space-y-2 border-t border-slate-800/80 pt-3 text-[11px] text-slate-400">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {huntResult.sourceReports.map((rep) => (
                    <span key={rep.sourceId}>
                      <strong className="text-slate-200">
                        {rep.sourceName}:
                      </strong>{' '}
                      {rep.status === 'success'
                        ? `${rep.collectedCount} found`
                        : `${rep.status} (${rep.message})`}
                    </span>
                  ))}
                  {(huntResult.summary.repostedCount ?? 0) > 0 && (
                    <span className="text-amber-400 tabular-nums">
                      · {huntResult.summary.repostedCount} reposted roles flagged
                    </span>
                  )}
                </div>
                {typeof huntResult.summary.totalApifyCostUsd === 'number' && (
                  <span className="font-mono text-emerald-400 tabular-nums">
                    Apify Run Cost: $
                    {huntResult.summary.totalApifyCostUsd.toFixed(4)}
                    {typeof huntResult.summary.totalApifyComputeUnits ===
                    'number'
                      ? ` · ${huntResult.summary.totalApifyComputeUnits.toFixed(
                          4
                        )} CU`
                      : ''}
                  </span>
                )}
              </div>

              {huntResult.summary.apifyUsage &&
                huntResult.summary.apifyUsage.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {huntResult.summary.apifyUsage.map((u) => (
                      <div
                        key={u.platform}
                        className="rounded-lg border sjh-card-deep px-3 py-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-200">
                            {u.platformName}
                          </span>
                          <span
                            className={`font-mono text-[10px] font-semibold ${
                              u.status === 'SUCCEEDED'
                                ? 'text-emerald-400'
                                : u.status === 'FAILED'
                                ? 'text-rose-400'
                                : u.status === 'REQUIRES_CONFIG'
                                ? 'text-amber-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {u.status}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                          {u.actorId}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {u.message}
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-slate-300 tabular-nums">
                          Collected: {u.collectedCount} · Failed: {u.failedCount ?? 0}
                          {u.usageTotalUsd !== null
                            ? ` · $${u.usageTotalUsd.toFixed(4)}`
                            : ''}
                          {u.computeUnits !== null
                            ? ` · ${u.computeUnits.toFixed(4)} CU`
                            : ''}
                          {u.durationSec !== null ? ` · ${u.durationSec}s` : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
            </div>
          </>
        )}
      </section>

      {!huntResult ? (
        <section className="rounded-xl border sjh-card p-12 text-center space-y-3">
          <Sparkles className="mx-auto h-8 w-8 sjh-accent-text" />
          <h3 className="text-base font-semibold text-slate-100">
            Ready to Run Your Personal AI Job Hunt
          </h3>
          <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-400">
            Click START AI JOB HUNT above to query all enabled sources,
            deduplicate India .NET / ASP.NET Core / React / SQL opportunities,
            verify active URLs, and rank matches against your Syncfusion Bold BI
            profile.
          </p>
        </section>
      ) : (
        <>
          {/* Comprehensive Filter & Sort Controls */}
          <section className="rounded-xl border sjh-card p-4 space-y-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title, company, city, or skill..."
                  className="w-full rounded-md border border-slate-700/80 sjh-card-deep py-2 pl-9 pr-3 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <div className="flex items-center gap-1.5 text-slate-400">
                  <Filter className="h-3.5 w-3.5" />
                  <span className="font-mono tabular-nums">
                    {mainList.length} shown
                  </span>
                </div>

                <select
                  aria-label="Sort opportunities"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortByOption)}
                  className="rounded-md border border-slate-700/80 sjh-card-deep px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                >
                  <option value="highest_match">Sort: Highest Match %</option>
                  <option value="latest_posting">Sort: Latest Posting</option>
                  <option value="highest_salary">Sort: Highest Salary</option>
                  <option value="best_experience">
                    Sort: Best Experience Alignment
                  </option>
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="rounded-md border border-slate-700/80 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
              <select
                aria-label="Minimum Match Percentage"
                value={minMatchFilter}
                onChange={(e) => setMinMatchFilter(Number(e.target.value))}
                className="rounded-md border border-slate-700/80 sjh-card-deep px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value={70}>Match: 70%+ (Default)</option>
                <option value={90}>Match: 90%+ Excellent</option>
                <option value={80}>Match: 80%+ Strong</option>
                <option value={50}>Match: 50%+ Potential</option>
                <option value={0}>Match: All Scored</option>
              </select>

              <select
                aria-label="Filter by Location"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                className="rounded-md border border-slate-700/80 sjh-card-deep px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="ALL">Location: All</option>
                {filterFacetOptions.locations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by Experience"
                value={experienceFilter}
                onChange={(e) =>
                  setExperienceFilter(
                    e.target.value as 'ALL' | '0-2' | '2-5' | '5+'
                  )
                }
                className="rounded-md border border-slate-700/80 sjh-card-deep px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="ALL">Experience: All</option>
                <option value="2-5">2–5 Years (Primary)</option>
                <option value="0-2">0–2 Years</option>
                <option value="5+">5+ Years</option>
              </select>

              <select
                aria-label="Filter by Salary"
                value={salaryFilter}
                onChange={(e) =>
                  setSalaryFilter(
                    e.target.value as 'ALL' | 'disclosed' | '9plus' | '6to8'
                  )
                }
                className="rounded-md border border-slate-700/80 sjh-card-deep px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="ALL">Salary: All</option>
                <option value="9plus">₹9+ LPA</option>
                <option value="6to8">₹6–8 LPA</option>
                <option value="disclosed">Disclosed Only</option>
              </select>

              <select
                aria-label="Filter by Source"
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="rounded-md border border-slate-700/80 sjh-card-deep px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="ALL">Source: All</option>
                {filterFacetOptions.sources.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by Company"
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
                className="rounded-md border border-slate-700/80 sjh-card-deep px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="ALL">Company: All</option>
                {filterFacetOptions.companies.map((comp) => (
                  <option key={comp} value={comp}>
                    {comp}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by Posting Date"
                value={postingDateFilter}
                onChange={(e) =>
                  setPostingDateFilter(
                    e.target.value as 'ALL' | '1d' | '7d' | '30d'
                  )
                }
                className="rounded-md border border-slate-700/80 sjh-card-deep px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="ALL">Posted: Any time</option>
                <option value="1d">Last 24 hours</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
              </select>

              <select
                aria-label="Filter by Verification or Application Status"
                value={
                  verificationFilter !== 'ALL'
                    ? `VER:${verificationFilter}`
                    : appStatusFilter !== 'ALL'
                    ? `APP:${appStatusFilter}`
                    : 'ALL'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'ALL') {
                    setVerificationFilter('ALL');
                    setAppStatusFilter('ALL');
                  } else if (val.startsWith('VER:')) {
                    setVerificationFilter(
                      val.slice(4) as VerificationStatus
                    );
                    setAppStatusFilter('ALL');
                  } else if (val.startsWith('APP:')) {
                    setAppStatusFilter(
                      val.slice(4) as 'untracked' | ApplicationStatus
                    );
                    setVerificationFilter('ALL');
                  }
                }}
                className="rounded-md border border-slate-700/80 sjh-card-deep px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="ALL">Status: All</option>
                <optgroup label="Verification Status">
                  {VERIFICATION_STATUS_OPTIONS.map((v) => (
                    <option key={v} value={`VER:${v}`}>
                      {v}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Application Status">
                  <option value="APP:untracked">Not Tracked</option>
                  {APPLICATION_STATUS_OPTIONS.map((s) => (
                    <option key={s} value={`APP:${s}`}>
                      App: {s}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </section>

          {/* Master-Detail Split */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left Ranked List */}
            <div className="space-y-2.5 lg:col-span-5">
              {mainList.length === 0 ? (
                <div className="rounded-xl border sjh-card p-6 text-center text-xs text-slate-400 space-y-2">
                  <p>
                    No opportunities matched the current filter criteria. Try
                    lowering Match % to 50%+ or resetting filters.
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              ) : (
                mainList.map((item) => {
                  const state = savedStates[item.job.fingerprint];
                  const effStatus = getEffectiveAppStatus(state);
                  const isSelected = activeItem?.job.id === item.job.id;
                  const target = resolveApplicationTarget(item.job);
                  const alreadyApplied =
                    Boolean(state?.applied) ||
                    effStatus === 'Applied' ||
                    effStatus === 'Recruiter Contacted' ||
                    effStatus === 'Interview' ||
                    effStatus === 'Offer Received';

                  return (
                    <div
                      key={item.job.id}
                      onClick={() => setSelectedJobId(item.job.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedJobId(item.job.id);
                        }
                      }}
                      className={`w-full cursor-pointer rounded-xl border p-4 text-left transition-colors ${
                        isSelected
                          ? 'border-[var(--sjh-border-strong)] bg-[var(--sjh-surface-selected)]'
                          : 'sjh-card hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                            <span className="font-mono text-slate-500 tabular-nums">
                              #{item.rank}
                            </span>
                            <span>·</span>
                            <span
                              className={
                                item.job.collectionOrigin === 'mock_demo'
                                  ? 'font-medium text-violet-400'
                                  : 'font-medium text-slate-300'
                              }
                            >
                              {item.job.collectionOrigin === 'mock_demo'
                                ? 'Mock Demo'
                                : 'Live'}
                            </span>
                            <span>·</span>
                            <span
                              className={getVerificationTextStyle(
                                item.job.verificationStatus
                              )}
                            >
                              {item.job.verificationStatus}
                            </span>
                            {item.isRepost && (
                              <>
                                <span>·</span>
                                <span className="text-amber-400">Repost</span>
                              </>
                            )}
                            {effStatus && (
                              <>
                                <span>·</span>
                                <span
                                  className={`font-semibold ${getAppStatusTextClass(
                                    effStatus
                                  )}`}
                                >
                                  {effStatus}
                                </span>
                              </>
                            )}
                          </div>
                          <h3 className="mt-1 truncate text-sm font-semibold text-slate-100">
                            {item.job.title}
                          </h3>
                          <p className="mt-0.5 truncate text-xs text-slate-300">
                            {item.job.company} · {item.job.location} ·{' '}
                            {item.job.workMode}
                          </p>
                        </div>

                        <div className="shrink-0 text-right">
                          {item.evaluation ? (
                            <>
                              <p
                                className={`font-mono text-lg font-bold tabular-nums ${getCategoryTextStyle(
                                  item.evaluation.matchCategory
                                )}`}
                              >
                                {item.evaluation.overallMatch}%
                              </p>
                              <p
                                className={`text-[10px] font-semibold uppercase tracking-wider ${getPriorityTextStyle(
                                  item.evaluation.priority
                                )}`}
                              >
                                {item.evaluation.priority}
                              </p>
                            </>
                          ) : (
                            <span className="text-[11px] font-medium text-slate-400">
                              Unscored
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-2 text-[11px] text-slate-400">
                        <span className="tabular-nums">
                          {item.job.experienceRequirement} ·{' '}
                          {item.job.salaryDisclosed
                            ? item.job.salaryText
                            : 'Salary Undisclosed'}
                        </span>
                        <span className="text-slate-500">
                          {item.job.sourceName}
                          {item.job.crossPlatformSources &&
                            item.job.crossPlatformSources.length > 1 &&
                            ` (+${item.job.crossPlatformSources.length - 1} source)`}
                        </span>
                      </div>

                      {/* Visible Card-Level APPLY NOW & MARK AS APPLIED */}
                      <div
                        className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-800/50 pt-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {target.disabled ? (
                          <button
                            type="button"
                            disabled
                            title={
                              target.reason || 'Application link unavailable'
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-800 bg-slate-900/60 px-2.5 py-1 text-[11px] font-medium text-slate-500 cursor-not-allowed whitespace-nowrap"
                          >
                            Application link unavailable
                          </button>
                        ) : (
                          <a
                            href={target.url!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded sjh-btn-primary px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap"
                            title={
                              target.isEmployerDirect
                                ? 'Direct employer application page'
                                : `Original ${item.job.sourceName} job posting`
                            }
                          >
                            APPLY NOW
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => handleMarkAsApplied(item.job)}
                          disabled={alreadyApplied}
                          className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                            alreadyApplied
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 cursor-default'
                              : 'border-slate-700 bg-slate-900/50 text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {alreadyApplied
                            ? effStatus || 'Applied'
                            : 'MARK AS APPLIED'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSavedState(item.job.fingerprint, {
                              saved: !state?.saved,
                              status: !state?.saved
                                ? effStatus || 'Saved'
                                : effStatus === 'Saved'
                                ? undefined
                                : effStatus || undefined,
                              jobTitle: item.job.title,
                              company: item.job.company,
                              location: item.job.location,
                              applyUrl: target.url || item.job.applyUrl,
                              sourceName: item.job.sourceName,
                            })
                          }
                          className={`ml-auto inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] whitespace-nowrap ${
                            state?.saved
                              ? 'border-blue-500/50 bg-blue-500/10 text-blue-300'
                              : 'border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Bookmark className="h-3 w-3" />
                          {state?.saved ? 'Saved' : 'Save'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}

              {/* Collapsible <50 Poor Match / Low Relevance section */}
              {lowRelevanceList.length > 0 && (
                <div className="rounded-xl border sjh-card-deep p-3">
                  <button
                    type="button"
                    onClick={() => setShowLowRelevance((prev) => !prev)}
                    className="flex w-full items-center justify-between text-xs font-medium text-slate-400 hover:text-slate-200"
                  >
                    <span>
                      Low Relevance / Poor Match (&lt;50%) —{' '}
                      {lowRelevanceList.length} roles
                    </span>
                    {showLowRelevance ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </button>

                  {showLowRelevance && (
                    <div className="mt-3 space-y-2">
                      {lowRelevanceList.map((item) => (
                        <button
                          key={item.job.id}
                          type="button"
                          onClick={() => setSelectedJobId(item.job.id)}
                          className="flex w-full items-center justify-between rounded-lg border sjh-card px-3 py-2 text-left text-xs hover:border-slate-700"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-300">
                              {item.job.title}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {item.job.company} · {item.job.location}
                            </p>
                          </div>
                          <span className="ml-2 font-mono text-xs text-rose-400 tabular-nums">
                            {item.evaluation?.overallMatch ?? 0}%
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Detail Inspector */}
            <div className="lg:col-span-7">
              {activeItem ? (
                <JobInspector
                  item={activeItem}
                  savedState={
                    savedStates[activeItem.job.fingerprint] || {
                      saved: false,
                      applied: false,
                      notes: '',
                    }
                  }
                  isEvaluating={evaluatingId === activeItem.job.id}
                  evalError={evalError}
                  onEvaluate={() => handleEvaluateJob(activeItem.job)}
                  onMarkApplied={() => handleMarkAsApplied(activeItem.job)}
                  onChangeAppStatus={(status) =>
                    handleChangeAppStatus(activeItem.job, status)
                  }
                  onUpdateSavedState={(patch) =>
                    onUpdateSavedState(activeItem.job.fingerprint, {
                      ...patch,
                      jobTitle: activeItem.job.title,
                      company: activeItem.job.company,
                      location: activeItem.job.location,
                      applyUrl:
                        resolveApplicationTarget(activeItem.job).url ||
                        activeItem.job.applyUrl,
                      sourceName: activeItem.job.sourceName,
                    })
                  }
                />
              ) : null}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function MetricCell({
  label,
  value,
  accent = 'text-slate-100',
}: {
  label: string;
  value: number;
  accent?: string;
}) {
  return (
    <div className="rounded-lg border sjh-card-deep px-3 py-2.5">
      <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500 truncate">
        {label}
      </p>
      <p className={`mt-1 font-mono text-base font-bold tabular-nums ${accent}`}>
        {value}
      </p>
    </div>
  );
}

function JobInspector({
  item,
  savedState,
  isEvaluating,
  evalError,
  onEvaluate,
  onMarkApplied,
  onChangeAppStatus,
  onUpdateSavedState,
}: {
  item: RankedJobOpportunity;
  savedState: SavedJobState;
  isEvaluating: boolean;
  evalError: string;
  onEvaluate: () => void;
  onMarkApplied: () => void;
  onChangeAppStatus: (status: ApplicationStatus) => void;
  onUpdateSavedState: (patch: Partial<SavedJobState>) => void;
}) {
  const { job, evaluation } = item;
  const target = resolveApplicationTarget(job);
  const effectiveStatus = getEffectiveAppStatus(savedState);
  const alreadyApplied =
    savedState.applied ||
    effectiveStatus === 'Applied' ||
    effectiveStatus === 'Recruiter Contacted' ||
    effectiveStatus === 'Interview' ||
    effectiveStatus === 'Offer Received';

  return (
    <section className="rounded-xl border sjh-card p-6 space-y-6">
      {/* Job Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={
                job.collectionOrigin === 'mock_demo'
                  ? 'font-semibold text-violet-400'
                  : 'font-semibold sjh-accent-text'
              }
            >
              {job.collectionOrigin === 'mock_demo'
                ? 'Mock Demonstration'
                : 'Live Source'}
            </span>
            <span className="text-slate-600">·</span>
            <span className={getVerificationTextStyle(job.verificationStatus)}>
              {job.verificationStatus}
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-400">{job.sourceName}</span>
            {job.crossPlatformSources &&
              job.crossPlatformSources.length > 1 && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="text-cyan-300">
                    Cross-platform: {job.crossPlatformSources.join(', ')}
                  </span>
                </>
              )}
          </div>

          <h2 className="text-xl font-bold text-slate-50">{job.title}</h2>
          <p className="text-sm text-slate-300">
            {job.company} ({job.companyType}) · {job.location} · {job.workMode}
          </p>
          <p className="text-xs text-slate-400 tabular-nums">
            Experience: {job.experienceRequirement} · Salary:{' '}
            {job.salaryDisclosed ? job.salaryText : 'Undisclosed'} · Posted:{' '}
            {new Date(job.postedAt).toLocaleDateString()}
            {job.collectedAt &&
              ` · Collected: ${new Date(job.collectedAt).toLocaleString()}`}
          </p>
        </div>

        {/* Apply Now + Mark as Applied + Status Selector */}
        <div className="flex flex-wrap items-center gap-2.5">
          {target.disabled ? (
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900/70 px-4 py-2 text-xs font-semibold text-slate-500 cursor-not-allowed whitespace-nowrap"
            >
              Application link unavailable
            </button>
          ) : (
            <a
              href={target.url!}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md sjh-btn-primary px-4 py-2 text-xs font-semibold whitespace-nowrap"
            >
              {target.isEmployerDirect
                ? 'APPLY NOW (Direct Employer)'
                : 'APPLY NOW'}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}

          {target.isEmployerDirect && isValidHttpUrl(job.applyUrl) && (
            <a
              href={job.applyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 sjh-card-deep px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap"
            >
              View on {job.sourceName}
              <ExternalLink className="h-3 w-3" />
            </a>
          )}

          <button
            type="button"
            onClick={onMarkApplied}
            disabled={alreadyApplied}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap ${
              alreadyApplied
                ? 'border-emerald-500/60 bg-emerald-600/20 text-emerald-300 cursor-default'
                : 'border-slate-700/80 sjh-card-deep text-slate-200 hover:bg-slate-800'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {alreadyApplied ? 'Already Marked Applied' : 'MARK AS APPLIED'}
          </button>

          <select
            aria-label="Application Tracking Status"
            value={effectiveStatus || ''}
            onChange={(e) => {
              if (!e.target.value) return;
              onChangeAppStatus(e.target.value as ApplicationStatus);
            }}
            className="rounded-md border border-slate-700/80 sjh-card-deep px-3 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
          >
            <option value="">Set Stage...</option>
            {APPLICATION_STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              onUpdateSavedState({
                saved: !savedState.saved,
                status: !savedState.saved
                  ? effectiveStatus || 'Saved'
                  : effectiveStatus === 'Saved'
                  ? undefined
                  : effectiveStatus || undefined,
              })
            }
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              savedState.saved
                ? 'border-blue-500 bg-blue-600/20 text-blue-300'
                : 'border-slate-700/80 sjh-card-deep text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            {savedState.saved ? 'Saved' : 'Save'}
          </button>
        </div>

        {savedState.appliedAt && (
          <p className="font-mono text-[11px] text-emerald-400 tabular-nums">
            Tracked as {effectiveStatus || 'Applied'} on{' '}
            {new Date(savedState.appliedAt).toLocaleString()}
          </p>
        )}
      </div>

      {/* Verification Checks Breakdown */}
      {job.verificationChecks && (
        <div className="grid grid-cols-2 gap-2 rounded-lg border sjh-card-deep p-3 text-[11px] sm:grid-cols-7">
          <CheckFlag label="Original URL" ok={job.verificationChecks.urlExists} />
          <CheckFlag
            label="Expected Source"
            ok={job.verificationChecks.matchesExpectedSource}
          />
          <CheckFlag
            label="Accessible"
            ok={job.verificationChecks.accessible}
          />
          <CheckFlag
            label="Employer Known"
            ok={job.verificationChecks.employerIdentified}
          />
          <CheckFlag
            label="Apply Ready"
            ok={job.verificationChecks.applicationAvailable}
          />
          <CheckFlag
            label="Description"
            ok={job.verificationChecks.descriptionAvailable}
          />
          <CheckFlag
            label="Posting Date"
            ok={job.verificationChecks.hasPostingDate}
          />
        </div>
      )}

      {/* AI Evaluation Block */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              AI Match Rubric (40 / 25 / 15 / 10 / 10)
            </h3>
            <p className="text-[11px] text-slate-400">
              Verification detail: {job.verificationDetail}
            </p>
          </div>

          <button
            type="button"
            onClick={onEvaluate}
            disabled={isEvaluating}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 sjh-card-deep px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 sjh-accent-text" />
            {isEvaluating
              ? 'Evaluating...'
              : evaluation
              ? 'Re-run AI Evaluation'
              : 'Evaluate with AI'}
          </button>
        </div>

        {(evalError || item.aiError) && (
          <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            {evalError || item.aiError}
          </div>
        )}

        {evaluation ? (
          <div className="space-y-5">
            {/* Score Headline */}
            <div className="flex flex-col justify-between gap-4 rounded-lg border sjh-card-deep p-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-500">
                  Overall Explainable Match
                </p>
                <div className="mt-1 flex items-baseline gap-2.5">
                  <span
                    className={`font-mono text-3xl font-bold tabular-nums ${getCategoryTextStyle(
                      evaluation.matchCategory
                    )}`}
                  >
                    {evaluation.overallMatch}%
                  </span>
                  <span className="text-sm font-semibold text-slate-200">
                    {evaluation.matchCategory}
                  </span>
                </div>
              </div>
              <div className="sm:text-right">
                <p
                  className={`text-xs font-bold uppercase tracking-wider ${getPriorityTextStyle(
                    evaluation.priority
                  )}`}
                >
                  {evaluation.priority}
                </p>
                <p className="mt-0.5 text-xs text-slate-400">
                  {evaluation.priorityReason}
                </p>
              </div>
            </div>

            {/* 5 Weighted Subscores */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
              <SubscoreCard
                label="Tech Stack"
                sub={evaluation.technicalSkillMatch}
              />
              <SubscoreCard
                label="Experience"
                sub={evaluation.experienceMatch}
              />
              <SubscoreCard
                label="Responsibilities"
                sub={evaluation.responsibilityMatch}
              />
              <SubscoreCard label="Location" sub={evaluation.locationMatch} />
              <SubscoreCard label="Salary" sub={evaluation.salaryMatch} />
            </div>

            {/* Evidence Lists */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border sjh-card-deep p-4 space-y-2">
                <p className="text-xs font-semibold text-emerald-400">
                  Matched Skills &amp; Strengths
                </p>
                <p className="text-xs text-slate-300">
                  {evaluation.matchedSkills.length > 0
                    ? evaluation.matchedSkills.join(' · ')
                    : 'None detected'}
                </p>
                <ul className="mt-2 space-y-1 text-xs text-slate-400">
                  {evaluation.strengths.map((s, i) => (
                    <li key={i}>• {s}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border sjh-card-deep p-4 space-y-2">
                <p className="text-xs font-semibold text-amber-400">
                  Missing Skills &amp; Gaps
                </p>
                <p className="text-xs text-slate-300">
                  <span className="text-slate-500">Mandatory: </span>
                  {evaluation.missingMandatorySkills.length > 0
                    ? evaluation.missingMandatorySkills.join(', ')
                    : 'None'}
                </p>
                <p className="text-xs text-slate-400">
                  <span className="text-slate-500">Preferred: </span>
                  {evaluation.missingPreferredSkills.length > 0
                    ? evaluation.missingPreferredSkills.join(', ')
                    : 'None'}
                </p>
                <ul className="mt-2 space-y-1 text-xs text-slate-400">
                  {evaluation.concerns.map((c, i) => (
                    <li key={i}>• {c}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Explanation, Telemetry Provenance & Probability Disclaimer */}
            <div className="rounded-lg border sjh-card-deep p-4 space-y-2.5">
              <p className="text-xs font-semibold text-slate-200">
                Explanation &amp; Actionable Recommendation
              </p>
              <p className="text-xs leading-relaxed text-slate-300">
                {evaluation.explanation}
              </p>
              <p className="text-xs font-medium sjh-accent-text">
                Recommendation: {evaluation.recommendation}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-800 pt-2 font-mono text-[11px] text-slate-400 tabular-nums">
                <span>Provider: {evaluation.providerUsed || 'gemini'}</span>
                <span>
                  Model: {evaluation.modelUsed || evaluation.evaluatedBy}
                </span>
                <span>Status: {evaluation.analysisStatus || 'succeeded'}</span>
                {evaluation.tokenUsage &&
                  evaluation.tokenUsage.totalTokens > 0 && (
                    <span>
                      Tokens:{' '}
                      {evaluation.tokenUsage.totalTokens.toLocaleString()} (
                      {evaluation.tokenUsage.inputTokens} in /{' '}
                      {evaluation.tokenUsage.outputTokens} out)
                    </span>
                  )}
                {typeof evaluation.processingDurationMs === 'number' && (
                  <span>
                    Duration: {(evaluation.processingDurationMs / 1000).toFixed(2)}s
                  </span>
                )}
                {typeof evaluation.estimatedCostUsd === 'number' && (
                  <span>
                    Est. Cost: ${evaluation.estimatedCostUsd.toFixed(5)}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                {evaluation.noteOnProbability}
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border sjh-card-deep p-4 text-xs text-slate-400">
            This job has not been scored by AI yet (no score invented). Use
            &ldquo;Evaluate with AI&rdquo; above or &ldquo;Retry Unscored&rdquo;
            without re-running Apify.
          </div>
        )}
      </div>

      {/* Job Description & Skills */}
      <div className="space-y-3 border-t border-slate-800/80 pt-5">
        <h3 className="text-sm font-semibold text-slate-100">
          Normalized Job Overview
        </h3>
        {job.requiredSkills.length > 0 && (
          <p className="text-xs text-slate-300">
            <span className="text-slate-500">Detected Skills: </span>
            {job.requiredSkills.join(' · ')}
          </p>
        )}
        <p className="whitespace-pre-line text-xs leading-relaxed text-slate-400">
          {job.rawDescription}
        </p>
      </div>

      {/* Personal Notes */}
      <div className="border-t border-slate-800/80 pt-5">
        <label className="mb-1.5 block text-xs font-medium text-slate-300">
          Personal Application Notes (saved locally)
        </label>
        <textarea
          rows={2}
          value={savedState.notes}
          onChange={(e) => onUpdateSavedState({ notes: e.target.value })}
          placeholder="Add referral details, HR contact notes, or follow-up reminders..."
          className="w-full rounded-md border border-slate-700/80 sjh-card-deep px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
        />
      </div>
    </section>
  );
}

function CheckFlag({ label, ok }: { label: string; ok: boolean | null }) {
  return (
    <div>
      <span className="block text-[10px] text-slate-500 truncate">{label}</span>
      <span
        className={`font-semibold ${
          ok === true
            ? 'text-emerald-400'
            : ok === false
            ? 'text-rose-400'
            : 'text-amber-400'
        }`}
      >
        {ok === true ? 'Pass' : ok === false ? 'Fail' : 'Blocked'}
      </span>
    </div>
  );
}

function SubscoreCard({
  label,
  sub,
}: {
  label: string;
  sub: { score: number; maxScore: number; summary: string };
}) {
  return (
    <div className="rounded-lg border sjh-card-deep p-3">
      <div className="flex items-baseline justify-between">
        <span className="text-[11px] font-medium text-slate-400">{label}</span>
        <span className="font-mono text-xs font-bold text-slate-100 tabular-nums">
          {sub.score}/{sub.maxScore}
        </span>
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-slate-400">
        {sub.summary}
      </p>
    </div>
  );
}
