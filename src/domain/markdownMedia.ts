const mediaTypes = ['audio/mpeg', 'audio/wav', 'video/mp4'] as const;
export type MarkdownMediaMime = typeof mediaTypes[number];
const prefix = 'mosaicmind:media:';

export function markdownMediaMime(value: unknown): MarkdownMediaMime | undefined {
  return mediaTypes.find(mime => value === mime);
}

export function markdownMediaTitle(mime: MarkdownMediaMime): string {
  return prefix + mime;
}

export function mimeFromMarkdownMediaTitle(title: unknown): MarkdownMediaMime | undefined {
  return typeof title === 'string' && title.startsWith(prefix) ? markdownMediaMime(title.slice(prefix.length)) : undefined;
}
