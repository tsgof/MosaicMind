import { OpenAICompatibleProvider } from './openAiCompatible';
import type { CredentialStore, ProviderConfig } from './types';

/** Endpoints are configuration only; model lists and pricing are supplied by the user/app settings. */
export const compatibleProviderDefaults = {
  openai: { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  openrouter: { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
  bailian: { id: 'bailian', name: '阿里云百炼', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  siliconflow: { id: 'siliconflow', name: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1' },
  volcengine: { id: 'volcengine', name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3' },
} as const;

export function createCompatibleProvider(config: ProviderConfig, credentials: CredentialStore): OpenAICompatibleProvider {
  return new OpenAICompatibleProvider(config, credentials);
}

export class ProviderRegistry {
  private readonly providers = new Map<string, OpenAICompatibleProvider>();

  register(provider: OpenAICompatibleProvider): void { this.providers.set(provider.config.id, provider); }
  get(providerId: string): OpenAICompatibleProvider | undefined { return this.providers.get(providerId); }
  list(): ProviderConfig[] { return [...this.providers.values()].map(provider => provider.config); }
}
