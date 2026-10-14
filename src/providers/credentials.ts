import { invoke } from '@tauri-apps/api/core';
import type { CredentialStore } from './types';

const credentialTarget = (providerId: string) => `MosaicMind/AI/${providerId}`;

export class TauriCredentialStore implements CredentialStore {
  async get(providerId: string): Promise<string | null> {
    return invoke<string | null>('credential_get', { target: credentialTarget(providerId) });
  }

  async set(providerId: string, apiKey: string): Promise<void> {
    if (!apiKey.trim() || apiKey.length > 4096) throw new Error('API Key 为空或长度无效。');
    await invoke('credential_set', { target: credentialTarget(providerId), secret: apiKey });
  }

  async delete(providerId: string): Promise<void> {
    await invoke('credential_delete', { target: credentialTarget(providerId) });
  }

  async has(providerId: string): Promise<boolean> {
    return (await this.get(providerId)) !== null;
  }
}

export class MemoryCredentialStore implements CredentialStore {
  private readonly values = new Map<string, string>();

  async get(providerId: string): Promise<string | null> { return this.values.get(providerId) ?? null; }
  async set(providerId: string, apiKey: string): Promise<void> { this.values.set(providerId, apiKey); }
  async delete(providerId: string): Promise<void> { this.values.delete(providerId); }
  async has(providerId: string): Promise<boolean> { return this.values.has(providerId); }
}
