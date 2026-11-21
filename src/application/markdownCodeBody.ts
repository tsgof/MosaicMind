import type { Root } from 'mdast';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { sourceBoundary, type SourcePatch } from './markdownPatch';
import { isRenderedCode, markdownCodeSourceLimit, readClosedMarkdownFence } from './markdownFence';

const bodyLimit = 16384;
export type CodeBodyTarget = Readonly<{
  blockFrom: number; from: number; to: number; expected: string;
  eol: '\n' | '\r\n'; marker: string;
}>;

export function queryMarkdownCodeBodies(source: string, ast?: Root): CodeBodyTarget[] {
  if (source.length > markdownCodeSourceLimit) return [];
  return (ast ?? analyzeMarkdown(source, 'references').ast).children.flatMap(node => {
    if (node.type !== 'code' || isRenderedCode(node.lang ?? '')) return [];
    const fence = readClosedMarkdownFence(source, node);
    if (!fence || fence.bodyTo - fence.bodyFrom > bodyLimit) return [];
    const expected = source.slice(fence.bodyFrom, fence.bodyTo);
    if (fence.eol === '\r\n' ? /(?<!\r)\n|\r(?!\n)/u.test(expected) : expected.includes('\r')) return [];
    return [{ blockFrom: fence.start, from: fence.bodyFrom, to: fence.bodyTo,
      expected, eol: fence.eol, marker: fence.opener[1]! }];
  });
}

export function codeBodyInput(target: CodeBodyTarget) {
  return target.expected.slice(0, -target.eol.length).replaceAll('\r\n', '\n');
}

/** The enclosure is fixed. Work only on the body and retain the separator that
 * keeps the closer on its own line. Inside a top-level fence the only line which
 * can alter its structure is an eligible closing marker. No AST parse per key. */
export function planMarkdownCodeBody(target: CodeBodyTarget, input: string, sourceLength: number) {
  if (input.length > bodyLimit || /[\r\0]/u.test(input)) throw new Error('代码超过原位输入范围，或包含不支持的字符。');
  if (input === codeBodyInput(target)) return null;
  const closer = new RegExp(`^ {0,3}${target.marker[0]}{${target.marker.length},}[ \\t]*(?![\\s\\S])`, 'u');
  if (input.split('\n').some(line => closer.test(line))) throw new Error('这行会提前闭合代码围栏，尚未写入。可修改该行，或按 Esc 退出。');
  const raw = input ? input.replaceAll('\n', target.eol) + target.eol : '';
  if (raw.length > bodyLimit || sourceLength - target.expected.length + raw.length > markdownCodeSourceLimit)
    throw new Error('代码块或正文超过原位编辑长度限制，尚未写入。');
  const prior = target.expected;
  let start = 0, a = prior.length, b = raw.length;
  while (start < a && start < b && prior[start] === raw[start]) start++;
  while (!sourceBoundary(prior, start) || !sourceBoundary(raw, start)) start--;
  while (start < a && start < b && prior[a - 1] === raw[b - 1]) { a--; b--; }
  while (!sourceBoundary(prior, a) || !sourceBoundary(raw, b)) { a++; b++; }
  const patch: SourcePatch = { from: target.from + start, to: target.from + a,
    expected: prior.slice(start, a), insert: raw.slice(start, b) };
  return { patch, target: { ...target, expected: raw, to: target.from + raw.length } };
}
