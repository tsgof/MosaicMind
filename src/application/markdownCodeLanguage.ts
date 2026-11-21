import type { Code, Root } from 'mdast';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { isRenderedCode, markdownCodeSourceLimit, readClosedMarkdownFence } from './markdownFence';
import { validateSourcePatches, type SourcePatch } from './markdownPatch';

export interface CodeLanguagePlan {
  source: string;
  blockFrom: number;
  expected: string;
  language: string;
}

export const codeLanguageSourceLimit = markdownCodeSourceLimit;
const languageToken = /^[A-Za-z0-9][A-Za-z0-9_+.#-]{0,63}$/u;

function fencedLanguageRange(source: string, node: Code) {
  const fence = readClosedMarkdownFence(source, node);
  if (!fence || isRenderedCode(node.lang ?? '')) return;
  const { start, opener, end } = fence;
  const expected = opener[3]!;
  // Different raw and interpreted labels (such as entity escapes) are not a
  // supported edit target. Never infer a writable span from rendered text.
  if (expected !== (node.lang ?? '') || (expected && !languageToken.test(expected))) return;
  const from = start + opener[1]!.length + opener[2]!.length;
  return { from, to: from + expected.length, expected, end, meta: node.meta, body: node.value };
}

export interface CodeLanguageTarget {
  blockFrom: number;
  from: number;
  to: number;
  expected: string;
}

export function queryMarkdownCodeLanguages(source: string, ast?: Root): CodeLanguageTarget[] {
  if (source.length > codeLanguageSourceLimit) return [];
  return (ast ?? analyzeMarkdown(source, 'references').ast).children.flatMap((node) => {
    if (node.type !== 'code' || node.position?.start.offset === undefined) return [];
    const target = fencedLanguageRange(source, node);
    if (!target) return [];
    const { from, to, expected } = target;
    return [{ blockFrom: node.position.start.offset, from, to, expected }];
  });
}

function fixedCode(ast: Root, blockFrom: number) {
  const node = ast.children.find((candidate) => candidate.position?.start.offset === blockFrom);
  return node?.type === 'code' ? node : undefined;
}

/** Pure planner for a closed top-level fence. Consumers must bind the request
 * to the active session/revision and use the shared document patch port. */
export function planMarkdownCodeLanguage({
  source,
  blockFrom,
  expected,
  language,
}: CodeLanguagePlan): [] | [SourcePatch] {
  if (source.length > codeLanguageSourceLimit || !Number.isSafeInteger(blockFrom) || blockFrom < 0)
    throw new Error('代码块位置无效或正文超出解析预算，请使用源码。');
  if (!languageToken.test(language) || isRenderedCode(language))
    throw new Error('请选择普通代码语言；渲染型围栏请使用源码。');
  const node = fixedCode(analyzeMarkdown(source, 'references').ast, blockFrom);
  const target = node && fencedLanguageRange(source, node);
  if (!target || target.expected !== expected)
    throw new Error('代码块未闭合、不是可编辑的顶层代码围栏，或语言原文已变化。');
  if (language === expected) return [];
  if (source.length - expected.length + language.length > codeLanguageSourceLimit)
    throw new Error('修改后的正文超出解析预算，请使用源码。');

  const { from, to } = target;
  const patch = { from, to, expected, insert: language };
  validateSourcePatches(source, [patch]);
  const edited = source.slice(0, from) + language + source.slice(to);
  const updated = fixedCode(analyzeMarkdown(edited, 'references').ast, blockFrom);
  const after = updated && fencedLanguageRange(edited, updated);
  if (
    !after ||
    after.from !== from ||
    after.expected !== language ||
    after.meta !== target.meta ||
    after.body !== target.body ||
    after.end !== target.end + language.length - expected.length
  ) {
    throw new Error('修改会改变围栏、附加参数或代码正文，未应用。');
  }
  return [patch];
}
