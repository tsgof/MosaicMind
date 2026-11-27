import { resourceId } from './resourceIdentity';

const mediaTypes = ['audio/mpeg', 'audio/wav', 'video/mp4'] as const;
export type MarkdownMediaMime = typeof mediaTypes[number];
const prefix = 'mosaicmind:media:';

export function markdownMediaMime(value: unknown): MarkdownMediaMime | undefined {
  return mediaTypes.find(mime => value === mime);
}

export function markdownMediaTitle(mime: MarkdownMediaMime): string {
  return prefix + mime;
}

const videoTitle = markdownMediaTitle('video/mp4');
const posterPrefix = `${videoTitle} poster=`;

export function markdownVideoTitle(posterId: string | null): string {
  if (posterId === null) return videoTitle;
  const uri = `mosaicmind-resource:${posterId}`;
  if (!resourceId(uri)) throw new Error('封面资源身份无效。');
  return posterPrefix + uri;
}

export function posterUriFromMarkdownMediaTitle(title: unknown): string | undefined {
  if (typeof title !== 'string' || !title.startsWith(posterPrefix)) return;
  const uri = title.slice(posterPrefix.length);
  return resourceId(uri) ? uri : undefined;
}

/** Locate the untouched literal inside an AST-confirmed media link/definition. */
export function literalMediaTitleOffset(text: string, afterDestination: number, title: string): number | null {
  const tail = text.slice(afterDestination);
  const open = /^>?\s+(["'(])/.exec(tail);
  if (!open) return null;
  const at = open[0].length;
  const close = open[1] === '(' ? ')' : open[1];
  return tail.slice(at, at + title.length + 1) === title + close ? afterDestination + at : null;
}

export function mimeFromMarkdownMediaTitle(title: unknown): MarkdownMediaMime | undefined {
  if (typeof title !== 'string' || !title.startsWith(prefix)) return;
  return posterUriFromMarkdownMediaTitle(title) ? 'video/mp4' : markdownMediaMime(title.slice(prefix.length));
}
