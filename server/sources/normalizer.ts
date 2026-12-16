import type { DiscoveredJob, WorkMode } from '../../src/types.ts';

export function stripHtml(html: string): string {
  return html
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeCityToken(location?: string): string {
  if (!location) return '';
  const l = location.toLowerCase();
  if (l.includes('bengaluru') || l.includes('bangalore')) return 'bangalore';
  if (l.includes('chennai')) return 'chennai';
  if (l.includes('hyderabad')) return 'hyderabad';
  if (l.includes('kochi') || l.includes('cochin')) return 'kochi';
  if (l.includes('trivandrum') || l.includes('thiruvananthapuram')) return 'trivandrum';
  if (l.includes('kerala')) return 'kerala';
  if (l.includes('pune')) return 'pune';
  if (l.includes('mumbai')) return 'mumbai';
  if (l.includes('noida')) return 'noida';
  if (l.includes('gurgaon') || l.includes('gurugram')) return 'gurgaon';
  if (l.includes('remote')) return 'remote';
  return l.split(',')[0].replace(/[^a-z0-9]+/g, ' ').trim();
}

export function buildJobFingerprint(
  company: string,
  title: string,
  location?: string
): string {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const city = normalizeCityToken(location);
  return city
    ? `${norm(company)}::${norm(title)}::${city}`
    : `${norm(company)}::${norm(title)}`;
}

export function inferWorkMode(location: string, description: string): WorkMode {
  const combined = `${location} ${description}`.toLowerCase();
  if (combined.includes('hybrid')) return 'Hybrid';
  if (combined.includes('remote') || combined.includes('work from home')) {
    return 'Remote';
  }
  return 'Onsite';
}

export function extractExperienceBounds(text: string): {
  label: string;
  minYears: number | null;
  maxYears: number | null;
} {
  const rangeMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:-|to|–)\s*(\d+(?:\.\d+)?)\s*\+?\s*(?:years|yrs)/i);
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    return { label: `${min}–${max} years`, minYears: min, maxYears: max };
  }
  const plusMatch = text.match(/(\d+(?:\.\d+)?)\s*\+?\s*(?:years|yrs)\s*(?:of\s+)?(?:experience|exp)?/i);
  if (plusMatch) {
    const min = Number(plusMatch[1]);
    return { label: `${min}+ years`, minYears: min, maxYears: null };
  }
  return { label: '2–5 years (inferred)', minYears: null, maxYears: null };
}

export function extractSalaryLpa(text: string): {
  salaryText: string;
  salaryMinLpa: number | null;
  salaryMaxLpa: number | null;
  salaryDisclosed: boolean;
} {
  const lpaRange = text.match(/(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(?:-|to|–)\s*(\d+(?:\.\d+)?)\s*LPA/i);
  if (lpaRange) {
    const min = Number(lpaRange[1]);
    const max = Number(lpaRange[2]);
    return {
      salaryText: `₹${min}–${max} LPA`,
      salaryMinLpa: min,
      salaryMaxLpa: max,
      salaryDisclosed: true,
    };
  }
  const lpaSingle = text.match(/(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*LPA/i);
  if (lpaSingle) {
    const val = Number(lpaSingle[1]);
    return {
      salaryText: `₹${val} LPA`,
      salaryMinLpa: val,
      salaryMaxLpa: val,
      salaryDisclosed: true,
    };
  }
  return {
    salaryText: 'Undisclosed',
    salaryMinLpa: null,
    salaryMaxLpa: null,
    salaryDisclosed: false,
  };
}

export function isRelevantIndiaSoftwareRole(
  title: string,
  location: string,
  description: string
): boolean {
  const t = title.toLowerCase();
  const l = location.toLowerCase();
  const d = description.toLowerCase();

  const isIndiaOrRemote =
    /india|chennai|bengaluru|bangalore|hyderabad|kochi|trivandrum|kerala|pune|mumbai|ncr|noida|gurgaon|anywhere|worldwide|remote/i.test(
      l
    );
  if (!isIndiaOrRemote) return false;

  const hasDotNetOrFullStackReact =
    /\.net|c#|asp\.net|entity framework|ef core|full[\s-]?stack|software engineer|software developer|backend engineer|web api|react|typescript|sql server/i.test(
      `${t} ${d}`
    );
  if (!hasDotNetOrFullStackReact) return false;

  const isPureNonDotNet =
    (/\b(java developer|spring boot|golang|ruby on rails|php developer|laravel|ios developer|android developer|salesforce|sap abap|mainframe)\b/i.test(
      t
    ) &&
      !/\.net|c#|asp\.net/i.test(`${t} ${d}`));
  if (isPureNonDotNet) return false;

  if (
    /\b(product designer|ux designer|ui designer|graphic designer|consultant|account executive|sales|recruiter|hr |marketing|customer success|technical writer)\b/i.test(
      t
    ) &&
    !/\.net|c#|asp\.net|software developer|software engineer|full[\s-]?stack/i.test(
      t
    )
  ) {
    return false;
  }

  if (/\b(fresher|intern|internship|trainee|graduate)\b/i.test(t)) return false;
  if (
    /\b(principal|distinguished|director|vp|architect|staff|head of)\b/i.test(
      t
    )
  ) {
    return false;
  }

  const exp = extractExperienceBounds(`${t} ${d}`);
  if (exp.minYears !== null && exp.minYears >= 7) return false;

  return true;
}

function descriptionSignature(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 140);
}

export function deduplicateJobs(jobs: DiscoveredJob[]): {
  unique: DiscoveredJob[];
  duplicatesRemoved: number;
  crossPlatformDuplicates: number;
} {
  const byFingerprint = new Map<string, DiscoveredJob[]>();
  const seenUrls = new Set<string>();
  const unique: DiscoveredJob[] = [];
  let duplicatesRemoved = 0;
  let crossPlatformDuplicates = 0;

  for (const job of jobs) {
    const cleanUrl = job.applyUrl.trim().toLowerCase();
    if (cleanUrl && seenUrls.has(cleanUrl)) {
      duplicatesRemoved += 1;
      continue;
    }

    const candidates = byFingerprint.get(job.fingerprint) || [];
    const currentSig = descriptionSignature(job.rawDescription);

    let matchedCanonical: DiscoveredJob | null = null;
    for (const existing of candidates) {
      const sameCrossPlatform =
        existing.sourcePlatform &&
        job.sourcePlatform &&
        existing.sourcePlatform !== job.sourcePlatform;
      const existingSig = descriptionSignature(existing.rawDescription);
      const similarDescription =
        existingSig.length >= 40 &&
        currentSig.length >= 40 &&
        existingSig.slice(0, 75) === currentSig.slice(0, 75);

      // Cross-platform duplicate or identical description duplicate on same platform.
      // Distinct requisitions on the same platform with different URLs & descriptions are preserved.
      if (sameCrossPlatform || similarDescription) {
        matchedCanonical = existing;
        break;
      }
    }

    if (matchedCanonical) {
      duplicatesRemoved += 1;
      if (
        job.sourcePlatform &&
        matchedCanonical.sourcePlatform !== job.sourcePlatform
      ) {
        crossPlatformDuplicates += 1;
        const set = new Set(
          matchedCanonical.crossPlatformSources || [
            matchedCanonical.sourcePlatform || matchedCanonical.sourceName,
          ]
        );
        set.add(job.sourcePlatform);
        matchedCanonical.crossPlatformSources = Array.from(set);
      }
      // Prefer richer description or employerApplyUrl if the duplicate brought one
      if (
        job.rawDescription.length > matchedCanonical.rawDescription.length + 80
      ) {
        matchedCanonical.rawDescription = job.rawDescription;
      }
      if (!matchedCanonical.employerApplyUrl && job.employerApplyUrl) {
        matchedCanonical.employerApplyUrl = job.employerApplyUrl;
      }
      continue;
    }

    if (cleanUrl) seenUrls.add(cleanUrl);
    const initialSources = job.sourcePlatform ? [job.sourcePlatform] : undefined;
    const enriched: DiscoveredJob = {
      ...job,
      crossPlatformSources: initialSources,
    };
    candidates.push(enriched);
    byFingerprint.set(job.fingerprint, candidates);
    unique.push(enriched);
  }

  return { unique, duplicatesRemoved, crossPlatformDuplicates };
}
