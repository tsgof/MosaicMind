import type { Root } from 'mdast';
import { patchSchema, type SourcePatch } from '../application/markdownPatch';

export type ParagraphAction = 'up' | 'down' | 'duplicate' | 'delete' | 'to-quote' | 'to-paragraph';
interface Block {
  type: string;
  from: number;
  to: number;
  line: number;
  simpleQuote?: boolean;
}

/** Only root paragraphs with complete physical lines can become edit targets. */
export function paragraphBlocks(source: string, ast: Root): Block[] | null {
  const blocks: Block[] = [];
  for (const node of ast.children) {
    const start = node.position?.start,
      end = node.position?.end;
    if (start?.offset === undefined || end?.offset === undefined) return null;
    let from = start.offset,
      to = end.offset;
    if (node.type === 'paragraph' || node.type === 'blockquote') {
      const lineStart = Math.max(source.lastIndexOf('\n', from - 1), source.lastIndexOf('\r', from - 1)) + 1;
      const prefix = Math.max(lineStart, source.startsWith('\ufeff') ? 1 : 0);
      const suffix = /^[\t ]*/u.exec(source.slice(to))![0].length;
      if (/^[\t ]*$/u.test(source.slice(prefix, from)) && /^(?:\r|\n|$)/u.test(source.slice(to + suffix))) {
        from = prefix;
        to += suffix;
      } else return null;
    }
    if (from < (blocks.at(-1)?.to ?? 0) || to <= from || to > source.length) return null;
    const simpleQuote = node.type === 'blockquote' && !/^> \[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/iu.test(source.slice(from, to)) && node.children.length === 1 && node.children[0]?.type === 'paragraph' &&
      source.slice(from, to).split(/\r\n|\r|\n/u).every(line => /^> .+/u.test(line));
    blocks.push({ type: node.type, from, to, line: start.line, simpleQuote });
  }
  return blocks;
}

export function paragraphAt(blocks: readonly Block[], offset: number): number {
  let low = 0,
    high = blocks.length;
  while (low < high) {
    const i = (low + high) >>> 1;
    if (blocks[i]!.to < offset) low = i + 1;
    else high = i;
  }
  const block = blocks[low];
  return (block?.type === 'paragraph' || block?.simpleQuote) && offset >= block.from ? low : -1;
}

export function paragraphActionAvailable(
  source: string,
  blocks: readonly Block[],
  index: number,
  action: ParagraphAction,
) {
  const block = blocks[index];
  if (action === 'to-paragraph') return !!block?.simpleQuote;
  if (block?.type !== 'paragraph') return false;
  if (action === 'to-quote') return true;
  if (action === 'duplicate' || action === 'delete') return true;
  const neighbor = blocks[index + (action === 'up' ? -1 : 1)];
  return (
    neighbor?.type === 'paragraph' && source.slice(block.from, block.to) !== source.slice(neighbor.from, neighbor.to)
  );
}

/** Drag reorders within one uninterrupted run, where destination is the final block index. */
export function paragraphMoveAvailable(blocks: readonly Block[], index: number, destination: number) {
  if (index === destination || !blocks[index] || !blocks[destination]) return false;
  for (let i = Math.min(index, destination); i <= Math.max(index, destination); i++) {
    if (blocks[i]?.type !== 'paragraph') return false;
  }
  return true;
}

/** Reparse only to validate structure; the write is one original-coordinate splice. */
export function prepareParagraphAction(
  source: string,
  blocks: readonly Block[],
  index: number,
  action: ParagraphAction | { destination: number },
  eol: '\n' | '\r\n',
): { patch: SourcePatch; caretFromInsertion: number; next: string; preservesBlocks(ast: Root): boolean } | null {
  if (typeof action === 'string' ? !paragraphActionAvailable(source, blocks, index, action) :
      !paragraphMoveAvailable(blocks, index, action.destination)) return null;
  const block = blocks[index]!;
  const raw = ({ from, to }: Block) => source.slice(from, to);
  const paragraph = raw(block);
  const order = blocks.map(item => ({ type: item.type, text: raw(item) }));
  let from = block.from, to = block.to, insert = '', caret = 0;
  if (action === 'delete') {
    // Consume the paragraph's final line separator, not the blank lines around it.
    to += /^(?:\r\n|\r|\n)?/u.exec(source.slice(to))![0].length;
    order.splice(index, 1);
  } else if (action === 'duplicate') {
    from = to;
    insert = eol + eol + paragraph;
    caret = 2;
    order.splice(index + 1, 0, order[index]!);
  } else if (action === 'to-quote' || action === 'to-paragraph') {
    const quoting = action === 'to-quote';
    insert = paragraph.split(eol).map(line => quoting ? `> ${line}` : line.slice(2)).join(eol);
    caret = quoting ? 2 : 0;
    order[index] = { type: quoting ? 'blockquote' : 'paragraph', text: insert };
  } else {
    const destination = typeof action === 'object' ? action.destination : index + (action === 'up' ? -1 : 1);
    const left = Math.min(index, destination), right = Math.max(index, destination);
    from = blocks[left]!.from;
    to = blocks[right]!.to;
    const [moved] = order.splice(index, 1);
    order.splice(destination, 0, moved!);
    for (let i = left; i <= right; i++) {
      if (i === destination) caret = insert.replace(/\r\n/gu, '\n').length;
      insert += order[i]!.text;
      if (i < right) insert += source.slice(blocks[i]!.to, blocks[i + 1]!.from);
    }
  }
  const expected = source.slice(from, to);
  const patch = { from, to, expected, insert };
  if (expected === insert || !patchSchema.safeParse(patch).success ||
      (eol === '\r\n' ? /(?<!\r)\n|\r(?!\n)/u.test(insert) : insert.includes('\r'))) return null;
  const next = source.slice(0, from) + insert + source.slice(to);
  return {
    patch, caretFromInsertion: caret, next,
    preservesBlocks(ast) {
      const validated = paragraphBlocks(next, ast);
      return !!validated && validated.length === order.length && validated.every((candidate, i) =>
        candidate.type === order[i]!.type && next.slice(candidate.from, candidate.to) === order[i]!.text &&
        (action !== 'to-quote' || i !== index || candidate.simpleQuote));
    },
  };
}
