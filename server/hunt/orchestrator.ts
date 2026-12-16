import type {
  AiProviderId,
  AiProviderRoutingConfig,
  AiTokenUsage,
  ApifyRunUsage,
  DiscoveredJob,
  HuntRunResponse,
  HuntRunSummary,
  JobExpectations,
  JobMatchEvaluation,
  RankedJobOpportunity,
  SourceRunReport,
  SourceToggleConfig,
  StaticCandidateProfile,
} from '../../src/types.ts';
import { getAiProviderStatus } from '../ai/providerFactory.ts';
import { routeBatchJobEvaluation } from '../ai/providerRouter.ts';
import { getAllAdapters } from '../sources/registry.ts';
import { deduplicateJobs } from '../sources/normalizer.ts';
import { verifyDiscoveredJobListing } from '../sources/urlSafety.ts';

async function verifyCollectedJobs(
  jobs: DiscoveredJob[]
): Promise<DiscoveredJob[]> {
  const verified = [...jobs];
  const concurrency = 6;

  for (let i = 0; i < verified.length; i += concurrency) {
    const slice = verified.slice(i, i + concurrency);
    const results = await Promise.all(
      slice.map((job) => verifyDiscoveredJobListing(job))
    );
    for (let j = 0; j < results.length; j++) {
      const idx = i + j;
      verified[idx] = {
        ...verified[idx],
        verificationStatus: results[j].status,
        verificationDetail: results[j].detail,
        verificationChecks: results[j].checks,
      };
    }
  }
  return verified;
}

export async function collectAndVerifyJobs(params: {
  expectations: JobExpectations;
  sourceConfig: SourceToggleConfig;
  previouslySeenFingerprints: string[];
}): Promise<HuntRunResponse> {
  const { expectations, sourceConfig, previouslySeenFingerprints } = params;
  const seenSet = new Set(previouslySeenFingerprints);
  const adapters = getAllAdapters();

  // 1. Collect from Apify (LinkedIn, Naukri, Indeed) and optional Mock Demo
  const outcomes = await Promise.all(
    adapters.map((adapter) => adapter.collect(expectations, sourceConfig))
  );

  const sourceReports: SourceRunReport[] = outcomes.map((o) => ({
    sourceId: o.sourceId,
    sourceName: o.sourceName,
    status: o.status,
    collectedCount: o.jobs.length,
    message: o.message,
    apifyUsage: o.apifyUsage,
  }));

  const apifyUsage: ApifyRunUsage[] = outcomes.flatMap(
    (o) => o.apifyUsage ?? []
  );

  const usdValues = apifyUsage
    .map((u) => u.usageTotalUsd)
    .filter((v): v is number => typeof v === 'number');
  const cuValues = apifyUsage
    .map((u) => u.computeUnits)
    .filter((v): v is number => typeof v === 'number');

  const totalApifyCostUsd =
    usdValues.length > 0
      ? Number(usdValues.reduce((a, b) => a + b, 0).toFixed(5))
      : null;
  const totalApifyComputeUnits =
    cuValues.length > 0
      ? Number(cuValues.reduce((a, b) => a + b, 0).toFixed(4))
      : null;

  const rawCollected = outcomes.flatMap((o) => o.jobs);

  // 2. Deduplicate across LinkedIn, Naukri, Indeed
  const { unique, duplicatesRemoved, crossPlatformDuplicates } =
    deduplicateJobs(rawCollected);

  // 3. Prioritize India cities & .NET keywords, cap at 50
  const prioritizedPool = [...unique]
    .sort((a, b) => {
      const scoreHeuristic = (j: DiscoveredJob) => {
        let s = 0;
        const text = `${j.title} ${j.rawDescription}`.toLowerCase();
        if (/\.net|c#|asp\.net/.test(text)) s += 30;
        if (/react|typescript/.test(text)) s += 10;
        if (
          expectations.preferredLocations.some((l) =>
            j.location.toLowerCase().includes(l.toLowerCase())
          )
        ) {
          s += 15;
        }
        if (j.collectionOrigin === 'live') s += 5;
        return s;
      };
      return scoreHeuristic(b) - scoreHeuristic(a);
    })
    .slice(0, 50);

  // 4. Thoroughly verify URLs, source domains, employer identity, descriptions, dates, and expiry
  const verifiedJobs = await verifyCollectedJobs(prioritizedPool);

  const opportunities: RankedJobOpportunity[] = verifiedJobs.map((job, idx) => {
    const isPreviouslySeen = seenSet.has(job.fingerprint);
    const isRepost =
      isPreviouslySeen &&
      Date.now() - Date.parse(job.postedAt) < 7 * 24 * 60 * 60 * 1000;
    const effectiveStatus =
      isRepost &&
      job.verificationStatus !== 'Expired/Unavailable' &&
      job.collectionOrigin !== 'mock_demo'
        ? 'Reposted'
        : job.verificationStatus;
    return {
      rank: idx + 1,
      job: {
        ...job,
        verificationStatus: effectiveStatus,
      },
      evaluation: null,
      isPreviouslySeen,
      isRepost,
    };
  });

  const aiStatus = getAiProviderStatus();

  const summary: HuntRunSummary = {
    totalDiscovered: opportunities.length,
    duplicatesRemoved,
    crossPlatformDuplicates,
    repostedCount: opportunities.filter((r) => r.isRepost).length,
    verifiedActive: opportunities.filter(
      (r) => r.job.verificationStatus === 'Verified Active'
    ).length,
    excellentMatches: 0,
    strongMatches: 0,
    goodMatches: 0,
    potentialMatches: 0,
    exploreFurtherMatches: 0,
    poorMatches: 0,
    unverifiedJobs: opportunities.filter(
      (r) => r.job.verificationStatus === 'Unverified'
    ).length,
    expiredOrUnavailable: opportunities.filter(
      (r) => r.job.verificationStatus === 'Expired/Unavailable'
    ).length,
    mockDemoCount: opportunities.filter(
      (r) => r.job.collectionOrigin === 'mock_demo'
    ).length,
    aiAnalysisAvailable: false,
    aiSucceededCount: 0,
    aiFailedCount: 0,
    aiNotice: !aiStatus.configured
      ? `${aiStatus.provider.toUpperCase()} API key is not configured in Settings → Secrets. Collected listings are shown un-scored until a configured AI provider is ready.`
      : undefined,
    apifyUsage: apifyUsage.length > 0 ? apifyUsage : undefined,
    totalApifyCostUsd,
    totalApifyComputeUnits,
  };

  return {
    runId: `hunt-${Date.now()}`,
    executedAt: new Date().toISOString(),
    sourceReports,
    summary,
    opportunities,
  };
}

export async function runAiJobHunt(params: {
  profile: StaticCandidateProfile;
  expectations: JobExpectations;
  sourceConfig: SourceToggleConfig;
  aiConfig?: Partial<AiProviderRoutingConfig>;
  previouslySeenFingerprints: string[];
}): Promise<HuntRunResponse> {
  const { profile, expectations, aiConfig } = params;
  const collected = await collectAndVerifyJobs(params);
  const verifiedJobs = collected.opportunities.map((o) => o.job);

  const aiStatus = getAiProviderStatus(aiConfig);
  const evaluations = new Map<string, JobMatchEvaluation>();
  const aiErrors = new Map<string, string>();
  const tokenUsage: AiTokenUsage = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };
  let aiNotice = collected.summary.aiNotice;
  let aiProviderUsed: AiProviderId | undefined;
  let aiModelUsed: string | undefined;
  let aiEstimatedCostUsd = 0;
  let hasCostEstimate = false;
  let aiProcessingDurationMs = 0;

  if (verifiedJobs.length > 0) {
    const eligibleJobs = verifiedJobs.filter(
      (j) => j.verificationStatus !== 'Expired/Unavailable'
    );

    const BATCH_SIZE = 3;
    for (let i = 0; i < eligibleJobs.length; i += BATCH_SIZE) {
      const batch = eligibleJobs.slice(i, i + BATCH_SIZE);
      try {
        const res = await routeBatchJobEvaluation({
          profile,
          expectations,
          jobs: batch,
          routingOverride: aiConfig,
        });
        aiProviderUsed = res.providerUsed;
        aiModelUsed = res.modelUsed;
        aiProcessingDurationMs += res.processingDurationMs;
        if (typeof res.estimatedCostUsd === 'number') {
          aiEstimatedCostUsd += res.estimatedCostUsd;
          hasCostEstimate = true;
        }
        tokenUsage.inputTokens += res.tokenUsage.inputTokens;
        tokenUsage.outputTokens += res.tokenUsage.outputTokens;
        tokenUsage.totalTokens += res.tokenUsage.totalTokens;
        if (res.notice && !aiNotice) aiNotice = res.notice;

        for (const item of res.items) {
          const idx = verifiedJobs.findIndex((v) => v.id === item.jobId);
          if (item.ok && item.evaluation) {
            if (idx >= 0) {
              verifiedJobs[idx] = {
                ...verifiedJobs[idx],
                requiredSkills: item.extractedRequiredSkills || [],
                preferredSkills: item.extractedPreferredSkills || [],
                responsibilities: item.extractedResponsibilities || [],
              };
            }
            evaluations.set(item.jobId, item.evaluation);
          } else {
            aiErrors.set(
              item.jobId,
              item.error || 'AI analysis failed for this job.'
            );
          }
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Batch AI evaluation failed.';
        if (!aiNotice) aiNotice = msg;
        for (const job of batch) {
          aiErrors.set(job.id, msg);
        }
      }
    }
  }

  const rankedList: RankedJobOpportunity[] = collected.opportunities
    .map((opp) => {
      const updatedJob =
        verifiedJobs.find((v) => v.id === opp.job.id) || opp.job;
      return {
        ...opp,
        job: updatedJob,
        evaluation: evaluations.get(opp.job.id) || null,
        aiError: aiErrors.get(opp.job.id),
      };
    })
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
    .map((item, idx) => ({
      ...item,
      rank: idx + 1,
    }));

  const summary: HuntRunSummary = {
    ...collected.summary,
    excellentMatches: rankedList.filter(
      (r) => r.evaluation?.matchCategory === 'Excellent'
    ).length,
    strongMatches: rankedList.filter(
      (r) => r.evaluation?.matchCategory === 'Strong'
    ).length,
    goodMatches: rankedList.filter(
      (r) => r.evaluation?.matchCategory === 'Good'
    ).length,
    potentialMatches: rankedList.filter(
      (r) => r.evaluation?.matchCategory === 'Potential'
    ).length,
    exploreFurtherMatches: rankedList.filter(
      (r) => r.evaluation?.matchCategory === 'Explore Further'
    ).length,
    poorMatches: rankedList.filter(
      (r) => r.evaluation?.matchCategory === 'Poor Match'
    ).length,
    aiAnalysisAvailable: evaluations.size > 0 || aiStatus.configured,
    aiSucceededCount: evaluations.size,
    aiFailedCount: aiErrors.size,
    aiTokenUsage: tokenUsage,
    aiProviderUsed,
    aiModelUsed,
    aiEstimatedCostUsd: hasCostEstimate
      ? Number(aiEstimatedCostUsd.toFixed(6))
      : null,
    aiProcessingDurationMs,
    aiNotice,
  };

  return {
    ...collected,
    summary,
    opportunities: rankedList,
  };
}
