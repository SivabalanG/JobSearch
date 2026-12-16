import type {
  DiscoveredJob,
  JobVerificationChecks,
  VerificationStatus,
} from '../../src/types.ts';

const BLOCKED_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '169.254.169.254',
  'metadata.google.internal',
]);

const EXPIRED_PHRASES = [
  'no longer accepting applications',
  'this job is no longer available',
  'this job has expired',
  'job posting has expired',
  'position has been filled',
  'role has been closed',
  'job you are looking for is not available',
];

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.').map(Number);
  if (
    parts.length !== 4 ||
    parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)
  ) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function validatePublicHttpUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (!host || BLOCKED_HOSTS.has(host) || isPrivateIpv4(host)) {
      return null;
    }
    if (host.endsWith('.local') || host.endsWith('.internal')) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function checkExpectedSourceDomain(
  hostname: string,
  sourcePlatform?: DiscoveredJob['sourcePlatform']
): boolean {
  const host = hostname.toLowerCase();
  if (!sourcePlatform || sourcePlatform === 'Mock Demo') return true;
  if (sourcePlatform === 'LinkedIn') {
    return host === 'linkedin.com' || host.endsWith('.linkedin.com');
  }
  if (sourcePlatform === 'Naukri') {
    return host === 'naukri.com' || host.endsWith('.naukri.com');
  }
  if (sourcePlatform === 'Indeed') {
    return (
      host === 'indeed.com' ||
      host.endsWith('.indeed.com') ||
      host === 'indeed.co.in' ||
      host.endsWith('.indeed.co.in') ||
      host.includes('indeed')
    );
  }
  return true;
}

function containsExpiredText(text: string): boolean {
  const lower = text.toLowerCase();
  return EXPIRED_PHRASES.some((phrase) => lower.includes(phrase));
}

export async function verifyJobUrlActive(rawUrl: string): Promise<{
  status: VerificationStatus;
  detail: string;
  applicationAvailable: boolean | null;
}> {
  const safeUrl = validatePublicHttpUrl(rawUrl);
  if (!safeUrl) {
    return {
      status: 'Unverified',
      detail: 'URL missing or failed public HTTP(S) validation.',
      applicationAvailable: false,
    };
  }

  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; SoloJobHunter/1.0; +https://localhost)',
      },
    });

    if (res.status === 404 || res.status === 410) {
      return {
        status: 'Expired/Unavailable',
        detail: `HTTP ${res.status} returned by ${safeUrl.hostname}`,
        applicationAvailable: false,
      };
    }

    if (res.ok) {
      const sampleBody = (await res.text().catch(() => '')).slice(0, 14000);
      if (containsExpiredText(sampleBody)) {
        return {
          status: 'Expired/Unavailable',
          detail: `Listing page on ${safeUrl.hostname} states job is expired or closed.`,
          applicationAvailable: false,
        };
      }
      const hasApplyCta = /apply\s*(now|on company|for this job)|easy apply/i.test(
        sampleBody
      );
      if (!hasApplyCta) {
        // HTTP 200 alone does not prove applications are open (e.g., login wall or JS shell)
        return {
          status: 'Unverified',
          detail: `HTTP ${res.status} on ${safeUrl.hostname}, but active Apply CTA could not be confirmed automatically.`,
          applicationAvailable: null,
        };
      }
      return {
        status: 'Verified Active',
        detail: `HTTP ${res.status} reachable with active apply indicator at ${safeUrl.hostname}`,
        applicationAvailable: true,
      };
    }

    return {
      status: 'Unverified',
      detail: `HTTP ${res.status} from ${safeUrl.hostname} (portal blocked automated check; open link manually)`,
      applicationAvailable: null,
    };
  } catch (err) {
    return {
      status: 'Unverified',
      detail:
        err instanceof Error
          ? `Timeout verifying ${safeUrl.hostname}`
          : 'Unable to verify URL reachability',
      applicationAvailable: null,
    };
  }
}

export async function verifyDiscoveredJobListing(job: DiscoveredJob): Promise<{
  status: VerificationStatus;
  detail: string;
  checks: JobVerificationChecks;
}> {
  const safeUrl = validatePublicHttpUrl(job.applyUrl);
  const urlExists = Boolean(safeUrl);
  const matchesExpectedSource = safeUrl
    ? checkExpectedSourceDomain(safeUrl.hostname, job.sourcePlatform)
    : false;
  const employerIdentified =
    job.company.trim().length >= 2 &&
    !/^(company|unknown|confidential|n\/a)$/i.test(job.company.trim());
  const descriptionAvailable = job.rawDescription.trim().length >= 60;
  const hasPostingDate = Boolean(
    job.postedAt && !Number.isNaN(Date.parse(job.postedAt))
  );

  if (job.collectionOrigin === 'mock_demo') {
    return {
      status: 'Mock Demonstration',
      detail: 'Sample demonstration job (not a live portal listing).',
      checks: {
        urlExists,
        matchesExpectedSource: true,
        accessible: null,
        employerIdentified,
        applicationAvailable: null,
        descriptionAvailable,
        hasPostingDate,
      },
    };
  }

  if (containsExpiredText(job.rawDescription)) {
    return {
      status: 'Expired/Unavailable',
      detail: 'Job description indicates listing is closed or expired.',
      checks: {
        urlExists,
        matchesExpectedSource,
        accessible: false,
        employerIdentified,
        applicationAvailable: false,
        descriptionAvailable,
        hasPostingDate,
      },
    };
  }

  if (!urlExists) {
    return {
      status: 'Unverified',
      detail: 'Original listing URL is missing or invalid.',
      checks: {
        urlExists: false,
        matchesExpectedSource: false,
        accessible: false,
        employerIdentified,
        applicationAvailable: false,
        descriptionAvailable,
        hasPostingDate,
      },
    };
  }

  const httpCheck = await verifyJobUrlActive(job.applyUrl);
  const accessible =
    httpCheck.status === 'Verified Active'
      ? true
      : httpCheck.status === 'Expired/Unavailable'
      ? false
      : httpCheck.applicationAvailable === null &&
        httpCheck.detail.startsWith('HTTP 200')
      ? true
      : null;

  let finalStatus: VerificationStatus = httpCheck.status;
  const notes: string[] = [httpCheck.detail];

  if (!matchesExpectedSource) {
    notes.push(`domain mismatch for ${job.sourcePlatform || 'source'}`);
    if (finalStatus === 'Verified Active') finalStatus = 'Unverified';
  }
  if (!employerIdentified) {
    notes.push('employer identity unconfirmed');
    if (finalStatus === 'Verified Active') finalStatus = 'Unverified';
  }
  if (!descriptionAvailable) {
    notes.push('full description missing/short');
    if (finalStatus === 'Verified Active') finalStatus = 'Unverified';
  }
  if (hasPostingDate) {
    notes.push(`posted ${job.postedAt}`);
  }

  return {
    status: finalStatus,
    detail: notes.join(' · '),
    checks: {
      urlExists,
      matchesExpectedSource,
      accessible,
      employerIdentified,
      applicationAvailable: httpCheck.applicationAvailable,
      descriptionAvailable,
      hasPostingDate,
    },
  };
}
