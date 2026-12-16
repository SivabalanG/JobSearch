import type {
  ApifyRunUsage,
  DiscoveredJob,
  JobExpectations,
  JobSourceId,
  SourceAdapterStatus,
  SourceToggleConfig,
} from '../../src/types.ts';

export interface SourceCollectionOutcome {
  sourceId: JobSourceId;
  sourceName: string;
  status: 'success' | 'requires_config' | 'skipped' | 'failed';
  jobs: DiscoveredJob[];
  message: string;
  apifyUsage?: ApifyRunUsage[];
}

export interface JobSourceAdapter {
  readonly id: JobSourceId;
  readonly name: string;
  getStatus(config?: SourceToggleConfig): SourceAdapterStatus;
  testConnection(config?: SourceToggleConfig): Promise<SourceAdapterStatus>;
  collect(
    expectations: JobExpectations,
    config: SourceToggleConfig
  ): Promise<SourceCollectionOutcome>;
}
