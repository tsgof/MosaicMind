import type { Nodes, Root } from 'mdast';
import { decodeNamedCharacterReference } from 'decode-named-character-reference';
import type { MarkdownContent } from '../domain/noteContent';
import { imageDirective } from '../domain/markdownImagePresentation';
import { literalMediaTitleOffset, posterUriFromMarkdownMediaTitle } from '../domain/markdownMedia';
import { mapChartLanguage, mapChartSpec } from '../domain/markdownTableMap';
import { resourceId } from '../domain/resourceIdentity';

export interface ExportTarget { start: number; end: number; url: string; raw: string; kind: 'image' | 'link' | 'definition' }
export interface ExportTargets { targets: ExportTarget[]; rejected: number }
const decode = (value: string) => value.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~])|&(#x[\da-f]+|#\d+|[a-z][\da-z]+);/gi, (all: string, escape: string | undefined, entity: string | undefined) => {
  if (escape) return escape;
  if (!entity) return all;
  if (!entity.startsWith('#')) return decodeNamedCharacterReference(entity) || all;
  const point = entity[1]?.toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
  return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : '\ufffd';
});

/** AST confirms semantic targets; the scanner locates ONLY their original destination token.
 * All offsets are UTF-16 into authoritative source (including actual CRLF), never CM offsets. */
export function exportTargets(ast: Root, source: string): ExportTargets {
  const targets: ExportTarget[] = []; let rejected = 0;
  function visit(node: Nodes) {
    if (node.type === 'textDirective' && !imageDirective(node) || node.type === 'leafDirective' || node.type === 'containerDirective' && !node.data?.hName) return;
    if (node.type === 'code' && node.lang === mapChartLanguage && !node.meta && node.value.length <= 2048) {
      let config: unknown;
      try { config = JSON.parse(node.value); } catch { return; }
      const result = mapChartSpec.safeParse(config);
      if (!result.success) return;
      const base = node.position?.start.offset, end = node.position?.end.offset;
      if (base === undefined || end === undefined) { rejected++; return; }
      const raw = result.data.map;
      // Replace only the JSON property value in this specific recognized fence.
      const candidates = [...source.slice(base, end).matchAll(/"map"\s*:\s*"(mosaicmind-resource:[a-z0-9-]+)"/gu)];
      const match = candidates[0];
      if (candidates.length !== 1 || !match || match[1] !== raw) { rejected++; return; }
      const start = base + match.index + match[0].lastIndexOf(raw);
      targets.push({ start, end: start + raw.length, url: raw, raw, kind: 'link' });
      return;
    }
    if (node.type === 'html' || node.type === 'code' || node.type === 'inlineCode' || node.type === 'frontMatter' || node.type === 'footnoteDefinition') return;
    if (node.type === 'definition' && node.identifier.startsWith('^')) return;
    if (node.type === 'link' || node.type === 'image' || node.type === 'definition') {
      const base = node.position?.start.offset, end = node.position?.end.offset;
      if (base === undefined || end === undefined) { rejected++; return; }
      const text = source.slice(base, end); let i = node.type === 'image' ? 2 : 1, depth = 1;
      for (; i < text.length && depth; i++) {
        if (text[i] === '\\') { i++; continue; }
        if (text[i] === '`' && node.type !== 'definition') {
          const run = /^`+/.exec(text.slice(i))?.[0] ?? '`';
          const close = text.indexOf(run, i + run.length);
          if (close >= 0) { i = close + run.length - 1; continue; }
        }
        if (text[i] === '[') depth++;
        if (text[i] === ']') depth--;
      }
      if (text[i] !== (node.type === 'definition' ? ':' : '(')) { rejected++; return; }
      i++; while (/\s/.test(text[i] ?? '') && i < text.length) i++;
      const angle = text[i] === '<'; if (angle) i++;
      const start = i; let parentheses = 0;
      for (; i < text.length; i++) {
        const c = text[i];
        if (c === '\\') { i++; continue; }
        if (angle ? c === '>' : /\s/.test(c ?? '') || c === ')' && !parentheses) break;
        if (!angle && c === '(') parentheses++;
        if (!angle && c === ')') parentheses--;
      }
      const raw = text.slice(start, i);
      if (decode(raw) !== node.url) { rejected++; return; }
      targets.push({ start: base + start, end: base + i, raw, url: node.url, kind: node.type });
      const poster = node.type !== 'image' && resourceId(node.url) && posterUriFromMarkdownMediaTitle(node.title);
      if (poster) {
        // Count the secondary resource even if its standalone image was later removed.
        const titleOffset = literalMediaTitleOffset(text, i, node.title!);
        if (titleOffset === null) { rejected++; return; }
        const from = base + titleOffset + node.title!.length - poster.length;
        targets.push({ start: from, end: from + poster.length, raw: poster, url: poster, kind: 'image' });
      }
    }
    if ('children' in node) node.children.forEach(visit);
  }
  visit(ast);
  return { targets, rejected };
}

export function encodeMarkdown(content: MarkdownContent): Uint8Array {
  // source already contains the authoritative separators. eol is an insertion policy.
  return new TextEncoder().encode((content.textFormat.bom ? '\uFEFF' : '') + content.source);
}
export function patchExportSource(source: string, patches: { start: number; end: number; value: string }[]): string {
  let bound = source.length;
  for (const p of [...patches].sort((a, b) => b.start - a.start)) {
    if (p.start < 0 || p.start > p.end || p.end > bound) throw new Error('导出引用位置重叠或越界。');
    source = source.slice(0, p.start) + p.value + source.slice(p.end); bound = p.start;
  }
  return source;
}
