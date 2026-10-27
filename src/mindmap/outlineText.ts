import { defaultStyle, type Branch } from './domain';
export const CLIPBOARD_LIMITS = { bytes: 256 * 1024, nodes: 1000, depth: 32, text: 4096 } as const;
export type BranchTextFormat = 'plain' | 'markdown';
export interface ParsedOutline {
  branch: Branch;
  blankLines: number;
  maxDepth: number;
}
const invalidUnicode = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
export function checkClipboardText(text: string) {
  if (invalidUnicode.test(text)) throw Error('剪贴板文本包含无效 Unicode。');
  if (new TextEncoder().encode(text).length > CLIPBOARD_LIMITS.bytes) throw Error('剪贴板文本最多 256 KiB。');
  if (text.includes('\0')) throw Error('剪贴板文本包含 NUL，不能导入。');
}
/** Two spaces or one tab per level; no guessing or silently repairing malformed trees. */
export function parseOutlineText(text: string): ParsedOutline {
  checkClipboardText(text);
  if (/\r(?!\n)/.test(text)) throw Error('仅支持 LF 或 CRLF 换行，不支持单独 CR。');
  const branch: Branch = { topics: [], roots: [], relationships: [], omittedRelationships: 0 };
  const parents: string[] = [],
    orders = new Map<string | null, number>();
  let mode: 'tabs' | 'spaces' | undefined,
    previousDepth = 0,
    maxDepth = 0,
    blankLines = 0;
  for (const [lineIndex, raw] of text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .entries()) {
    if (!raw.trim()) {
      blankLines++;
      continue;
    }
    const [, indent = '', body = ''] = /^([ \t]*)([\s\S]*)$/.exec(raw)!;
    const fail = (reason: string): never => {
      throw Error(`第 ${lineIndex + 1} 行：${reason}`);
    };
    if (indent.includes(' ') && indent.includes('\t')) fail('同一行不能混用 Tab 和空格缩进。');
    if (indent) {
      const kind = indent[0] === '\t' ? 'tabs' : 'spaces';
      if (mode && mode !== kind) fail('整份文本不能混用 Tab 与空格缩进。');
      mode = kind;
      if (kind === 'spaces' && indent.length % 2) fail('每一级必须使用 2 个空格。');
    }
    const depth = indent.includes('\t') ? indent.length : indent.length / 2;
    if (!branch.topics.length && depth !== 0) fail('首个主题必须从第 0 级开始。');
    if (depth > previousDepth + 1) fail('不能跳过父层级。');
    if (depth >= CLIPBOARD_LIMITS.depth) fail('主题最多 32 层（含根）。');
    let label = body;
    if (body.startsWith('"')) {
      try {
        const value: unknown = JSON.parse(body);
        if (typeof value !== 'string') fail('引号内必须是 JSON 字符串。');
        label = value as string;
      } catch {
        fail('双引号开头的主题必须是完整 JSON 字符串；换行使用 \\n。');
      }
    }
    if (!label.length && body !== '""') fail('空主题请用双引号空字符串表示。');
    if (invalidUnicode.test(label)) fail('主题包含无效 Unicode。');
    if (label.length > CLIPBOARD_LIMITS.text || label.includes('\0')) fail('主题最多 4096 字符且不能包含 NUL。');
    const id = `clip_${branch.topics.length}`,
      parentId = depth ? parents[depth - 1]! : null,
      order = orders.get(parentId) ?? 0;
    branch.topics.push({
      id,
      mapId: 'clipboard',
      parentId,
      role: parentId ? 'topic' : 'free',
      order,
      text: label,
      note: '',
      side: 'auto',
      collapsed: false,
      locked: false,
      x: 0,
      y: 0,
      style: defaultStyle(),
      styleOverrides: {},
    });
    if (branch.topics.length > CLIPBOARD_LIMITS.nodes) fail('一次最多导入 1000 个主题。');
    if (!parentId) branch.roots.push(id);
    orders.set(parentId, order + 1);
    parents[depth] = id;
    parents.length = depth + 1;
    previousDepth = depth;
    maxDepth = Math.max(maxDepth, depth + 1);
  }
  if (!branch.topics.length) throw Error('剪贴板中没有可导入的主题。');
  return { branch, blankLines, maxDepth };
}
export function branchText(branch: Branch, format: BranchTextFormat): string {
  if (branch.topics.length > CLIPBOARD_LIMITS.nodes) throw Error('一次最多复制 1000 个主题。');
  const groups = new Map<string | null, typeof branch.topics>();
  for (const t of branch.topics) {
    const group = groups.get(t.parentId) ?? [];
    group.push(t);
    groups.set(t.parentId, group);
  }
  for (const group of groups.values()) group.sort((a, b) => a.order - b.order);
  const byId = new Map(branch.topics.map((t) => [t.id, t]));
  const stack = branch.roots.map((id) => ({ topic: byId.get(id)!, depth: 0 })).reverse(),
    lines: string[] = [];
  while (stack.length) {
    const { topic, depth } = stack.pop()!;
    if (!topic || depth >= CLIPBOARD_LIMITS.depth) throw Error('复制分支无效或超过 32 层。');
    const text = topic.text;
    checkClipboardText(text);
    const label =
      format === 'plain'
        ? !text || text.trim() !== text || /[\r\n\t\\]/.test(text) || text.startsWith('"')
          ? JSON.stringify(text)
          : text
        : text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/[\\`*_[\]{}()#+.!|~-]/g, '\\$&')
            .replace(/\r\n|\r|\n/g, '<br />')
            .replace(/\t/g, '&#9;') || '&#8203;';
    lines.push(`${'  '.repeat(depth)}${format === 'markdown' ? '- ' : ''}${label}`);
    stack.push(...[...(groups.get(topic.id) ?? [])].map((topic) => ({ topic, depth: depth + 1 })).reverse());
  }
  const result = lines.join('\n');
  checkClipboardText(result);
  return result;
}

/** Bounded display only; never re-serializes or truncates the actual paste payload. */
export function branchPreview(branch: Branch): string {
  const byId = new Map(branch.topics.map((t) => [t.id, t])),
    groups = new Map<string, typeof branch.topics>();
  for (const t of branch.topics)
    if (t.parentId) {
      const group = groups.get(t.parentId) ?? [];
      group.push(t);
      groups.set(t.parentId, group);
    }
  for (const group of groups.values()) group.sort((a, b) => a.order - b.order);
  const stack = branch.roots.map((id) => ({ id, depth: 0 })).reverse(),
    lines: string[] = [];
  while (stack.length && lines.length < 80) {
    const { id, depth } = stack.pop()!,
      topic = byId.get(id)!;
    lines.push(
      '  '.repeat(depth) + JSON.stringify(topic.text.length > 200 ? topic.text.slice(0, 200) + '…' : topic.text),
    );
    stack.push(...[...(groups.get(id) ?? [])].map((t) => ({ id: t.id, depth: depth + 1 })).reverse());
  }
  return lines.join('\n');
}
