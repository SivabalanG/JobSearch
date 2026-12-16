import type {
  JobSourceId,
  SourceAdapterStatus,
  SourceToggleConfig,
} from '../../src/types.ts';
import type { JobSourceAdapter } from './types.ts';
import { ApifyAdapter } from './apifyAdapter.ts';
import { MockDemoAdapter } from './mockDemoAdapter.ts';

const adapters: JobSourceAdapter[] = [
  new ApifyAdapter(),
  new MockDemoAdapter(),
];

export function getAllAdapters(): JobSourceAdapter[] {
  return adapters;
}

export function getAdapterById(id: JobSourceId): JobSourceAdapter | undefined {
  return adapters.find((a) => a.id === id);
}

export function getAllSourceStatuses(
  config?: SourceToggleConfig
): SourceAdapterStatus[] {
  return adapters.map((adapter) => adapter.getStatus(config));
}
