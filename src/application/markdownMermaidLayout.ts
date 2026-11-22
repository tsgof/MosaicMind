import { analyzeMarkdown } from '../services/markdownPipeline';
import { defaultMermaidLayout, mermaidLayoutMeta, parseMermaidLayout, type MermaidLayout } from '../domain/mermaidLayout';
import { validateSourcePatches, type SourcePatch } from './markdownPatch';

/** A single info-string splice. Diagram body, fence spelling, and EOLs are read-only here. */
export function planMermaidLayout(source: string, blockFrom: number, layout: MermaidLayout): SourcePatch | null {
  if (source.length > 262144) throw new Error('正文超出图表布局修改范围。');
  const canonical = mermaidLayoutMeta(layout);
  const code = analyzeMarkdown(source, 'references').ast.children.find(node => node.type === 'code' && node.position?.start.offset === blockFrom);
  const end = code?.position?.end.offset;
  if (code?.type !== 'code' || code.position?.start.column !== 1 || code.lang?.toLowerCase() !== 'mermaid' || end === undefined)
    throw new Error('找不到可编辑的顶层 Mermaid 围栏。');
  const range = mermaidLayoutRange(source, blockFrom, end);
  if (!range) throw new Error('围栏未闭合或包含其他元数据，未覆盖。');
  const { from, to, expected } = range;
  const insert = canonical === mermaidLayoutMeta(defaultMermaidLayout) ? '' : (expected.match(/^[ \t]+/u)?.[0] ?? ' ') + canonical;
  if (insert === expected) return null;
  const patch = { from, to, expected, insert };
  validateSourcePatches(source, [patch]);
  return patch;
}

export function mermaidLayoutRange(source: string, blockFrom: number, end: number) {
  const opening = /^(`{3,}|~{3,})[ \t]*mermaid(?=[ \t]|$)(.*)$/iu;
  const firstLineEnd = source.indexOf('\n', blockFrom);
  const after = firstLineEnd - Number(source[firstLineEnd - 1] === '\r');
  const raw = firstLineEnd < 0 ? '' : source.slice(blockFrom, after);
  const match = opening.exec(raw);
  const lastLineStart = source.lastIndexOf('\n', end - 1) + 1;
  const closing = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/u.exec(source.slice(lastLineStart, end))?.[1];
  if (!match || !closing || lastLineStart <= firstLineEnd || closing[0] !== match[1]?.[0] || closing.length < match[1]!.length)
    return null;
  const trailing = match[2] ?? '';
  const meta = trailing.trim();
  if (meta && !parseMermaidLayout(meta)) return null;
  const tail = /[ \t]*$/u.exec(trailing)?.[0] ?? '';
  const to = after - tail.length, from = after - trailing.length;
  return { from, to, expected: source.slice(from, to) };
}
