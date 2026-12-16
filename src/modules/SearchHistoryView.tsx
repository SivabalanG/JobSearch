import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  ExternalLink,
  FolderOpen,
  History,
  RotateCw,
  Trash2,
} from 'lucide-react';
import type {
  ApplicationStatus,
  SavedJobState,
  SearchHistoryReport,
} from '../types';
import {
  getCategoryTextStyle,
  getVerificationTextStyle,
} from '../utils/matchEngine';

interface SearchHistoryViewProps {
  reports: SearchHistoryReport[];
  savedStates: Record<string, SavedJobState>;
  isHunting: boolean;
  onReopenReport: (report: SearchHistoryReport) => void;
  onRetryReportAi: (report: SearchHistoryReport) => void;
  onUpdateSavedState: (
    fingerprint: string,
    patch: Partial<SavedJobState>
  ) => void;
  onClearHistory: () => void;
}

const TRACKED_STATUSES: ApplicationStatus[] = [
  'Interested',
  'Saved',
  'Applied',
  'Recruiter Contacted',
  'Interview',
  'Rejected',
  'Offer Received',
];

function resolveTrackedStatus(st: SavedJobState): ApplicationStatus {
  if (st.status) return st.status;
  if (st.applied) return 'Applied';
  return 'Saved';
}

export function SearchHistoryView({
  reports,
  savedStates,
  isHunting,
  onReopenReport,
  onRetryReportAi,
  onUpdateSavedState,
  onClearHistory,
}: SearchHistoryViewProps) {
  const [selectedReportId, setSelectedReportId] = useState<string>(
    reports[0]?.id || ''
  );
  const [trackedFilter, setTrackedFilter] = useState<
    'ALL' | ApplicationStatus
  >('ALL');

  const selectedReport = useMemo(() => {
    return (
      reports.find((r) => r.id === selectedReportId) || reports[0] || null
    );
  }, [reports, selectedReportId]);

  const previousReport = useMemo(() => {
    if (!selectedReport) return null;
    const idx = reports.findIndex((r) => r.id === selectedReport.id);
    return idx >= 0 && idx + 1 < reports.length ? reports[idx + 1] : null;
  }, [reports, selectedReport]);

  const comparison = useMemo(() => {
    if (!selectedReport || !previousReport) return null;
    const prevSet = new Set(previousReport.jobFingerprints);
    let newlyFound = 0;
    let seenBefore = 0;
    for (const fp of selectedReport.jobFingerprints) {
      if (prevSet.has(fp)) seenBefore++;
      else newlyFound++;
    }
    return { newlyFound, seenBefore };
  }, [selectedReport, previousReport]);

  // Build unified map of tracked roles from savedStates + archived reports
  const trackedEntries = useMemo(() => {
    const historyLookup = new Map<
      string,
      SearchHistoryReport['topOpportunities'][number]
    >();
    for (const report of reports) {
      if (report.snapshotOpportunities) {
        for (const opp of report.snapshotOpportunities) {
          if (!historyLookup.has(opp.job.fingerprint)) {
            historyLookup.set(opp.job.fingerprint, {
              fingerprint: opp.job.fingerprint,
              title: opp.job.title,
              company: opp.job.company,
              location: opp.job.location,
              sourceName: opp.job.sourceName,
              applyUrl: opp.job.employerApplyUrl || opp.job.applyUrl,
              overallMatch: opp.evaluation?.overallMatch ?? null,
              matchCategory: opp.evaluation?.matchCategory ?? null,
              verificationStatus: opp.job.verificationStatus,
              collectionOrigin: opp.job.collectionOrigin,
            });
          }
        }
      }
      for (const opp of report.topOpportunities) {
        if (!historyLookup.has(opp.fingerprint)) {
          historyLookup.set(opp.fingerprint, opp);
        }
      }
    }

    const items: Array<{
      fingerprint: string;
      state: SavedJobState;
      status: ApplicationStatus;
      title: string;
      company: string;
      location: string;
      sourceName: string;
      applyUrl?: string;
    }> = [];

    for (const [fp, st] of Object.entries(savedStates)) {
      if (!st.saved && !st.applied && !st.status) continue;
      const meta = historyLookup.get(fp);
      const status = resolveTrackedStatus(st);
      if (trackedFilter !== 'ALL' && status !== trackedFilter) continue;

      items.push({
        fingerprint: fp,
        state: st,
        status,
        title: st.jobTitle || meta?.title || 'Tracked Role',
        company: st.company || meta?.company || 'Employer',
        location: st.location || meta?.location || 'India',
        sourceName: st.sourceName || meta?.sourceName || 'Saved',
        applyUrl: st.applyUrl || meta?.applyUrl,
      });
    }

    return items.sort((a, b) =>
      (b.state.appliedAt || '').localeCompare(a.state.appliedAt || '')
    );
  }, [reports, savedStates, trackedFilter]);

  const selectedUnscoredCount = useMemo(() => {
    if (!selectedReport) return 0;
    if (selectedReport.snapshotOpportunities) {
      return selectedReport.snapshotOpportunities.filter(
        (o) =>
          !o.evaluation && o.job.verificationStatus !== 'Expired/Unavailable'
      ).length;
    }
    return selectedReport.summary.aiFailedCount ?? 0;
  }, [selectedReport]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <section className="flex flex-col justify-between gap-4 rounded-xl border sjh-card p-6 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-slate-50">
            Search History &amp; Application Tracker
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Reopen any previous search snapshot without recollecting from Apify,
            compare runs, spot reposted jobs, retry failed AI scoring, and
            prevent duplicate applications.
          </p>
        </div>

        {reports.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 sjh-card-deep px-3 py-2 text-xs text-slate-400 hover:text-rose-300 shrink-0 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Run History
          </button>
        )}
      </section>

      {/* Application Tracker (7 Stages) */}
      <section className="rounded-xl border sjh-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-2">
            <BookmarkCheck className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Tracked Applications &amp; Saved Opportunities (
              {trackedEntries.length})
            </h3>
          </div>

          <select
            aria-label="Filter tracked applications by stage"
            value={trackedFilter}
            onChange={(e) =>
              setTrackedFilter(e.target.value as 'ALL' | ApplicationStatus)
            }
            className="rounded-md border border-slate-700/80 sjh-card-deep px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
          >
            <option value="ALL">All Stages</option>
            {TRACKED_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {trackedEntries.length === 0 ? (
          <p className="text-xs text-slate-400">
            No tracked or applied jobs match this filter. Use MARK AS APPLIED,
            Save, or the stage selector inside AI Job Hunt to track roles.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {trackedEntries.map((item) => (
              <div
                key={item.fingerprint}
                className="flex flex-col justify-between gap-3 rounded-lg border sjh-card-deep p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={`font-semibold ${
                          item.status === 'Applied' ||
                          item.status === 'Recruiter Contacted'
                            ? 'text-emerald-400'
                            : item.status === 'Interview' ||
                              item.status === 'Offer Received'
                            ? 'text-cyan-300'
                            : item.status === 'Rejected'
                            ? 'text-rose-400'
                            : 'text-blue-400'
                        }`}
                      >
                        {item.status}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="text-slate-400">{item.sourceName}</span>
                      {item.state.appliedAt && (
                        <>
                          <span className="text-slate-600">·</span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {new Date(item.state.appliedAt).toLocaleDateString()}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="truncate text-sm font-medium text-slate-100">
                      {item.title}
                    </p>
                    <p className="truncate text-xs text-slate-400">
                      {item.company} · {item.location}
                    </p>
                    {item.state.notes && (
                      <p className="text-[11px] text-slate-400">
                        Note: {item.state.notes}
                      </p>
                    )}
                  </div>

                  {item.applyUrl && (
                    <a
                      href={item.applyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 rounded-md border border-slate-700/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                      title="Open Application URL"
                    >
                      Open
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-slate-800/70 pt-2.5">
                  <span className="text-[11px] text-slate-500">
                    Stage Update:
                  </span>
                  <select
                    aria-label={`Stage for ${item.title}`}
                    value={item.status}
                    onChange={(e) => {
                      const next = e.target.value as ApplicationStatus;
                      const isAppliedStage =
                        next === 'Applied' ||
                        next === 'Recruiter Contacted' ||
                        next === 'Interview' ||
                        next === 'Offer Received';
                      onUpdateSavedState(item.fingerprint, {
                        status: next,
                        applied: isAppliedStage,
                        saved: next !== 'Rejected',
                        appliedAt:
                          isAppliedStage && !item.state.appliedAt
                            ? new Date().toISOString()
                            : item.state.appliedAt,
                      });
                    }}
                    className="rounded border border-slate-700/80 bg-slate-900/70 px-2 py-1 text-[11px] text-slate-200 focus:border-blue-500 focus:outline-none"
                  >
                    {TRACKED_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Run History Comparison & Snapshot Reopen */}
      {reports.length === 0 ? (
        <section className="rounded-xl border sjh-card p-10 text-center space-y-2">
          <History className="mx-auto h-7 w-7 text-slate-500" />
          <p className="text-sm font-medium text-slate-200">
            No saved search reports yet
          </p>
          <p className="text-xs text-slate-400">
            Every time you run START AI JOB HUNT, a structured snapshot report
            is archived here.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Reports List */}
          <div className="space-y-2.5 lg:col-span-4">
            {reports.map((report) => {
              const active = selectedReport?.id === report.id;
              const failedSources =
                report.failedSourcesCount ??
                report.sourceReports.filter((r) => r.status === 'failed')
                  .length;
              return (
                <button
                  key={report.id}
                  type="button"
                  onClick={() => setSelectedReportId(report.id)}
                  className={`w-full rounded-xl border p-4 text-left transition-colors ${
                    active
                      ? 'border-[var(--sjh-border-strong)] bg-[var(--sjh-surface-selected)]'
                      : 'sjh-card hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-xs text-slate-200 tabular-nums">
                      {new Date(report.executedAt).toLocaleString()}
                    </p>
                    {report.snapshotOpportunities && (
                      <span className="text-[10px] font-medium sjh-accent-text">
                        Snapshot Ready
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-400 tabular-nums">
                    {report.summary.totalDiscovered} discovered ·{' '}
                    {report.summary.verifiedActive} verified ·{' '}
                    {report.summary.duplicatesRemoved} dupes removed
                  </p>
                  {failedSources > 0 && (
                    <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-amber-400">
                      <AlertTriangle className="h-3 w-3" />
                      {failedSources} source failure(s)
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {/* Selected Report Details */}
          {selectedReport && (
            <section className="rounded-xl border sjh-card p-6 space-y-5 lg:col-span-8">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Run Report —{' '}
                    {new Date(selectedReport.executedAt).toLocaleString()}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {selectedReport.sourceReports
                      .map(
                        (r) =>
                          `${r.sourceName} (${
                            r.status === 'success'
                              ? `${r.collectedCount} found`
                              : r.status
                          })`
                      )
                      .join(' · ')}
                  </p>
                  {comparison && (
                    <p className="mt-1 text-xs tabular-nums">
                      <span className="font-semibold text-emerald-400">
                        +{comparison.newlyFound} new vs previous run
                      </span>
                      <span className="mx-1.5 text-slate-600">·</span>
                      <span className="text-amber-400">
                        {comparison.seenBefore} previously seen / reposts
                      </span>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedReport.snapshotOpportunities &&
                    selectedReport.snapshotOpportunities.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onReopenReport(selectedReport)}
                        className="inline-flex items-center gap-1.5 rounded-md sjh-btn-primary px-3 py-2 text-xs font-semibold whitespace-nowrap"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        Reopen Search Results
                      </button>
                    )}

                  {selectedReport.snapshotOpportunities &&
                    selectedUnscoredCount > 0 && (
                      <button
                        type="button"
                        disabled={isHunting}
                        onClick={() => onRetryReportAi(selectedReport)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-blue-500/50 bg-blue-600/15 px-3 py-2 text-xs font-semibold text-blue-300 hover:bg-blue-600/25 disabled:opacity-60 whitespace-nowrap"
                      >
                        <RotateCw
                          className={`h-3.5 w-3.5 ${
                            isHunting ? 'animate-spin' : ''
                          }`}
                        />
                        Retry Failed AI ({selectedUnscoredCount})
                      </button>
                    )}
                </div>
              </div>

              {/* Source & Apify Failure Diagnostics if any */}
              {selectedReport.summary.apifyUsage &&
                selectedReport.summary.apifyUsage.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-[11px]">
                    {selectedReport.summary.apifyUsage.map((u) => (
                      <div
                        key={u.platform}
                        className="rounded-lg border sjh-card-deep px-3 py-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-200">
                            {u.platformName}
                          </span>
                          <span
                            className={`font-mono text-[10px] ${
                              u.status === 'SUCCEEDED'
                                ? 'text-emerald-400'
                                : u.status === 'FAILED'
                                ? 'text-rose-400'
                                : 'text-amber-400'
                            }`}
                          >
                            {u.status}
                          </span>
                        </div>
                        <p className="mt-0.5 text-slate-400 truncate">
                          {u.message}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

              <div className="space-y-2.5">
                {selectedReport.topOpportunities.map((opp) => {
                  const st = savedStates[opp.fingerprint];
                  return (
                    <div
                      key={opp.fingerprint}
                      className="flex items-center justify-between gap-4 rounded-lg border sjh-card-deep px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-medium text-slate-100">
                            {opp.title}
                          </p>
                          {(st?.applied || st?.status) && (
                            <span className="shrink-0 text-[11px] font-semibold text-emerald-400">
                              · {resolveTrackedStatus(st)}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-slate-400">
                          {opp.company} · {opp.location} · {opp.sourceName} ·{' '}
                          <span
                            className={getVerificationTextStyle(
                              opp.verificationStatus
                            )}
                          >
                            {opp.verificationStatus}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {opp.overallMatch !== null && opp.matchCategory ? (
                          <span
                            className={`font-mono text-sm font-bold tabular-nums ${getCategoryTextStyle(
                              opp.matchCategory
                            )}`}
                          >
                            {opp.overallMatch}%
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">
                            Unscored
                          </span>
                        )}
                        <a
                          href={opp.applyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-slate-400 hover:text-slate-200"
                          title="Open Job Link"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
