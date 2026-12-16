import type {
  AiProviderHealthStatus,
  AiProviderId,
  AiProviderRoutingConfig,
  AiProvidersOverviewResponse,
  AiServiceStatus,
  AnalyzeBatchResponse,
  DiscoveredJob,
  HuntRunResponse,
  JobExpectations,
  JobMatchEvaluation,
  JobSourceId,
  SourceAdapterStatus,
  SourceToggleConfig,
  StaticCandidateProfile,
} from '../types';

export class ApiClientError extends Error {
  readonly code?: string;
  readonly status: number;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function parseErrorResponse(res: Response): Promise<never> {
  let message = `Request failed (${res.status})`;
  let code: string | undefined;
  try {
    const data = (await res.json()) as { error?: string; code?: string };
    if (data.error) message = data.error;
    if (data.code) code = data.code;
  } catch {
    // Non-JSON response body
  }
  throw new ApiClientError(message, res.status, code);
}

export async function fetchAiStatus(): Promise<AiServiceStatus> {
  const res = await fetch('/api/ai/status');
  if (!res.ok) await parseErrorResponse(res);
  return (await res.json()) as AiServiceStatus;
}

export async function fetchAiProvidersOverview(): Promise<AiProvidersOverviewResponse> {
  const res = await fetch('/api/ai/providers/status');
  if (!res.ok) await parseErrorResponse(res);
  return (await res.json()) as AiProvidersOverviewResponse;
}

export async function saveAiProviderRoutingConfig(
  routing: Partial<AiProviderRoutingConfig>
): Promise<AiProvidersOverviewResponse> {
  const res = await fetch('/api/ai/providers/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ routing }),
  });
  if (!res.ok) await parseErrorResponse(res);
  return (await res.json()) as AiProvidersOverviewResponse;
}

export async function testAiProviderConnection(
  providerId: AiProviderId,
  routing?: Partial<AiProviderRoutingConfig>
): Promise<{
  tested: AiProviderHealthStatus;
  overview: AiProvidersOverviewResponse;
}> {
  const res = await fetch('/api/ai/providers/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ providerId, routing }),
  });
  if (!res.ok) await parseErrorResponse(res);
  return (await res.json()) as {
    tested: AiProviderHealthStatus;
    overview: AiProvidersOverviewResponse;
  };
}

export async function fetchSourcesStatus(): Promise<SourceAdapterStatus[]> {
  const res = await fetch('/api/sources/status');
  if (!res.ok) await parseErrorResponse(res);
  const data = (await res.json()) as { sources: SourceAdapterStatus[] };
  return data.sources;
}

export async function testSourceConnection(
  sourceId: JobSourceId,
  sourceConfig?: SourceToggleConfig
): Promise<SourceAdapterStatus> {
  const res = await fetch('/api/sources/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sourceId, sourceConfig }),
  });
  if (!res.ok) await parseErrorResponse(res);
  const data = (await res.json()) as { status: SourceAdapterStatus };
  return data.status;
}

export async function collectHuntJobs(payload: {
  expectations: JobExpectations;
  sourceConfig: SourceToggleConfig;
  previouslySeenFingerprints: string[];
}): Promise<HuntRunResponse> {
  const res = await fetch('/api/hunt/collect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) await parseErrorResponse(res);
  return (await res.json()) as HuntRunResponse;
}

export async function analyzeJobsBatch(payload: {
  profile: StaticCandidateProfile;
  expectations: JobExpectations;
  jobs: DiscoveredJob[];
  aiConfig?: Partial<AiProviderRoutingConfig>;
}): Promise<AnalyzeBatchResponse> {
  const res = await fetch('/api/hunt/analyze-batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) await parseErrorResponse(res);
  return (await res.json()) as AnalyzeBatchResponse;
}

export async function runAiJobHunt(payload: {
  profile: StaticCandidateProfile;
  expectations: JobExpectations;
  sourceConfig: SourceToggleConfig;
  aiConfig?: Partial<AiProviderRoutingConfig>;
  previouslySeenFingerprints: string[];
}): Promise<HuntRunResponse> {
  const res = await fetch('/api/hunt/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) await parseErrorResponse(res);
  return (await res.json()) as HuntRunResponse;
}

export async function evaluateSingleJob(payload: {
  profile: StaticCandidateProfile;
  expectations: JobExpectations;
  job: DiscoveredJob;
  aiConfig?: Partial<AiProviderRoutingConfig>;
}): Promise<{ evaluation: JobMatchEvaluation }> {
  const res = await fetch('/api/hunt/evaluate-job', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) await parseErrorResponse(res);
  return (await res.json()) as { evaluation: JobMatchEvaluation };
}
