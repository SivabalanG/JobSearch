import type { AiProviderId, AiProviderRoutingConfig } from '../../src/types.ts';
import {
  getActivePrimaryStatus,
  getProviderInstance,
} from './providerRouter.ts';
import type { AiProvider, AiProviderStatus } from './types.ts';

export function getAiProvider(providerId?: AiProviderId): AiProvider {
  if (providerId) return getProviderInstance(providerId);
  const configuredProvider = (process.env.AI_PROVIDER || 'gemini')
    .trim()
    .toLowerCase();

  if (configuredProvider === 'openai') return getProviderInstance('openai');
  if (configuredProvider === 'claude' || configuredProvider === 'anthropic') {
    return getProviderInstance('claude');
  }
  return getProviderInstance('gemini');
}

export function getAiProviderStatus(
  routingOverride?: Partial<AiProviderRoutingConfig>
): AiProviderStatus {
  return getActivePrimaryStatus(routingOverride);
}
