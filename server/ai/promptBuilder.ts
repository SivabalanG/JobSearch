import { AI_PROVIDER_MODELS } from '../../src/data/jobs.ts';
import type {
  AiProviderId,
  AiTokenUsage,
  DiscoveredJob,
  JobExpectations,
  StaticCandidateProfile,
} from '../../src/types.ts';
import { AiServiceError } from './errors.ts';

export const SINGLE_JOB_EVALUATION_SCHEMA = {
  type: 'object',
  properties: {
    overallMatch: { type: 'integer' },
    extractedRequiredSkills: { type: 'array', items: { type: 'string' } },
    extractedPreferredSkills: { type: 'array', items: { type: 'string' } },
    extractedResponsibilities: { type: 'array', items: { type: 'string' } },
    technicalSkillMatch: {
      type: 'object',
      properties: {
        score: { type: 'integer' },
        summary: { type: 'string' },
      },
      required: ['score', 'summary'],
    },
    experienceMatch: {
      type: 'object',
      properties: {
        score: { type: 'integer' },
        summary: { type: 'string' },
      },
      required: ['score', 'summary'],
    },
    responsibilityMatch: {
      type: 'object',
      properties: {
        score: { type: 'integer' },
        summary: { type: 'string' },
      },
      required: ['score', 'summary'],
    },
    locationMatch: {
      type: 'object',
      properties: {
        score: { type: 'integer' },
        summary: { type: 'string' },
      },
      required: ['score', 'summary'],
    },
    salaryMatch: {
      type: 'object',
      properties: {
        score: { type: 'integer' },
        summary: { type: 'string' },
      },
      required: ['score', 'summary'],
    },
    matchedSkills: { type: 'array', items: { type: 'string' } },
    missingMandatorySkills: { type: 'array', items: { type: 'string' } },
    missingPreferredSkills: { type: 'array', items: { type: 'string' } },
    strengths: { type: 'array', items: { type: 'string' } },
    concerns: { type: 'array', items: { type: 'string' } },
    explanation: { type: 'string' },
    recommendation: { type: 'string' },
  },
  required: [
    'overallMatch',
    'extractedRequiredSkills',
    'extractedPreferredSkills',
    'extractedResponsibilities',
    'technicalSkillMatch',
    'experienceMatch',
    'responsibilityMatch',
    'locationMatch',
    'salaryMatch',
    'matchedSkills',
    'missingMandatorySkills',
    'missingPreferredSkills',
    'strengths',
    'concerns',
    'explanation',
    'recommendation',
  ],
};

export const BATCH_JOB_EVALUATION_SCHEMA = {
  type: 'object',
  properties: {
    evaluations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          ...SINGLE_JOB_EVALUATION_SCHEMA.properties,
        },
        required: ['jobId', ...SINGLE_JOB_EVALUATION_SCHEMA.required],
      },
    },
  },
  required: ['evaluations'],
};

export function toStrictOpenAiSchema(
  schema: Record<string, unknown>
): Record<string, unknown> {
  if (typeof schema !== 'object' || schema === null) return schema;
  const copy: Record<string, unknown> = { ...schema };
  if (copy.type === 'object') {
    copy.additionalProperties = false;
    if (copy.properties && typeof copy.properties === 'object') {
      const nextProps: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(
        copy.properties as Record<string, unknown>
      )) {
        nextProps[k] = toStrictOpenAiSchema(v as Record<string, unknown>);
      }
      copy.properties = nextProps;
    }
  } else if (copy.type === 'array' && copy.items) {
    copy.items = toStrictOpenAiSchema(copy.items as Record<string, unknown>);
  }
  return copy;
}

export function truncateJobDescription(raw: string, maxChars = 1900): string {
  const cleaned = raw.replace(/\r\n/g, '\n').trim();
  if (cleaned.length <= maxChars) return cleaned;

  const lines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const priorityPattern =
    /(skill|require|qualif|responsib|experience|year|salary|ctc|lpa|c#|\.net|asp\.net|react|typescript|sql|ef core|entity framework|must have|good to have|tech stack)/i;

  const introLines: string[] = [];
  const keyLines: string[] = [];
  let introLen = 0;

  for (const line of lines) {
    if (introLen < 450) {
      introLines.push(line);
      introLen += line.length + 1;
    } else if (priorityPattern.test(line)) {
      keyLines.push(line);
    }
  }

  const combined = [...introLines, ...keyLines].join('\n');
  if (combined.length >= 500) {
    return combined.slice(0, maxChars);
  }
  return cleaned.slice(0, maxChars);
}

export function compactProfileSummary(profile: StaticCandidateProfile) {
  return {
    name: profile.name,
    location: profile.currentLocation,
    designation: profile.currentDesignation,
    organization: profile.previousOrganization,
    experience: `${profile.professionalExperienceLabel} (${profile.employmentPeriod})`,
    product: profile.productWorkedOn,
    availability: profile.availability,
    education: `${profile.education} (CGPA ${profile.cgpa})`,
    earlierTraineeSeparate: `${profile.earlierExperience.organization} ${profile.earlierExperience.role} (${profile.earlierExperience.period}) — DO NOT count toward 3.5+ yrs`,
    skills: profile.skills,
    achievements: profile.achievements,
  };
}

export const SINGLE_JOB_SYSTEM_INSTRUCTION =
  'You are an honest, rigorous Indian software recruitment specialist. Analyze job requirements accurately, identify transferable skills and real gaps, never invent candidate skills or undisclosed salaries, and score strictly by the 40/25/15/10/10 rubric.';

export const BATCH_JOB_SYSTEM_INSTRUCTION =
  'You are an honest Indian software recruitment specialist. Return one structured evaluation per jobId in the input list using the exact 40/25/15/10/10 rubric. Never invent candidate skills or undisclosed salaries.';

export function buildSingleJobPrompt(
  profile: StaticCandidateProfile,
  expectations: JobExpectations,
  job: DiscoveredJob
): string {
  const truncatedDesc = truncateJobDescription(job.rawDescription, 2200);
  return `Evaluate this job opening for ${profile.name} using the exact 40/25/15/10/10 rubric.

RUBRIC WEIGHTS (MUST SUM TO 100 MAX):
1. technicalSkillMatch.score (0-40): Backend C#, .NET, ASP.NET Core, Web API, EF Core, LINQ, SQL Server/MySQL/PostgreSQL, Frontend React, TypeScript, JS, plus transferable skills.
2. experienceMatch.score (0-25): ${profile.professionalExperienceLabel} at Syncfusion (${profile.employmentPeriod}). Avasoft trainee stint is separate and NOT counted toward 3.5+ years.
3. responsibilityMatch.score (0-15): Bold BI enterprise dashboards, 30+ customer/production issue resolutions, Grid/Chart/Pivot/Filter components, debugging, hotfix/release engineering.
4. locationMatch.score (0-10): Preferred cities ${expectations.preferredLocations.join(', ')} and modes ${expectations.workModes.join(', ')}.
5. salaryMatch.score (0-10): Current ₹${expectations.currentCtcLpa} LPA, Expected ₹${expectations.expectedCtcLpa} LPA, Preferred ₹${expectations.preferredMinLpa}–${expectations.preferredMaxLpa} LPA. If salary is Undisclosed, score neutrally ~7 and state "Undisclosed" — NEVER invent salary numbers.

CANDIDATE PROFILE:
${JSON.stringify(compactProfileSummary(profile))}

JOB EXPECTATIONS:
${JSON.stringify({
  primaryTitles: expectations.primaryTitles,
  targetExperience: `${expectations.targetMinYears}-${expectations.targetMaxYears} yrs`,
  currentCtcLpa: expectations.currentCtcLpa,
  expectedCtcLpa: expectations.expectedCtcLpa,
  preferredLocations: expectations.preferredLocations,
  workModes: expectations.workModes,
})}

JOB OPENING:
Title: ${job.title}
Company: ${job.company} (${job.companyType})
Source: ${job.sourceName}
Location: ${job.location}
Work Mode: ${job.workMode}
Listed Experience: ${job.experienceRequirement}
Listed Salary: ${job.salaryText}
Posted: ${job.postedAt}
Description:
${truncatedDesc}`;
}

export function buildBatchJobPrompt(
  profile: StaticCandidateProfile,
  expectations: JobExpectations,
  jobs: DiscoveredJob[]
): string {
  const compactJobs = jobs.map((j) => ({
    jobId: j.id,
    title: j.title,
    company: j.company,
    sourceName: j.sourceName,
    location: j.location,
    workMode: j.workMode,
    experienceRequirement: j.experienceRequirement,
    salaryText: j.salaryText,
    postedAt: j.postedAt,
    description: truncateJobDescription(j.rawDescription, 1800),
  }));

  return `Evaluate these ${compactJobs.length} job openings for ${profile.name} using the exact 40/25/15/10/10 rubric.

RUBRIC WEIGHTS (MUST SUM TO 100 MAX PER JOB):
1. technicalSkillMatch.score (0-40): Backend C#, .NET, ASP.NET Core, Web API, EF Core, LINQ, SQL Server/MySQL/PostgreSQL, Frontend React, TypeScript, JS, plus transferable skills.
2. experienceMatch.score (0-25): ${profile.professionalExperienceLabel} at Syncfusion (${profile.employmentPeriod}). Avasoft trainee stint is separate and NOT counted toward 3.5+ years.
3. responsibilityMatch.score (0-15): Bold BI enterprise dashboards, 30+ customer/production issue resolutions, Grid/Chart/Pivot/Filter components, debugging, hotfix/release engineering.
4. locationMatch.score (0-10): Preferred cities ${expectations.preferredLocations.join(', ')} and modes ${expectations.workModes.join(', ')}.
5. salaryMatch.score (0-10): Current ₹${expectations.currentCtcLpa} LPA, Expected ₹${expectations.expectedCtcLpa} LPA, Preferred ₹${expectations.preferredMinLpa}–${expectations.preferredMaxLpa} LPA. If salary is Undisclosed, score neutrally ~7 and state "Undisclosed".

CANDIDATE PROFILE:
${JSON.stringify(compactProfileSummary(profile))}

JOB EXPECTATIONS:
${JSON.stringify({
  primaryTitles: expectations.primaryTitles,
  targetExperience: `${expectations.targetMinYears}-${expectations.targetMaxYears} yrs`,
  currentCtcLpa: expectations.currentCtcLpa,
  expectedCtcLpa: expectations.expectedCtcLpa,
  preferredLocations: expectations.preferredLocations,
  workModes: expectations.workModes,
})}

JOBS TO EVALUATE:
${JSON.stringify(compactJobs)}`;
}

export function parseJsonSafe<T>(
  raw: string | undefined,
  context: string,
  providerLabel: string
): T {
  const cleaned = (raw || '').trim();
  if (!cleaned) {
    throw new AiServiceError(
      `${providerLabel} returned an empty response for ${context}.`,
      502,
      'EMPTY_AI_RESPONSE',
      true
    );
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const match = cleaned.match(/[\[{][\s\S]*[\]}]/);
    if (match) {
      return JSON.parse(match[0]) as T;
    }
    throw new AiServiceError(
      `${providerLabel} returned malformed JSON for ${context}.`,
      502,
      'INVALID_AI_JSON',
      true
    );
  }
}

export function estimateCostUsd(
  providerId: AiProviderId,
  modelId: string,
  usage: AiTokenUsage
): number | null {
  if (!usage || (usage.inputTokens === 0 && usage.outputTokens === 0)) {
    return null;
  }
  const models = AI_PROVIDER_MODELS[providerId] || [];
  const match =
    models.find((m) => m.id === modelId) ||
    models.find((m) => modelId.includes(m.id)) ||
    models[0];
  if (!match) return null;

  const cost =
    (usage.inputTokens / 1_000_000) * match.inputPer1MUsd +
    (usage.outputTokens / 1_000_000) * match.outputPer1MUsd;

  return Number(cost.toFixed(6));
}
