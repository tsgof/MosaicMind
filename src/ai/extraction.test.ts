import { describe, expect, it } from 'vitest';
import { extractMaterial } from './extraction';

describe('material extraction', () => {
  it('uses local text extraction for text-like materials', async () => {
    await expect(extractMaterial({ assetId: 'a', kind: 'text', text: '本地内容' })).resolves.toMatchObject({ text: '本地内容', method: 'text' });
  });
  it('routes image and audio materials to OCR and transcription', async () => {
    const provider = { ocr: async () => 'OCR 内容', transcribe: async () => '语音内容' };
    await expect(extractMaterial({ assetId: 'a', kind: 'image', bytes: new Uint8Array([1]) }, provider)).resolves.toMatchObject({ text: 'OCR 内容', method: 'ocr' });
    await expect(extractMaterial({ assetId: 'a', kind: 'audio', bytes: new Uint8Array([1]) }, provider)).resolves.toMatchObject({ text: '语音内容', method: 'transcription' });
  });
  it('reports missing extraction providers instead of silently continuing', async () => {
    await expect(extractMaterial({ assetId: 'a', kind: 'image', bytes: new Uint8Array([1]) })).rejects.toThrow(/OCR/);
    await expect(extractMaterial({ assetId: 'a', kind: 'audio', bytes: new Uint8Array([1]) })).rejects.toThrow(/转写/);
  });
});
