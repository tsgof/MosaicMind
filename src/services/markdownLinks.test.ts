import { describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { externalMarkdownUrl, openMarkdownLink } from './markdownLinks';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn().mockResolvedValue(undefined) }));

describe('controlled Markdown external links', () => {
  it.each(['javascript:alert(1)', 'file:///C:/secret', 'ipc://invoke', 'data:image/svg+xml,evil', 'https:\\example.com', '//example.com', 'https:///example.com', 'https://user:pw@example.com', ' https://example.com', 'https://example.com\n', 'https://example.com\0'])('rejects before native invocation: %j', async value => {
    vi.mocked(invoke).mockClear();
    expect(externalMarkdownUrl(value)).toBeNull();
    await expect(openMarkdownLink(value)).rejects.toThrow('HTTP/HTTPS');
    expect(invoke).not.toHaveBeenCalled();
  });
  it('normalizes valid web addresses and invokes only the dedicated command', async () => {
    vi.mocked(invoke).mockClear();
    expect(externalMarkdownUrl('HTTPS://example.com')).toBe('https://example.com/');
    expect(invoke).not.toHaveBeenCalled();
    await openMarkdownLink('https://example.com/path?q=x#part');
    expect(invoke).toHaveBeenCalledExactlyOnceWith('open_markdown_link', { url: 'https://example.com/path?q=x#part' });
  });
});
