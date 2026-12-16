import type {
  AiProviderConnectionState,
  AiProviderId,
  AiTokenUsage,
  AnalyzeBatchItemResult,
  DiscoveredJob,
  JobExpectations,
  JobMatchEvaluation,
  StaticCandidateProfile,
} from '../../src/types.ts';

export interface AiProviderStatus {
  configured: boolean;
  provider: AiProviderId;
  model: string;
  message: string;
}

export interface AiProviderHealthCheckResult {
  providerId: AiProviderId;
  keyConfigured: boolean;
  connectionState: AiProviderConnectionState;
  testedModel: string;
  message: string;
  checkedAt: string;
}

export interface AnalyzedAndMatchedJob {
  extractedRequiredSkills: string[];
  extractedPreferredSkills: string[];
  extractedResponsibilities: string[];
  evaluation: JobMatchEvaluation;
  providerUsed: AiProviderId;
  modelUsed: string;
  tokenUsage: AiTokenUsage;
  processingDurationMs: number;
  estimatedCostUsd: number | null;
}

export interface BatchAnalysisExecutionResult {
  items: AnalyzeBatchItemResult[];
  providerUsed: AiProviderId;
  modelUsed: string;
  tokenUsage: AiTokenUsage;
  processingDurationMs: number;
  estimatedCostUsd: number | null;
  notice?: string;
}

export interface AiProvider {
  readonly id: AiProviderId;
  readonly name: string;
  readonly defaultModel: string;
  isKeyConfigured(): boolean;
  getStatus(modelOverride?: string): AiProviderStatus;
  testConnection(modelOverride?: string): Promise<AiProviderHealthCheckResult>;
  analyzeAndMatchJob(
    profile: StaticCandidateProfile,
    expectations: JobExpectations,
    job: DiscoveredJob,
    modelOverride?: string
  ): Promise<AnalyzedAndMatchedJob>;
  analyzeAndMatchJobsBatch(
    profile: StaticCandidateProfile,
    expectations: JobExpectations,
    jobs: DiscoveredJob[],
    modelOverride?: string
  ): Promise<BatchAnalysisExecutionResult>;
}
