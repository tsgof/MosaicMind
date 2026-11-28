import type { Nodes } from 'mdast';
import { analyzeMarkdown } from '../services/markdownPipeline';

export const noteLinkSourceLimit = 262144;

export interface NoteLinkOccurrence {
  from: number;
  to: number;
  target: string;
  label: string | null;
}

function escaped(source: string, at: number) {
  let start = at;
  while (start > 0 && source[start - 1] === '\\') start--;
  return (at - start) % 2 === 1;
}

export function collectNoteLinkOccurrences(source: string):
  | { kind: 'ok'; occurrences: NoteLinkOccurrence[] }
  | { kind: 'source_limit' } {
  if (source.length > noteLinkSourceLimit) return { kind: 'source_limit' };
  const occurrences: NoteLinkOccurrence[] = [];
  if (!source.includes('[[')) return { kind: 'ok', occurrences };

  const visit = (node: Nodes) => {
    switch (node.type) {
      case 'link': case 'linkReference': case 'image': case 'imageReference':
      case 'textDirective': case 'leafDirective':
        return;
      case 'containerDirective':
        if (!node.data?.hName) return;
        break;
      case 'text': {
        const start = node.position?.start.offset;
        const end = node.position?.end.offset;
        if (start === undefined || end === undefined) return;
        for (const found of source.slice(start, end).matchAll(/\[\[([^\][|\r\n]+)(?:\|([^\][|\r\n]+))?\]\]/gu)) {
          const from: number = start + found.index;
          const to = from + found[0].length;
          if (escaped(source, from) || source[from - 1] === '[' || source[to] === ']') continue;
          if (source[from - 1] === '!' && !escaped(source, from - 1)) continue;
          const target = found[1]!.trim();
          const label = found[2]?.trim() ?? null;
          // Paths and fragments need separate resolution rules.
          if (!target || label === '' || /[#/\\\p{Cc}\p{Zl}\p{Zp}]/u.test(target) || (label && /[\\\p{Cc}\p{Zl}\p{Zp}]/u.test(label))) continue;
          occurrences.push({ from, to, target, label });
        }
        return;
      }
    }
    if ('children' in node) node.children.forEach(visit);
  };
  visit(analyzeMarkdown(source, 'references').ast);
  return { kind: 'ok', occurrences };
}
