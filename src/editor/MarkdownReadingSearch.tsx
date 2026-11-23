import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { VectorButton } from '../ui/VectorButton';
import { revealPreviewTarget } from './previewDisclosureTarget';
import { revealCodeMatch } from './previewCodeMatch';
import { findReadingMatches } from './findReadingMatches';
import './markdownReadingSearch.css';

const emptyRanges: Range[] = [];
const allName = 'mosaic-reading-matches', activeName = 'mosaic-reading-current';

export function MarkdownReadingSearch({ request, pane, close }: { request: number; pane: RefObject<HTMLDivElement | null>; close(): void }) {
  const field = useRef<HTMLInputElement>(null), composing = useRef(false);
  const [query, setQuery] = useState(''), [sensitive, setSensitive] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof findReadingMatches>>({ ranges: [], truncated: false });
  const [index, setIndex] = useState(0);
  const supported = typeof CSS !== 'undefined' && !!CSS.highlights && typeof Highlight !== 'undefined';
  useLayoutEffect(() => { field.current?.focus(); field.current?.select(); }, [request]);
  useEffect(() => {
    const target = pane.current;
    if (!supported || !target || !query) return;
    const update = () => {
      const article = target.querySelector<HTMLElement>('.markdown-preview-body');
      setResult(article ? findReadingMatches(article, query, sensitive) : { ranges: [], truncated: false });
      setIndex(0);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(target, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [pane, query, sensitive, supported]);
  const ranges = query ? result.ranges : emptyRanges;
  const selected = ranges.length ? ((index % ranges.length) + ranges.length) % ranges.length : 0;
  useLayoutEffect(() => {
    if (!supported || !ranges.length) return;
    const highlights = new Highlight(...ranges);
    CSS.highlights.set(allName, highlights);
    return () => { if (CSS.highlights.get(allName) === highlights) CSS.highlights.delete(allName); };
  }, [ranges, supported]);
  useLayoutEffect(() => {
    const range = ranges[selected], target = pane.current;
    if (!supported || !range || !target?.contains(range.startContainer)) return;
    const highlight = new Highlight(range);
    highlight.priority = 1; CSS.highlights.set(activeName, highlight);
    const scrollToMatch = () => {
      if (!target.contains(range.startContainer)) return;
      const bounds = range.getBoundingClientRect(), viewport = target.getBoundingClientRect();
      if (bounds.top < viewport.top || bounds.bottom > viewport.bottom) target.scrollTop += bounds.top - viewport.top - target.clientHeight / 3;
      const scrollBox = range.startContainer.parentElement?.closest('pre,.preview-table');
      if (scrollBox instanceof HTMLElement && scrollBox.scrollWidth > scrollBox.clientWidth) {
        const box = scrollBox.getBoundingClientRect();
        if (bounds.left < box.left || bounds.right > box.right) scrollBox.scrollLeft += bounds.left - box.left - 12;
      }
    };
    revealPreviewTarget(range.startContainer.parentElement);
    // Let React open any clipped code range before measuring its scroll target.
    const frame = revealCodeMatch(range) ? requestAnimationFrame(scrollToMatch) : null;
    if (frame === null) scrollToMatch();
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      if (CSS.highlights.get(activeName) === highlight) CSS.highlights.delete(activeName);
    };
  }, [ranges, selected, index, pane, supported]);
  const step = (direction: number) => { if (!composing.current && ranges.length) setIndex(value => value + direction); };
  const dismiss = () => { if (!composing.current) { close(); pane.current?.focus({ preventScroll: true }); } };
  return <div className="markdown-reading-find" role="search" aria-label="阅读查找" onKeyDown={event => {
    if (event.nativeEvent.isComposing || event.keyCode === 229 || composing.current) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); }
    if (event.key === 'Enter' && event.target === field.current) { event.preventDefault(); step(event.shiftKey ? -1 : 1); }
  }}>
    <input ref={field} aria-label="查找阅读正文" placeholder="查找阅读正文" maxLength={256} disabled={!supported}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={event => { composing.current = false; setQuery(event.currentTarget.value); }}
      onChange={event => { if (!composing.current) setQuery(event.currentTarget.value); }} />
    <VectorButton type="button" aria-label="区分大小写" aria-pressed={sensitive} disabled={!supported} onClick={() => setSensitive(!sensitive)}>Aa</VectorButton>
    <span role="status">{!supported ? '当前环境不支持阅读高亮' : !query ? '输入文本查找' : `${ranges.length ? selected + 1 : 0} / ${ranges.length}${result.truncated ? '（部分正文）' : ''}`}</span>
    <VectorButton type="button" aria-label="上一个匹配" disabled={!ranges.length} onClick={() => step(-1)}><ChevronUp size={16} /></VectorButton>
    <VectorButton type="button" aria-label="下一个匹配" disabled={!ranges.length} onClick={() => step(1)}><ChevronDown size={16} /></VectorButton>
    <VectorButton type="button" aria-label="关闭阅读查找" onClick={dismiss}><X size={16} /></VectorButton>
  </div>;
}
