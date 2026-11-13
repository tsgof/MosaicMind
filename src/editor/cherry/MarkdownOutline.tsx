import { useEffect, useRef, type CSSProperties } from 'react';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import type { OutlineEntry } from '../markdownDerived';
import './markdownOutline.css';

/** A view of parsed headings; opening, following and collapsing never writes Markdown. */
export function MarkdownOutline({ open, entries, active, updating, toggle, jump }: {
  open: boolean; entries: readonly OutlineEntry[]; active: string | null; updating: boolean;
  toggle(): void; jump(entry: OutlineEntry): void;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !list.current) return;
    const current = list.current.querySelector<HTMLElement>('[aria-current="location"]');
    if (!current) return;
    const bounds = list.current.getBoundingClientRect(), target = current.getBoundingClientRect();
    if (target.top < bounds.top) list.current.scrollTop += target.top - bounds.top;
    else if (target.bottom > bounds.bottom) list.current.scrollTop += target.bottom - bounds.bottom;
  }, [active, open]);
  return <aside className="markdown-outline" data-expanded={open} aria-label="目录面板">
    <div className="markdown-outline-header">
      {open && <span>目录</span>}
      <button type="button" aria-label={open ? '收起文档目录' : '展开文档目录'} title={open ? '收起目录' : '展开目录'} aria-expanded={open}
        onMouseDown={event => event.preventDefault()} onClick={toggle}>{open ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}</button>
    </div>
    {open && <nav aria-label="当前文档目录" aria-busy={updating}>
      <div ref={list} className="markdown-outline-list">
        {!entries.length ? <p role="status">{updating ? '目录正在更新或预览不可用，暂不能定位。' : '正文没有标题。'}</p> : entries.map(entry =>
          <button type="button" key={entry.key} data-outline-key={entry.key} aria-current={active === entry.key ? 'location' : undefined}
            style={{ '--outline-depth': entry.depth - 1 } as CSSProperties} onMouseDown={event => event.preventDefault()} onClick={() => jump(entry)}>{entry.text}</button>)}
      </div>
      {updating && entries.length > 0 && <span className="markdown-outline-updating" role="status">目录正在更新…</span>}
    </nav>}
  </aside>;
}
