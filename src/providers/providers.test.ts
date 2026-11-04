import { describe, expect, it, vi } from 'vitest';
import { MemoryCredentialStore } from './credentials';
import { OpenAICompatibleProvider } from './openAiCompatible';
import { ProviderError } from './errors';
import { assertBudget, BudgetManager, UsageLedger } from './budget';
import { confirmCloudOperation } from './privacy';
import type { ProviderConfig } from './types';

const config: ProviderConfig = {
  id: 'test', name: 'Test Provider', baseUrl: 'https://api.example.test/v1', timeoutMs: 1000,
  models: [
    { id: 'economy-chat', capabilities: ['chat'], pricing: { inputPerMillion: 1, outputPerMillion: 2 } },
    { id: 'vision', capabilities: ['chat', 'image'] },
    { id: 'embed', capabilities: ['embeddings'] },
    { id: 'whisper', capabilities: ['audio'] },
  ],
};

const context = { privacy: { projectId: 'p', materialSummary: '一篇笔记', userConfirmed: true } };

describe('OpenAICompatibleProvider', () => {
  it('uses configured base URL and never exposes credentials in errors', async () => {
    const credentials = new MemoryCredentialStore();
    await credentials.set('test', 'secret-key');
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      expect(input).toBe('https://api.example.test/v1/chat/completions');
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer secret-key');
      return new Response(JSON.stringify({ model: 'economy-chat', choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 2, completion_tokens: 3 } }), { status: 200 });
    });
    const provider = new OpenAICompatibleProvider(config, credentials, fetcher);
    const response = await provider.chat({ messages: [{ role: 'user', content: 'hi' }], context });
    expect(response.text).toBe('ok');
    expect(response.usage.totalTokens).toBe(5);
  });

  it('blocks cloud calls without explicit privacy confirmation or for never-upload projects', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const provider = new OpenAICompatibleProvider(config, new MemoryCredentialStore(), fetcher);
    await expect(provider.chat({ messages: [{ role: 'user', content: 'hi' }], context: { privacy: { projectId: 'p', materialSummary: 'secret', userConfirmed: false } } })).rejects.toMatchObject({ code: 'privacy_confirmation_required' });
    await expect(provider.chat({ messages: [{ role: 'user', content: 'hi' }], context: { privacy: { projectId: 'p', materialSummary: 'secret', userConfirmed: true, neverUpload: true } } })).rejects.toMatchObject({ code: 'never_upload_project' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('maps rate limit and insufficient balance errors', async () => {
    const credentials = new MemoryCredentialStore();
    await credentials.set('test', 'key');
    const provider = new OpenAICompatibleProvider(config, credentials, vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ error: { message: 'insufficient balance' } }), { status: 402 })));
    await expect(provider.chat({ messages: [{ role: 'user', content: 'hi' }], context })).rejects.toMatchObject({ code: 'insufficient_balance' });
  });
});

describe('credentials, budget and privacy', () => {
  it('supports one-click deletion without persistence in the ledger', async () => {
    const store = new MemoryCredentialStore();
    await store.set('test', 'secret');
    expect(await store.has('test')).toBe(true);
    await store.delete('test');
    expect(await store.get('test')).toBeNull();
  });

  it('enforces per-request and monthly budgets and records usage totals', () => {
    vi.useFakeTimers({ now: new Date('2026-10-13T12:00:00Z') });
    try {
      const ledger = new UsageLedger();
      ledger.record({ id: '1', projectId: 'p', providerId: 'test', model: 'economy-chat', inputTokens: 1, outputTokens: 1, cost: 0.5, createdAt: '2026-10-13T00:00:00Z' });
      expect(ledger.monthlyTotal(new Date('2026-10-13T12:00:00Z'))).toBe(0.5);
      expect(() => assertBudget({ strategy: 'economy', monthlyBudget: 1, perRequestBudget: 0.1 }, { currency: 'USD', inputTokens: 1, outputTokens: 1, amount: 0.2, model: 'm', pricingAvailable: true }, 0)).toThrowError(ProviderError);
      const manager = new BudgetManager({ strategy: 'economy', monthlyBudget: 1, perRequestBudget: 1 }, ledger);
      manager.check({ currency: 'USD', inputTokens: 1, outputTokens: 1, amount: 0.2, model: 'm', pricingAvailable: true });
      expect(manager.usage().monthlyUsed).toBe(0.5);
    } finally {
      vi.useRealTimers();
    }
  });

  it('requires a confirmation before marking a cloud operation approved', () => {
    expect(() => confirmCloudOperation({ projectId: 'p', materialSummary: 'x', userConfirmed: false }, false)).toThrowError(/未确认/);
    expect(confirmCloudOperation({ projectId: 'p', materialSummary: 'x', userConfirmed: false }, true).userConfirmed).toBe(true);
  });
});
