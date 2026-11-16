import { VectorCopy } from '../../ui/VectorCopy';
import { VectorButton } from '../../ui/VectorButton';
import { useEffect, useRef, type CSSProperties } from 'react';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import type { OutlineEntry } from '../markdownDerived';
import './markdownOutline.css';

/** A view of parsed headings; opening, following and collapsing never writes Markdown. */
export function MarkdownOutline({
  open,
  entries,
  active,
  updating,
  toggle,
  jump,
  embedded = false,
}: {
  open: boolean;
  entries: readonly OutlineEntry[];
  active: string | null;
  updating: boolean;
  toggle(): void;
  jump(entry: OutlineEntry): void;
  embedded?: boolean;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !list.current) return;
    const current = list.current.querySelector<HTMLElement>('[aria-current="location"]');
    if (!current) return;
    const bounds = list.current.getBoundingClientRect(),
      target = current.getBoundingClientRect();
    if (target.top < bounds.top) list.current.scrollTop += target.top - bounds.top;
    else if (target.bottom > bounds.bottom) list.current.scrollTop += target.bottom - bounds.bottom;
  }, [active, open]);
  return (
    <aside className="markdown-outline" data-expanded={open} data-embedded={embedded} aria-label="目录面板">
      <VectorCopy as="div" className="markdown-outline-header">
        {open && <VectorCopy as="span">目录</VectorCopy>}
        <VectorButton
          type="button"
          aria-label={open ? '收起文档目录' : '展开文档目录'}
          title={open ? '收起目录' : '展开目录'}
          aria-expanded={open}
          onMouseDown={(event) => event.preventDefault()}
          onClick={toggle}
        >
          {open !== embedded ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
        </VectorButton>
      </VectorCopy>
      {open && (
        <nav aria-label="当前文档目录" aria-busy={updating}>
          <VectorCopy as="div" ref={list} className="markdown-outline-list">
            {!entries.length ? (
              <VectorCopy as="p" role="status">
                {updating ? '目录正在更新或预览不可用，暂不能定位。' : '正文没有标题。'}
              </VectorCopy>
            ) : (
              entries.map((entry) => (
                <VectorButton
                  type="button"
                  key={entry.key}
                  data-outline-key={entry.key}
                  aria-current={active === entry.key ? 'location' : undefined}
                  style={{ '--outline-depth': entry.depth - 1 } as CSSProperties}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => jump(entry)}
                >
                  {entry.text}
                </VectorButton>
              ))
            )}
          </VectorCopy>
          {updating && entries.length > 0 && (
            <VectorCopy as="span" className="markdown-outline-updating" role="status">
              目录正在更新…
            </VectorCopy>
          )}
        </nav>
      )}
    </aside>
  );
}
