import type { Code } from 'mdast';

/** Exact positions in a parsed top-level node. Include the closer indentation
 * outside the writable body (mdast includes opener at the actual marker). */
export function readClosedMarkdownFence(source: string, node: Code) {
  const start = node.position?.start.offset, end = node.position?.end.offset;
  if (start === undefined || end === undefined) return;
  const block = source.slice(start, end);
  const newline = /\r?\n/u.exec(block);
  if (!newline) return;
  const opener = /^(`{3,}|~{3,})([ \t]*)([^ \t]*)/u.exec(block.slice(0, newline.index));
  const closeFrom = block.lastIndexOf('\n') + 1;
  const closer = /^ {0,3}(`{3,}|~{3,})[ \t]*$/u.exec(block.slice(closeFrom));
  if (!opener || !closer || closer[1]![0] !== opener[1]![0] || closer[1]!.length < opener[1]!.length) return;
  return { start, end, opener, bodyFrom: start + newline.index + newline[0].length,
    bodyTo: start + closeFrom, eol: newline[0] as '\n' | '\r\n' };
}

export const isRenderedCode = (language: string) => language.toLowerCase() === 'mermaid';
export const markdownCodeSourceLimit = 262144;
