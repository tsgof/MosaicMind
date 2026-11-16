import type { Nodes, Root } from 'mdast';
import { framedHash } from '../services/historyHash';

export interface SourceBlock { start: number; end: number; line: number; column: number; type: string; text?: string }
export interface OutlineEntry extends SourceBlock { key: string; depth: number; text: string }
export interface SourceStats { characters: number; han: number; english: number }
export interface MarkdownDerived { outline: OutlineEntry[]; blocks: SourceBlock[]; stats: SourceStats; sourceHash?: string }

/** Counts source, including syntax and whitespace, with one code point per logical LF. */
export function sourceStats(source: string): SourceStats {
  const logical = source.replace(/\r\n?/g, '\n');
  return { characters: Array.from(logical).length, han: (logical.match(/\p{Script=Han}/gu) ?? []).length,
    english: (logical.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) ?? []).length };
}
function label(node: Nodes): string {
  if (node.type === 'html') return '';
  if ('value' in node) return node.value;
  if ('alt' in node) return node.alt ?? '';
  return 'children' in node ? node.children.map(label).join('') : '';
}
export function deriveMarkdown(ast: Root, source: string): MarkdownDerived {
  const outline: OutlineEntry[] = [], blocks: SourceBlock[] = [], used = new Set<string>();
  const nextSuffix = new Map<string, number>();
  function visit(node: Nodes) {
    const p = node.position;
    if (p?.start.offset !== undefined && p.end.offset !== undefined) {
      const block = { start: p.start.offset, end: p.end.offset, line: p.start.line, column: p.start.column, type: node.type,
        text: node.type === 'heading' || node.type === 'paragraph' ? Array.from(label(node)).slice(0, 320).join('').replace(/\s+/g, ' ').trim() : '' };
      if (['heading', 'paragraph', 'code', 'table', 'thematicBreak', 'html', 'frontMatter'].includes(node.type)) blocks.push(block);
      if (node.type === 'heading') {
        const text = label(node);
        const base = text.toLowerCase().replace(/[^\p{L}\p{N}\p{M}\p{S}\s_-]/gu, '').trim().replace(/\s+/g, '-') || 'section';
        let key = base, suffix = nextSuffix.get(base) ?? 1;
        while (used.has(key)) key = `${base}-${suffix++}`;
        nextSuffix.set(base, suffix);
        used.add(key);
        outline.push({ ...block, key, depth: node.depth, text: text || '（空标题）' });
      }
    }
    // Raw blocks have no Markdown children; front matter / fenced # never become headings.
    if (node.type === 'containerDirective' && !node.data?.hName) return;
    if ('children' in node) node.children.forEach(visit);
  }
  visit(ast);
  return { outline, blocks, stats: sourceStats(source), sourceHash: framedHash('mosaicmind.navigation.source.v1', source) };
}

export function validMapping(result: { noteId: string; localVersion: number } | null, noteId: string, localVersion: number, failed = false) {
  return !failed && result?.noteId === noteId && result.localVersion === localVersion;
}

/** A destination keeps ownership until actual user intent or a bounded layout settle period. */
export class ScrollSyncGuard {
  private destination: 'source' | 'preview' | null = null;
  private until = 0;
  enabled = true;
  reset() { this.destination = null; this.until = 0; }
  user(side: 'source' | 'preview') { if (side === this.destination) this.reset(); }
  accept(side: 'source' | 'preview', now: number) { return this.enabled && !(side === this.destination && now < this.until); }
  program(side: 'source' | 'preview', now: number) { this.destination = side; this.until = now + 250; }
}
