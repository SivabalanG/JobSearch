import type {
  AiProviderId,
  AiTokenUsage,
  ApplicationPriority,
  DiscoveredJob,
  JobExpectations,
  JobMatchEvaluation,
  MatchCategory,
  StaticCandidateProfile,
} from '../../src/types.ts';

export interface EvaluationProvenance {
  providerUsed: AiProviderId;
  modelUsed: string;
  tokenUsage?: AiTokenUsage;
  processingDurationMs?: number;
  estimatedCostUsd?: number | null;
}

export interface RawGeminiRecruitmentResponse {
  overallMatch: number;
  extractedRequiredSkills: string[];
  extractedPreferredSkills: string[];
  extractedResponsibilities: string[];
  technicalSkillMatch: { score: number; summary: string };
  experienceMatch: { score: number; summary: string };
  responsibilityMatch: { score: number; summary: string };
  locationMatch: { score: number; summary: string };
  salaryMatch: { score: number; summary: string };
  matchedSkills: string[];
  missingMandatorySkills: string[];
  missingPreferredSkills: string[];
  strengths: string[];
  concerns: string[];
  explanation: string;
  recommendation: string;
}

export function getMatchCategory(score: number): MatchCategory {
  if (score >= 90) return 'Excellent';
  if (score >= 80) return 'Strong';
  if (score >= 70) return 'Good';
  if (score >= 60) return 'Potential';
  if (score >= 50) return 'Explore Further';
  return 'Poor Match';
}

export function getApplicationPriority(
  score: number,
  job: DiscoveredJob,
  missingMandatoryCount: number
): { priority: ApplicationPriority; reason: string } {
  if (score >= 85) {
    return {
      priority: 'HIGH PRIORITY',
      reason: `Strong ${score}% rubric alignment (${job.location}, ${job.workMode})${
        missingMandatoryCount === 0
          ? ' with zero missing mandatory skills.'
          : '.'
      }`,
    };
  }
  if (score >= 70) {
    return {
      priority: 'MEDIUM PRIORITY',
      reason: `Solid ${score}% fit with transferable .NET/web stack alignment; review ${
        missingMandatoryCount > 0
          ? `${missingMandatoryCount} mandatory skill gap(s)`
          : 'role scope'
      } before applying.`,
    };
  }
  if (score >= 50) {
    return {
      priority: 'LOW PRIORITY',
      reason: `Moderate ${score}% alignment; consider only after top-priority applications.`,
    };
  }
  return {
    priority: 'LOW RELEVANCE',
    reason: `Below 50% threshold (${score}%); likely outside core .NET / 2–5 yr target fit.`,
  };
}

function cleanStringList(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

function clampScore(value: unknown, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.round(Math.min(max, Math.max(0, n)));
}

export function validateAndNormalizeEvaluation(
  raw: RawGeminiRecruitmentResponse,
  profile: StaticCandidateProfile,
  expectations: JobExpectations,
  job: DiscoveredJob,
  providerLabel: string,
  provenance?: EvaluationProvenance
): {
  extractedRequiredSkills: string[];
  extractedPreferredSkills: string[];
  extractedResponsibilities: string[];
  evaluation: JobMatchEvaluation;
} {
  const extractedRequiredSkills = cleanStringList(raw.extractedRequiredSkills);
  const extractedPreferredSkills = cleanStringList(raw.extractedPreferredSkills);
  const extractedResponsibilities = cleanStringList(
    raw.extractedResponsibilities
  );
  const matchedSkills = cleanStringList(raw.matchedSkills);
  const missingMandatorySkills = cleanStringList(raw.missingMandatorySkills);
  const missingPreferredSkills = cleanStringList(raw.missingPreferredSkills);
  const strengths = cleanStringList(raw.strengths);
  const concerns = cleanStringList(raw.concerns);

  // 1. Technical Skills (0..40) — cross-check against matched vs missing mandatory counts
  const totalMandatoryEvaluated =
    matchedSkills.length + missingMandatorySkills.length;
  const skillCoverageRatio =
    totalMandatoryEvaluated > 0
      ? matchedSkills.length / totalMandatoryEvaluated
      : 0.5;
  const evidenceSkillBaseline = Math.round(skillCoverageRatio * 40);
  const aiSkillScore = clampScore(
    raw.technicalSkillMatch?.score,
    40,
    evidenceSkillBaseline
  );
  // Prevent Gemini from inflating skills score more than +6 above matched/missing ratio
  const technicalScore = Math.min(
    40,
    Math.max(0, Math.min(aiSkillScore, evidenceSkillBaseline + 6))
  );

  // 2. Experience & Seniority (0..25) — verified against 3.5+ yrs professional (excluding Avasoft trainee)
  let expDefault = 20;
  if (job.minYearsRequired !== null) {
    if (
      profile.professionalExperienceYears >= job.minYearsRequired &&
      (job.maxYearsRequired === null ||
        profile.professionalExperienceYears <= job.maxYearsRequired + 0.5)
    ) {
      expDefault = 23;
    } else if (profile.professionalExperienceYears >= job.minYearsRequired - 1) {
      expDefault = 17;
    } else {
      expDefault = 10;
    }
  }
  const experienceScore = clampScore(
    raw.experienceMatch?.score,
    25,
    expDefault
  );

  // 3. Job Responsibility Alignment (0..15)
  const responsibilityScore = clampScore(
    raw.responsibilityMatch?.score,
    15,
    11
  );

  // 4. Location & Work Mode (0..10) — grounded in Chennai/Bangalore/Hyderabad/Kerala/Remote
  const locLower = job.location.toLowerCase();
  const preferredLocHit = expectations.preferredLocations.some((l) =>
    locLower.includes(l.trim().toLowerCase())
  );
  const modeHit = expectations.workModes.includes(job.workMode);
  const locFallback =
    preferredLocHit && modeHit
      ? 10
      : preferredLocHit || job.workMode === 'Remote'
      ? 8
      : /india/i.test(locLower)
      ? 6
      : 3;
  const locationScore = clampScore(
    raw.locationMatch?.score,
    10,
    locFallback
  );

  // 5. Salary Compatibility (0..10) — never penalize undisclosed harshly, never invent undisclosed numbers
  let salFallback = 7; // Neutral when undisclosed
  if (job.salaryDisclosed && job.salaryMaxLpa !== null) {
    if (job.salaryMaxLpa >= expectations.preferredMinLpa) {
      salFallback = 10;
    } else if (job.salaryMaxLpa >= expectations.currentCtcLpa) {
      salFallback = 7;
    } else {
      salFallback = 4;
    }
  }
  const salaryScore = clampScore(raw.salaryMatch?.score, 10, salFallback);

  // Verified sum of the 5 weighted rubric factors (0..100)
  const rubricSum =
    technicalScore +
    experienceScore +
    responsibilityScore +
    locationScore +
    salaryScore;

  const overallMatch = Math.round(Math.min(100, Math.max(0, rubricSum)));
  const matchCategory = getMatchCategory(overallMatch);
  const { priority, reason } = getApplicationPriority(
    overallMatch,
    job,
    missingMandatorySkills.length
  );

  return {
    extractedRequiredSkills,
    extractedPreferredSkills,
    extractedResponsibilities,
    evaluation: {
      jobId: job.id,
      overallMatch,
      matchCategory,
      priority,
      priorityReason: reason,
      technicalSkillMatch: {
        score: technicalScore,
        maxScore: 40,
        summary:
          raw.technicalSkillMatch?.summary?.trim() ||
          `${matchedSkills.length} matched skills, ${missingMandatorySkills.length} missing mandatory skills.`,
      },
      experienceMatch: {
        score: experienceScore,
        maxScore: 25,
        summary:
          raw.experienceMatch?.summary?.trim() ||
          `Candidate holds ${profile.professionalExperienceLabel} professional experience vs ${job.experienceRequirement}.`,
      },
      responsibilityMatch: {
        score: responsibilityScore,
        maxScore: 15,
        summary:
          raw.responsibilityMatch?.summary?.trim() ||
          'Evaluated against Syncfusion Bold BI enterprise full-stack delivery.',
      },
      locationMatch: {
        score: locationScore,
        maxScore: 10,
        summary:
          raw.locationMatch?.summary?.trim() ||
          `${job.location} (${job.workMode}) compared against Chennai/Bangalore/Hyderabad/Kerala preferences.`,
      },
      salaryMatch: {
        score: salaryScore,
        maxScore: 10,
        summary:
          raw.salaryMatch?.summary?.trim() ||
          (job.salaryDisclosed
            ? `Listed ${job.salaryText} vs ₹${expectations.expectedCtcLpa} LPA expected.`
            : 'Salary undisclosed by employer; marked neutral.'),
      },
      matchedSkills,
      missingMandatorySkills,
      missingPreferredSkills,
      strengths:
        strengths.length > 0
          ? strengths
          : ['Enterprise .NET and React production delivery evidence.'],
      concerns:
        concerns.length > 0
          ? concerns
          : missingMandatorySkills.length > 0
          ? [`Missing mandatory skills: ${missingMandatorySkills.join(', ')}.`]
          : ['No major mandatory technical gaps identified.'],
      explanation:
        raw.explanation?.trim() ||
        `Evaluated ${overallMatch}/100 across technical skills (${technicalScore}/40), experience (${experienceScore}/25), responsibilities (${responsibilityScore}/15), location (${locationScore}/10), and salary (${salaryScore}/10).`,
      recommendation:
        raw.recommendation?.trim() ||
        (overallMatch >= 80
          ? 'Apply directly via the original job link and highlight Syncfusion Bold BI production debugging and ASP.NET Core + React achievements.'
          : overallMatch >= 70
          ? 'Good candidate fit; review listed concerns and tailor your application note.'
          : 'Lower fit against target .NET stack or seniority; prioritize higher-scoring matches first.'),
      noteOnProbability:
        'Resume match score measures profile-to-role alignment based on evidence; it is not an offer probability.',
      evaluatedBy: providerLabel,
      evaluatedAt: new Date().toISOString(),
      providerUsed: provenance?.providerUsed ?? 'gemini',
      modelUsed: provenance?.modelUsed ?? providerLabel,
      analysisStatus: 'succeeded',
      tokenUsage: provenance?.tokenUsage,
      processingDurationMs: provenance?.processingDurationMs,
      estimatedCostUsd: provenance?.estimatedCostUsd,
    },
  };
}
