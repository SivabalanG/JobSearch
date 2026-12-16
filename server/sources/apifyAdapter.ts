import type {
  ApifyPlatformId,
  ApifyRunUsage,
  DiscoveredJob,
  JobExpectations,
  SourceAdapterStatus,
  SourceToggleConfig,
} from '../../src/types.ts';
import type { JobSourceAdapter, SourceCollectionOutcome } from './types.ts';
import {
  buildJobFingerprint,
  extractExperienceBounds,
  extractSalaryLpa,
  inferWorkMode,
  isRelevantIndiaSoftwareRole,
  stripHtml,
} from './normalizer.ts';
import { DEFAULT_SOURCE_CONFIG } from '../../src/data/jobs.ts';

function getApifyToken(): string {
  return (process.env.APIFY_API_TOKEN || '').trim();
}

function isValidActorId(actorId: string): boolean {
  return /^[a-zA-Z0-9._~-]{3,120}$/.test(actorId.trim());
}

function buildActorInput(
  platform: ApifyPlatformId,
  expectations: JobExpectations,
  config: SourceToggleConfig
): Record<string, unknown> {
  const titles = config.apify.jobTitles.length
    ? config.apify.jobTitles
    : expectations.primaryTitles.slice(0, 4);
  const locations = config.apify.locations.length
    ? config.apify.locations
    : expectations.preferredLocations;
  const maxItems = Math.min(50, Math.max(5, config.apify.maxResultsPerSource || 20));
  const expYears = Math.max(
    0,
    Math.round(
      config.apify.experienceYears ?? expectations.candidateExperienceYears ?? 3.5
    )
  );
  const days = config.apify.postedWithinDays ?? 30;
  const linkedinPublished =
    days <= 1 ? 'r86400' : days <= 7 ? 'r604800' : 'r2592000';

  if (platform === 'linkedin') {
    // Verified schema for bebity~linkedin-jobs-scraper
    return {
      titles,
      locations: locations.map((l) => (l.toLowerCase() === 'india' ? 'India' : `${l}, India`)),
      rows: maxItems,
      publishedAt: linkedinPublished,
      workTypes: expectations.workModes,
      contractTypes: ['Full-time'],
    };
  }

  if (platform === 'naukri') {
    // Verified schema for muhammetakkurtt~naukri-job-scraper
    return {
      jobBoard: 'naukri',
      keyword: titles.slice(0, 3).join(', '),
      location: locations[0] || 'Chennai',
      cities: locations,
      experience: String(Math.min(30, expYears)),
      fetchDetails: true,
      maxJobs: maxItems,
      sortBy: 'date',
      freshness: String(days),
    };
  }

  // Verified schema for misceres~indeed-scraper
  return {
    position: titles[0] || '.NET Developer',
    location: locations[0] || 'Chennai',
    country: 'IN',
    maxItemsPerSearch: maxItems,
    fromAge: String(days),
    parseCompanyDetails: true,
    saveOnlyUniqueItems: true,
  };
}

function normalizeApifyItem(
  platform: ApifyPlatformId,
  actorId: string,
  item: Record<string, unknown>,
  index: number
): DiscoveredJob | null {
  const title = String(
    item.title || item.jobTitle || item.positionName || ''
  ).trim();
  const company = String(
    item.companyName || item.company || item.company_name || 'Company'
  ).trim();
  const location = String(
    item.location ||
      (Array.isArray(item.locations) ? item.locations.join(', ') : '') ||
      item.city ||
      'India'
  ).trim();
  const applyUrl = String(
    item.jobUrl ||
      item.url ||
      item.jdURL ||
      item.externalApplyLink ||
      item.applyUrl ||
      item.link ||
      ''
  ).trim();

  const rawExternalApply = String(
    item.externalApplyLink || item.companyApplyUrl || ''
  ).trim();
  const isReliableEmployerUrl =
    /^https?:\/\//i.test(rawExternalApply) &&
    !/linkedin\.com|naukri\.com|indeed\.com|indeed\.co\.in/i.test(
      rawExternalApply
    );

  const rawDesc = stripHtml(
    String(
      item.descriptionText ||
        item.description ||
        item.jobDescription ||
        item.descriptionHtml ||
        item.details ||
        ''
    )
  );

  if (!title || !applyUrl) return null;
  if (!isRelevantIndiaSoftwareRole(title, location, `${rawDesc} ${title}`)) {
    return null;
  }

  const expSource = `${String(item.experience || item.experienceRequired || '')} ${title} ${rawDesc}`;
  const exp = extractExperienceBounds(expSource);
  const salarySource = `${String(item.salary || item.salaryInfo || '')} ${rawDesc}`;
  const salary = extractSalaryLpa(salarySource);

  const platformName =
    platform === 'linkedin'
      ? 'LinkedIn'
      : platform === 'naukri'
      ? 'Naukri'
      : 'Indeed';

  const postedRaw = String(
    item.postedAt ||
      item.publishedAt ||
      item.postedDate ||
      item.createdDate ||
      new Date().toISOString().slice(0, 10)
  );

  return {
    id: `apify-${platform}-${index}-${Date.now()}`,
    fingerprint: buildJobFingerprint(company, title, location),
    title,
    company,
    companyType: 'Other',
    location,
    workMode: inferWorkMode(location, `${String(item.workType || item.workMode || '')} ${rawDesc}`),
    experienceRequirement:
      String(item.experience || item.experienceRequired || '').trim() || exp.label,
    minYearsRequired: exp.minYears,
    maxYearsRequired: exp.maxYears,
    salaryText: salary.salaryText,
    salaryMinLpa: salary.salaryMinLpa,
    salaryMaxLpa: salary.salaryMaxLpa,
    salaryDisclosed: salary.salaryDisclosed,
    postedAt: postedRaw.slice(0, 10),
    collectedAt: new Date().toISOString(),
    sourceId: 'apify',
    sourceName: `${platformName} via Apify (${actorId})`,
    sourcePlatform: platformName,
    applyUrl,
    employerApplyUrl: isReliableEmployerUrl ? rawExternalApply : undefined,
    rawDescription:
      rawDesc.slice(0, 5000) ||
      `${title} at ${company} (${location}). Collected via ${platformName} Apify Actor.`,
    requiredSkills: [],
    preferredSkills: [],
    responsibilities: [],
    collectionOrigin: 'live',
    verificationStatus: 'Collected',
    verificationDetail: 'Collected via Apify; awaiting live listing verification.',
  };
}

interface ApifyRunApiResponse {
  data?: {
    id?: string;
    status?: string;
    defaultDatasetId?: string;
    usageTotalUsd?: number;
    stats?: {
      computeUnits?: number;
      durationMillis?: number;
    };
  };
}

export class ApifyAdapter implements JobSourceAdapter {
  readonly id = 'apify' as const;
  readonly name = 'Apify Multi-Source Collector (LinkedIn · Naukri · Indeed)';

  getStatus(config?: SourceToggleConfig): SourceAdapterStatus {
    const token = getApifyToken();
    const apifyCfg = config?.apify ?? DEFAULT_SOURCE_CONFIG.apify;
    const enabledCount = Object.values(apifyCfg.platforms).filter(
      (p) => p.enabled
    ).length;

    if (!token) {
      return {
        id: this.id,
        name: this.name,
        category: 'Unified Apify Job Collection',
        state: 'requires_config',
        configured: false,
        requiresCredentials: true,
        credentialEnvVars: ['APIFY_API_TOKEN'],
        message:
          'APIFY_API_TOKEN is not set. Add APIFY_API_TOKEN in AI Studio Settings → Secrets to collect jobs from LinkedIn, Naukri, and Indeed via Apify.',
      };
    }

    return {
      id: this.id,
      name: this.name,
      category: 'Unified Apify Job Collection',
      state: 'connected',
      configured: true,
      requiresCredentials: true,
      credentialEnvVars: ['APIFY_API_TOKEN'],
      message: `APIFY_API_TOKEN configured on server (${enabledCount}/3 Apify platform Actors enabled).`,
    };
  }

  async testConnection(
    config?: SourceToggleConfig
  ): Promise<SourceAdapterStatus> {
    const token = getApifyToken();
    const apifyCfg = config?.apify ?? DEFAULT_SOURCE_CONFIG.apify;

    if (!token) {
      return {
        ...this.getStatus(config),
        lastTestedAt: new Date().toISOString(),
      };
    }

    try {
      const meRes = await fetch('https://api.apify.com/v2/users/me', {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5500),
      });

      if (!meRes.ok) {
        return {
          ...this.getStatus(config),
          state: 'error',
          message: `Apify rejected token with HTTP ${meRes.status}. Verify APIFY_API_TOKEN in AI Studio Settings → Secrets.`,
          lastTestedAt: new Date().toISOString(),
        };
      }

      const enabledEntries = (
        Object.entries(apifyCfg.platforms) as Array<
          [ApifyPlatformId, (typeof apifyCfg.platforms)['linkedin']]
        >
      ).filter(([, p]) => p.enabled);

      const checks = await Promise.all(
        enabledEntries.map(async ([, p]) => {
          if (!isValidActorId(p.actorId)) {
            return `${p.label}: invalid Actor ID`;
          }
          const r = await fetch(
            `https://api.apify.com/v2/acts/${encodeURIComponent(p.actorId.trim())}`,
            {
              headers: { Authorization: `Bearer ${token}` },
              signal: AbortSignal.timeout(5000),
            }
          );
          return r.ok ? `${p.label}: OK` : `${p.label}: HTTP ${r.status}`;
        })
      );

      return {
        ...this.getStatus(config),
        state: 'connected',
        message: `Apify token verified. Actor checks: ${
          checks.length ? checks.join(' · ') : 'No platforms enabled'
        }.`,
        lastTestedAt: new Date().toISOString(),
      };
    } catch (err) {
      return {
        ...this.getStatus(config),
        state: 'error',
        message:
          err instanceof Error
            ? `Apify check failed: ${err.message}`
            : 'Unable to reach Apify API.',
        lastTestedAt: new Date().toISOString(),
      };
    }
  }

  private async collectPlatform(
    platform: ApifyPlatformId,
    expectations: JobExpectations,
    config: SourceToggleConfig,
    token: string
  ): Promise<{ jobs: DiscoveredJob[]; usage: ApifyRunUsage }> {
    const platformCfg = config.apify.platforms[platform];
    const platformName = platformCfg.label;
    const actorId = platformCfg.actorId.trim();

    if (!platformCfg.enabled) {
      return {
        jobs: [],
        usage: {
          platform,
          platformName,
          actorId,
          status: 'SKIPPED',
          collectedCount: 0,
          relevantCount: 0,
          failedCount: 0,
          usageTotalUsd: null,
          computeUnits: null,
          durationSec: null,
          message: `${platformName} disabled in Job Sources.`,
        },
      };
    }

    if (!isValidActorId(actorId)) {
      return {
        jobs: [],
        usage: {
          platform,
          platformName,
          actorId,
          status: 'FAILED',
          collectedCount: 0,
          relevantCount: 0,
          failedCount: 1,
          usageTotalUsd: null,
          computeUnits: null,
          durationSec: null,
          message: `Invalid Apify Actor ID "${actorId}".`,
        },
      };
    }

    try {
      const limit = Math.min(
        50,
        Math.max(5, config.apify.maxResultsPerSource || 15)
      );
      const inputPayload = buildActorInput(platform, expectations, config);

      const runRes = await fetch(
        `https://api.apify.com/v2/acts/${encodeURIComponent(actorId)}/runs?waitForFinish=55`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(inputPayload),
          signal: AbortSignal.timeout(62000),
        }
      );

      if (!runRes.ok) {
        const errBody = await runRes.text().catch(() => '');
        let parsedDetail = errBody.slice(0, 140);
        try {
          const parsed = JSON.parse(errBody) as {
            error?: { message?: string };
          };
          if (parsed?.error?.message) parsedDetail = parsed.error.message;
        } catch {
          // Keep plain text slice
        }
        return {
          jobs: [],
          usage: {
            platform,
            platformName,
            actorId,
            status: 'FAILED',
            collectedCount: 0,
            relevantCount: 0,
            failedCount: 1,
            usageTotalUsd: null,
            computeUnits: null,
            durationSec: null,
            message: `Apify Actor "${actorId}" failed with HTTP ${runRes.status}${
              parsedDetail ? `: ${parsedDetail}` : '.'
            }`,
          },
        };
      }

      const runJson = (await runRes.json()) as ApifyRunApiResponse;
      const runData = runJson.data;
      const datasetId = runData?.defaultDatasetId;
      const usageTotalUsd =
        typeof runData?.usageTotalUsd === 'number'
          ? Number(runData.usageTotalUsd.toFixed(5))
          : null;
      const computeUnits =
        typeof runData?.stats?.computeUnits === 'number'
          ? Number(runData.stats.computeUnits.toFixed(4))
          : null;
      const durationSec =
        typeof runData?.stats?.durationMillis === 'number'
          ? Number((runData.stats.durationMillis / 1000).toFixed(1))
          : null;

      if (!datasetId || (runData?.status && runData.status !== 'SUCCEEDED')) {
        return {
          jobs: [],
          usage: {
            platform,
            platformName,
            actorId,
            runId: runData?.id,
            status: 'FAILED',
            collectedCount: 0,
            relevantCount: 0,
            failedCount: 1,
            usageTotalUsd,
            computeUnits,
            durationSec,
            message: `Actor run ${runData?.id || ''} finished with status "${
              runData?.status || 'UNKNOWN'
            }".`,
          },
        };
      }

      const itemsRes = await fetch(
        `https://api.apify.com/v2/datasets/${encodeURIComponent(
          datasetId
        )}/items?limit=${limit}&clean=true`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(15000),
        }
      );

      if (!itemsRes.ok) {
        return {
          jobs: [],
          usage: {
            platform,
            platformName,
            actorId,
            runId: runData.id,
            status: 'FAILED',
            collectedCount: 0,
            relevantCount: 0,
            failedCount: 1,
            usageTotalUsd,
            computeUnits,
            durationSec,
            message: `Failed to download dataset ${datasetId} (HTTP ${itemsRes.status}).`,
          },
        };
      }

      const items = (await itemsRes.json()) as Array<Record<string, unknown>>;
      const jobs: DiscoveredJob[] = [];
      let malformedCount = 0;
      for (let i = 0; i < items.length; i++) {
        const raw = items[i];
        const hasTitleAndUrl = Boolean(
          (raw.title || raw.jobTitle || raw.positionName) &&
            (raw.jobUrl || raw.url || raw.jdURL || raw.applyUrl || raw.link)
        );
        if (!hasTitleAndUrl) malformedCount++;
        const normalized = normalizeApifyItem(platform, actorId, raw, i);
        if (normalized) jobs.push(normalized);
      }

      const usable = items.length > 0;
      return {
        jobs,
        usage: {
          platform,
          platformName,
          actorId,
          runId: runData.id,
          status: usable ? 'SUCCEEDED' : 'FAILED',
          collectedCount: items.length,
          relevantCount: jobs.length,
          failedCount: malformedCount,
          usageTotalUsd,
          computeUnits,
          durationSec,
          message: usable
            ? `Collected ${items.length} raw items (${jobs.length} relevant India matches${
                malformedCount > 0 ? `, ${malformedCount} incomplete` : ''
              }).`
            : 'Actor succeeded but returned 0 usable listings.',
        },
      };
    } catch (err) {
      return {
        jobs: [],
        usage: {
          platform,
          platformName,
          actorId,
          status: 'FAILED',
          collectedCount: 0,
          relevantCount: 0,
          failedCount: 1,
          usageTotalUsd: null,
          computeUnits: null,
          durationSec: null,
          message:
            err instanceof Error
              ? err.message
              : `Failed executing ${platformName} Actor.`,
        },
      };
    }
  }

  async collect(
    expectations: JobExpectations,
    config: SourceToggleConfig
  ): Promise<SourceCollectionOutcome> {
    if (!config.apify.enabled) {
      return {
        sourceId: this.id,
        sourceName: this.name,
        status: 'skipped',
        jobs: [],
        message: 'Apify collection disabled in Job Sources.',
      };
    }

    const token = getApifyToken();
    if (!token) {
      const platforms: ApifyPlatformId[] = ['linkedin', 'naukri', 'indeed'];
      return {
        sourceId: this.id,
        sourceName: this.name,
        status: 'requires_config',
        jobs: [],
        message:
          'APIFY_API_TOKEN is missing in AI Studio Settings → Secrets. Add APIFY_API_TOKEN to run LinkedIn, Naukri, and Indeed Actors.',
        apifyUsage: platforms.map((p) => ({
          platform: p,
          platformName: config.apify.platforms[p].label,
          actorId: config.apify.platforms[p].actorId,
          status: config.apify.platforms[p].enabled ? 'REQUIRES_CONFIG' : 'SKIPPED',
          collectedCount: 0,
          relevantCount: 0,
          failedCount: 0,
          usageTotalUsd: null,
          computeUnits: null,
          durationSec: null,
          message: config.apify.platforms[p].enabled
            ? 'Requires APIFY_API_TOKEN in Settings → Secrets.'
            : 'Disabled in Job Sources.',
        })),
      };
    }

    const platformOrder: ApifyPlatformId[] = ['linkedin', 'naukri', 'indeed'];
    const outcomes = await Promise.all(
      platformOrder.map((p) =>
        this.collectPlatform(p, expectations, config, token)
      )
    );

    const allJobs = outcomes.flatMap((o) => o.jobs);
    const apifyUsage = outcomes.map((o) => o.usage);
    const succeededCount = apifyUsage.filter(
      (u) => u.status === 'SUCCEEDED'
    ).length;
    const failedCount = apifyUsage.filter((u) => u.status === 'FAILED').length;

    const status =
      succeededCount > 0 ? 'success' : failedCount > 0 ? 'failed' : 'skipped';

    return {
      sourceId: this.id,
      sourceName: this.name,
      status,
      jobs: allJobs,
      apifyUsage,
      message: `Apify finished (${succeededCount} succeeded, ${failedCount} failed) · ${allJobs.length} relevant jobs collected.`,
    };
  }
}
