import { Text as EditorText } from '@codemirror/state';
import { SearchCursor } from '@codemirror/search';

const block = 'article,p,li,h1,h2,h3,h4,h5,h6,blockquote,pre,td,th,dd,dt,div,section,details,summary';
const skip = '[aria-hidden="true"],.katex-mathml,[hidden],button:not([role="link"]),.preview-language,[data-reading-search-ignore]';
const characterLimit = 262144;
const matchLimit = 5000;

/** Match rendered text, never source syntax or UI chrome. An inline formatting
 * boundary is transparent; unrelated paragraphs, cells and explicit breaks are not. */
export function findReadingMatches(article: HTMLElement, query: string, caseSensitive: boolean) {
  const ranges: Range[] = [];
  let consumed = 0, truncated = false, value = '';
  let spans: { node: Text; start: number; end: number }[] = [];
  if (!query) return { ranges, truncated };
  function flush() {
    if (!value) return;
    const cursor = new SearchCursor(EditorText.of(value.split('\n')), query, 0, value.length, caseSensitive ? undefined : char => char.toLowerCase());
    let first = 0, last = 0;
    while (!cursor.next().done) {
      if (ranges.length === matchLimit) { truncated = true; break; }
      const { from, to } = cursor.value;
      while (spans[first]!.end <= from) first++;
      last = Math.max(first, last);
      while (spans[last]!.end < to) last++;
      const start = spans[first]!, end = spans[last]!;
      const range = article.ownerDocument.createRange();
      range.setStart(start.node, from - start.start); range.setEnd(end.node, to - end.start);
      ranges.push(range);
    }
    value = ''; spans = [];
  }
  function visit(node: Node) {
    if (truncated) return;
    if (node instanceof Text) {
      const part = node.data.slice(0, characterLimit - consumed);
      if (part) { spans.push({ node, start: value.length, end: value.length + part.length }); value += part; consumed += part.length; }
      if (part.length !== node.length) { flush(); truncated = true; }
    } else if (node instanceof Element && !node.matches(skip)) {
      const boundary = node.matches(block + ',br,hr');
      if (boundary) flush();
      for (const child of node.childNodes) visit(child);
      if (boundary) flush();
    }
  }
  visit(article); flush();
  return { ranges, truncated };
}
