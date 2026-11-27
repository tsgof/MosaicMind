export function externalMp4Url(raw: string): URL | null {
  if (raw.length > 2048 || /[\p{Cc}\s\\]/u.test(raw) || !raw.startsWith('https://')) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !url.hostname.includes('.') ||
        /^[\d.]+$/u.test(url.hostname) || /(?:\.(?:localhost|local)|\.)$/u.test(url.hostname) ||
        !/\.mp4$/iu.test(url.pathname)) return null;
    url.hash = '';
    return url;
  } catch { return null; }
}

export function externalVideoLine(raw: string) {
  if (raw.length > 4352 || !raw.startsWith('!video[')) return null;
  const match = /^!video\[([^[\]\r\n]{0,160})\]\((https:\/\/[^\s()<>]+)\)(?:\{poster=[^{}\r\n]{0,2048}\})?[ \t]*$/u.exec(raw);
  const url = match?.[2] ? externalMp4Url(match[2]) : null;
  return url ? { url: url.href, label: match?.[1]?.trim() || '外链视频' } : null;
}
