export type WorkMode = 'Onsite' | 'Hybrid' | 'Remote';

export type NavTab =
  | 'profile'
  | 'expectations'
  | 'sources'
  | 'hunt'
  | 'providers'
  | 'history';

export type AiProviderId = 'gemini' | 'openai' | 'claude';

export type AiProviderConnectionState =
  | 'connected'
  | 'untested'
  | 'requires_config'
  | 'error'
  | 'budget_blocked';

export type CompanyType =
  | 'Product'
  | 'Enterprise SaaS'
  | 'MNC'
  | 'IT Services'
  | 'Startup'
  | 'Other';

export type ThemeId =
  | 'anime-cyberpunk'
  | 'hollywood-cinematic'
  | 'anime-scifi'
  | 'minimal-dark';

export interface ThemePreferences {
  theme: ThemeId;
  reducedMotion: boolean;
}

export type JobSourceId = 'apify' | 'mock_demo';

export type ApifyPlatformId = 'linkedin' | 'naukri' | 'indeed';

export type VerificationStatus =
  | 'Collected'
  | 'Verified Active'
  | 'Unverified'
  | 'Expired/Unavailable'
  | 'Duplicate'
  | 'Reposted'
  | 'Mock Demonstration';

export type ApplicationStatus =
  | 'Interested'
  | 'Saved'
  | 'Applied'
  | 'Recruiter Contacted'
  | 'Interview'
  | 'Rejected'
  | 'Offer Received';

export type CollectionOrigin = 'live' | 'mock_demo';

export type MatchCategory =
  | 'Excellent'
  | 'Strong'
  | 'Good'
  | 'Potential'
  | 'Explore Further'
  | 'Poor Match';

export type ApplicationPriority =
  | 'HIGH PRIORITY'
  | 'MEDIUM PRIORITY'
  | 'LOW PRIORITY'
  | 'LOW RELEVANCE';

export interface CandidateSkillGroup {
  backend: string[];
  frontend: string[];
  database: string[];
  tools: string[];
  otherStrengths: string[];
}

export interface StaticCandidateProfile {
  name: string;
  currentLocation: string;
  currentDesignation: string;
  previousOrganization: string;
  professionalExperienceYears: number;
  professionalExperienceLabel: string;
  employmentPeriod: string;
  productWorkedOn: string;
  availability: string;
  education: string;
  cgpa: string;
  earlierExperience: {
    organization: string;
    role: string;
    period: string;
    note: string;
  };
  skills: CandidateSkillGroup;
  achievements: string[];
}

export interface JobExpectations {
  primaryTitles: string[];
  relatedTitles: string[];
  candidateExperienceYears: number;
  targetMinYears: number;
  targetMaxYears: number;
  currentCtcLpa: number;
  expectedCtcLpa: number;
  preferredMinLpa: number;
  preferredMaxLpa: number;
  currency: 'INR';
  preferredLocations: string[];
  workModes: WorkMode[];
  employmentType: 'Full-time';
  availability: string;
  includeUndisclosedSalary: boolean;
  notes: string;
}

export interface ApifyPlatformActorConfig {
  enabled: boolean;
  actorId: string;
  label: string;
  pricingEstimate: string;
  verifiedSchemaNote: string;
}

export interface ApifyConfig {
  enabled: boolean;
  platforms: Record<ApifyPlatformId, ApifyPlatformActorConfig>;
  jobTitles: string[];
  locations: string[];
  experienceYears: number;
  postedWithinDays: 1 | 7 | 14 | 30;
  maxResultsPerSource: number;
}

export interface SourceToggleConfig {
  apify: ApifyConfig;
  includeMockDemo: boolean;
}

export type SourceConnectionState =
  | 'connected'
  | 'requires_config'
  | 'error'
  | 'demo_only';

export interface SourceAdapterStatus {
  id: JobSourceId;
  name: string;
  category: string;
  state: SourceConnectionState;
  configured: boolean;
  requiresCredentials: boolean;
  credentialEnvVars: string[];
  message: string;
  lastTestedAt?: string;
}

export interface ApifyRunUsage {
  platform: ApifyPlatformId;
  platformName: string;
  actorId: string;
  runId?: string;
  status: 'SUCCEEDED' | 'FAILED' | 'SKIPPED' | 'REQUIRES_CONFIG';
  collectedCount: number;
  relevantCount: number;
  failedCount: number;
  usageTotalUsd: number | null;
  computeUnits: number | null;
  durationSec: number | null;
  message: string;
}

export interface SourceRunReport {
  sourceId: JobSourceId;
  sourceName: string;
  status: 'success' | 'requires_config' | 'skipped' | 'failed';
  collectedCount: number;
  message: string;
  apifyUsage?: ApifyRunUsage[];
}

export interface JobVerificationChecks {
  urlExists: boolean;
  matchesExpectedSource: boolean;
  accessible: boolean | null;
  employerIdentified: boolean;
  applicationAvailable: boolean | null;
  descriptionAvailable: boolean;
  hasPostingDate: boolean;
}

export interface DiscoveredJob {
  id: string;
  fingerprint: string;
  title: string;
  company: string;
  companyType: CompanyType;
  location: string;
  workMode: WorkMode;
  experienceRequirement: string;
  minYearsRequired: number | null;
  maxYearsRequired: number | null;
  salaryText: string;
  salaryMinLpa: number | null;
  salaryMaxLpa: number | null;
  salaryDisclosed: boolean;
  postedAt: string;
  collectedAt?: string;
  sourceId: JobSourceId;
  sourceName: string;
  sourcePlatform?: 'LinkedIn' | 'Naukri' | 'Indeed' | 'Mock Demo';
  applyUrl: string;
  employerApplyUrl?: string;
  crossPlatformSources?: string[];
  duplicateOfId?: string;
  rawDescription: string;
  requiredSkills: string[];
  preferredSkills: string[];
  responsibilities: string[];
  collectionOrigin: CollectionOrigin;
  verificationStatus: VerificationStatus;
  verificationDetail: string;
  verificationChecks?: JobVerificationChecks;
}

export interface MatchSubscore {
  score: number;
  maxScore: number;
  summary: string;
}

export interface JobMatchEvaluation {
  jobId: string;
  overallMatch: number;
  matchCategory: MatchCategory;
  priority: ApplicationPriority;
  priorityReason: string;
  technicalSkillMatch: MatchSubscore;
  experienceMatch: MatchSubscore;
  responsibilityMatch: MatchSubscore;
  locationMatch: MatchSubscore;
  salaryMatch: MatchSubscore;
  matchedSkills: string[];
  missingMandatorySkills: string[];
  missingPreferredSkills: string[];
  strengths: string[];
  concerns: string[];
  explanation: string;
  recommendation: string;
  noteOnProbability: string;
  evaluatedBy: string;
  evaluatedAt: string;
  providerUsed: AiProviderId;
  modelUsed: string;
  analysisStatus: 'succeeded' | 'failed';
  tokenUsage?: AiTokenUsage;
  processingDurationMs?: number;
  estimatedCostUsd?: number | null;
  errorDetails?: string;
}

export interface RankedJobOpportunity {
  rank: number;
  job: DiscoveredJob;
  evaluation: JobMatchEvaluation | null;
  aiError?: string;
  isPreviouslySeen: boolean;
  isRepost: boolean;
}

export interface AiTokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface HuntRunSummary {
  totalDiscovered: number;
  duplicatesRemoved: number;
  verifiedActive: number;
  excellentMatches: number;
  strongMatches: number;
  goodMatches: number;
  potentialMatches: number;
  exploreFurtherMatches: number;
  poorMatches: number;
  unverifiedJobs: number;
  expiredOrUnavailable: number;
  crossPlatformDuplicates?: number;
  repostedCount?: number;
  mockDemoCount: number;
  aiAnalysisAvailable: boolean;
  aiSucceededCount?: number;
  aiFailedCount?: number;
  aiTokenUsage?: AiTokenUsage;
  aiProviderUsed?: AiProviderId;
  aiModelUsed?: string;
  aiEstimatedCostUsd?: number | null;
  aiProcessingDurationMs?: number;
  aiNotice?: string;
  apifyUsage?: ApifyRunUsage[];
  totalApifyCostUsd?: number | null;
  totalApifyComputeUnits?: number | null;
}

export interface HuntRunResponse {
  runId: string;
  executedAt: string;
  sourceReports: SourceRunReport[];
  summary: HuntRunSummary;
  opportunities: RankedJobOpportunity[];
}

export interface AnalyzeBatchItemResult {
  jobId: string;
  ok: boolean;
  extractedRequiredSkills?: string[];
  extractedPreferredSkills?: string[];
  extractedResponsibilities?: string[];
  evaluation?: JobMatchEvaluation;
  providerUsed?: AiProviderId;
  modelUsed?: string;
  tokenUsage?: AiTokenUsage;
  processingDurationMs?: number;
  estimatedCostUsd?: number | null;
  error?: string;
}

export interface AnalyzeBatchResponse {
  results: AnalyzeBatchItemResult[];
  succeededCount: number;
  failedCount: number;
  providerUsed: AiProviderId;
  modelUsed: string;
  tokenUsage: AiTokenUsage;
  processingDurationMs: number;
  estimatedCostUsd: number | null;
  notice?: string;
}

export interface SavedJobState {
  saved: boolean;
  applied: boolean;
  status?: ApplicationStatus;
  appliedAt?: string;
  notes: string;
  jobTitle?: string;
  company?: string;
  location?: string;
  applyUrl?: string;
  sourceName?: string;
}

export interface SearchHistoryReport {
  id: string;
  executedAt: string;
  sourceReports: SourceRunReport[];
  summary: HuntRunSummary;
  failedSourcesCount?: number;
  jobFingerprints: string[];
  snapshotOpportunities?: RankedJobOpportunity[];
  topOpportunities: Array<{
    fingerprint: string;
    title: string;
    company: string;
    location: string;
    sourceName: string;
    applyUrl: string;
    overallMatch: number | null;
    matchCategory: MatchCategory | null;
    verificationStatus: VerificationStatus;
    collectionOrigin: CollectionOrigin;
  }>;
}

export interface AiServiceStatus {
  configured: boolean;
  provider: AiProviderId;
  model: string;
  message: string;
}

export interface AiProviderModelOption {
  id: string;
  label: string;
  inputPer1MUsd: number;
  outputPer1MUsd: number;
  tierNote: string;
}

export interface AiProviderPolicyConfig {
  model: string;
  spendingAuthorized: boolean;
  monthlyBudgetUsd: number;
}

export interface AiProviderRoutingConfig {
  primaryProvider: AiProviderId;
  fallbackProvider1: AiProviderId | 'none';
  fallbackProvider2: AiProviderId | 'none';
  allowFallbackOnFailure: boolean;
  providers: Record<AiProviderId, AiProviderPolicyConfig>;
}

export interface AiProviderMonthlyUsage {
  month: string;
  requests: number;
  succeededJobs: number;
  failedJobs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  lastUsedAt?: string;
  lastError?: string;
}

export interface AiProviderHealthStatus {
  id: AiProviderId;
  name: string;
  secretEnvVar: string;
  keyConfigured: boolean;
  connectionState: AiProviderConnectionState;
  selectedModel: string;
  availableModels: AiProviderModelOption[];
  spendingAuthorized: boolean;
  monthlyBudgetUsd: number;
  monthlyUsage: AiProviderMonthlyUsage;
  statusMessage: string;
  subscriptionNote: string;
  lastCheckedAt?: string;
}

export interface AiProvidersOverviewResponse {
  envPrimaryProvider: AiProviderId;
  routing: AiProviderRoutingConfig;
  providers: AiProviderHealthStatus[];
}
