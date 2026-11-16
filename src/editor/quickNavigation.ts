import { z } from 'zod';
import type { MarkdownDerived, SourceBlock } from './markdownDerived';
import { framedHash } from '../services/historyHash';

export const navigationSnapshotSchema = z.strictObject({ noteId: z.uuid(), sessionId: z.uuid(), localVersion: z.int().nonnegative(),
  revision: z.int().positive(), sourceHash: z.string().regex(/^[a-f0-9]{64}$/) });
export type NavigationSnapshot = z.infer<typeof navigationSnapshotSchema>;
export interface NavigationEntry extends SourceBlock { id: string; text: string; section: string }
export const anchorSchema = z.strictObject({ snapshot: navigationSnapshotSchema, start: z.int().nonnegative(), end: z.int().positive(),
  quote: z.string().min(1).max(8192), before: z.string().max(160), after: z.string().max(160), unique: z.boolean() });
export const bookmarkSchema = z.strictObject({ id: z.uuid(), noteId: z.uuid(), label: z.string().max(200),
  version: z.int().positive(), anchor: anchorSchema, deleted: z.boolean() });
export type NavigationBookmark = z.infer<typeof bookmarkSchema>;
export type NavigationAnchor = z.infer<typeof anchorSchema>;
export const navigationHash = (source: string) => framedHash('mosaicmind.navigation.source.v1', source);
export function navigationEntries(derived: MarkdownDerived): NavigationEntry[] {
  let section = '正文';
  return derived.blocks.filter(block => block.type === 'heading' || block.type === 'paragraph').map(block => {
    if (block.type === 'heading') section = block.text || '（空标题）';
    return { ...block, id: String(block.start), text: block.text || '（空段落）', section };
  });
}
// All offsets are raw UTF-16. Never slice between surrogate halves or CRLF.
function boundary(source: string, offset: number) {
  const left = source.charCodeAt(offset - 1), right = source.charCodeAt(offset);
  return !(left === 13 && right === 10) && !(left >= 0xd800 && left <= 0xdbff && right >= 0xdc00 && right <= 0xdfff);
}
export function makeNavigationAnchor(source: string, entry: SourceBlock, snapshot: NavigationSnapshot): NavigationAnchor {
  if (snapshot.sourceHash !== navigationHash(source) || entry.start < 0 || entry.end > source.length || entry.end <= entry.start ||
    !boundary(source, entry.start) || !boundary(source, entry.end) || entry.end - entry.start > 8192) throw Error('此段落过长或快照已过期，不能添加书签。');
  let before = Math.max(0, entry.start - 80), after = Math.min(source.length, entry.end + 80);
  if (!boundary(source, before)) before++;
  if (!boundary(source, after)) after--;
  const quote = source.slice(entry.start, entry.end);
  return { snapshot, start: entry.start, end: entry.end, quote, before: source.slice(before, entry.start), after: source.slice(entry.end, after),
    unique: source.indexOf(quote) === entry.start && source.indexOf(quote, entry.start + 1) === -1 };
}
export function resolveNavigationAnchor(source: string, entries: readonly NavigationEntry[], anchor: NavigationAnchor, sourceHash = navigationHash(source)): NavigationEntry | null {
  const matches = entries.filter(entry => entry.end - entry.start === anchor.quote.length && source.slice(entry.start, entry.end) === anchor.quote);
  if (anchor.snapshot.sourceHash === sourceHash) return matches.find(entry => entry.start === anchor.start && entry.end === anchor.end) ?? null;
  if (matches.length === 1 && anchor.unique) {
    const entry = matches[0]!;
    if ((!anchor.before && !anchor.after) || anchor.before && source.slice(Math.max(0, entry.start - anchor.before.length), entry.start) === anchor.before ||
      anchor.after && source.slice(entry.end, entry.end + anchor.after.length) === anchor.after) return entry;
  }
  const contextual = matches.filter(entry => source.slice(Math.max(0, entry.start - anchor.before.length), entry.start) === anchor.before &&
    source.slice(entry.end, entry.end + anchor.after.length) === anchor.after);
  return contextual.length === 1 ? contextual[0]! : null;
}
