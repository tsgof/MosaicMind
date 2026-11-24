import { invoke } from '@tauri-apps/api/core';

// Reject ambiguous paths/control characters before URL normalization, in both JS and Rust.
export function externalMarkdownUrl(value: string): string | null {
  if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\]/u.test(value) || [...value].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !!url.hostname && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export async function openMarkdownLink(value: string): Promise<void> {
  const url = externalMarkdownUrl(value);
  if (!url) throw new Error('仅支持由用户点击打开的 HTTP/HTTPS 外部链接。');
  await invoke('open_markdown_link', { url });
}

export async function activatePreviewLink(
  openLink: (url: string) => Promise<void>,
  setError: (error: string | null) => void,
  value: string,
) {
  setError(null);
  try {
    await openLink(value);
  } catch (error) {
    setError(error instanceof Error ? error.message : String(error));
  }
}
