import type { WritingEntry } from './writingFormats';
import { useMarkdownWorkbenchCommands } from './useMarkdownWorkbenchCommands';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import { Bookmark, List, PanelLeftClose, PanelLeftOpen, MapPin } from 'lucide-react';
import { useStore } from 'zustand';
import { navigationHandler, trustedNavigationGrant, type NavigationResult } from '../../application/navigationHandler';
import type { NavigationEntry } from '../quickNavigation';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import { useQuickNavigation } from './useQuickNavigation';
import { MarkdownOutline } from './MarkdownOutline';
import { NavigationPanelHeader } from './NavigationPanelHeader';
import './quickNavigation.css';

export function QuickNavigation({ model, openWritingEntry, settingsTrigger }: { model: CherryEditorPanelModel; openWritingEntry?: (entry: WritingEntry) => void; settingsTrigger: RefObject<HTMLButtonElement | null> }) {
  const { store } = model, { active, entries, headings } = useQuickNavigation(model);
  const handler = navigationHandler(store);
  const version = useStore(store, s => `${s.session?.sessionId}/${s.session?.localVersion}/${s.session?.baseRevision}`);
  const [result, setResult] = useState<NavigationResult | null>(null), [message, setMessage] = useState('');
  useMarkdownWorkbenchCommands(model, entries, result, model.setNotice, openWritingEntry);
  const [hovered, setHovered] = useState<string | null>(null);
  const [navigationView, setNavigationView] = useState<'rail' | 'expanded' | 'bookmarks'>('rail');
  const expanded = navigationView !== 'rail', onlyBookmarks = navigationView === 'bookmarks' && !model.outlineOpen;
  const [label, setLabel] = useState(''), [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<unknown>(null);
  const cardId = useId();
  const rail = useRef<HTMLElement>(null), closing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), request = useRef(0);
  const bookmarkToggle = useRef<HTMLButtonElement>(null);
  const restoreOutlineFocus = useRef(false);
  useLayoutEffect(() => {
    if (model.outlineOpen || !restoreOutlineFocus.current) return;
    restoreOutlineFocus.current = false;
    const trigger = rail.current?.querySelector<HTMLButtonElement>('.quick-navigation-outline-toggle');
    (trigger?.getClientRects().length ? trigger : rail.current?.querySelector<HTMLButtonElement>('.quick-navigation-entry') ?? settingsTrigger.current)?.focus({ preventScroll: true });
  }, [model.outlineOpen, settingsTrigger]);
  const previousView = useRef(navigationView);
  useLayoutEffect(() => {
    const leavingBookmarks = previousView.current === 'bookmarks' && navigationView === 'rail';
    previousView.current = navigationView;
    if (!leavingBookmarks || model.outlineOpen) return;
    const trigger = bookmarkToggle.current;
    (trigger?.getClientRects().length ? trigger : rail.current?.querySelector<HTMLElement>('.quick-navigation-entry'))?.focus({ preventScroll: true });
  }, [navigationView, model.outlineOpen]);
  const floating = useFloating({ open: hovered !== null, placement: 'right-start', middleware: [offset(6), flip(), shift({ padding: 8 })], whileElementsMounted: autoUpdate });
  const refresh = useCallback(() => {
    const id = ++request.current;
    void handler.run({ action: 'query' }, () => trustedNavigationGrant(store)).then(value => { if (request.current === id) setResult(value); });
  }, [handler, store]);
  useEffect(() => { refresh(); return handler.subscribe(refresh); }, [handler, refresh, version, entries]);
  useEffect(() => { setHovered(null); setRetry(null); setMessage(''); }, [version]);
  useEffect(() => { setHovered(null); if (model.outlineOpen) setNavigationView('rail'); }, [model.outlineOpen]);
  useEffect(() => () => { clearTimeout(closing.current); request.current++; }, []);
  const keep = () => clearTimeout(closing.current);
  const closeLater = () => { keep(); closing.current = setTimeout(() => setHovered(null), 200); };
  const bookmarks = result?.bookmarks ?? [], target = entries.find(e => e.id === hovered);
  const saved = target && bookmarks.find(b => b.entryId === target.id);
  const valid = result?.state === 'ok' && result.snapshot?.localVersion === store.getState().session?.localVersion;
  const operate = async (input: unknown) => {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      const value = await handler.run(input, () => trustedNavigationGrant(store));
      setMessage(value.error ? '' : value.state === 'located' ? '已定位' : '书签已保存');
      if (value.error) model.setNotice(value.error.message);
      if (value.state === 'unknown') setNavigationView(view => view === 'rail' ? 'expanded' : view);
      setRetry(value.state === 'unknown' ? input : null);
      if (value.state === 'committed') refresh();
    } finally { setBusy(false); }
  };
  const locate = (entryId: string) => {
    if (valid) void operate({ action: 'locate', snapshot: result.snapshot, entryId });
    else model.setNotice('目录正在更新，请稍后定位。');
  };
  const open = (entry: NavigationEntry, element: HTMLElement) => {
    keep(); floating.refs.setReference(element); setHovered(entry.id);
    setLabel(bookmarks.find(b => b.entryId === entry.id)?.bookmark.label ?? entry.text.slice(0, 100));
  };
  const hoveredIndex = entries.findIndex(entry => entry.id === hovered);
  const thickness = Math.max(1.25, Math.min(2.75, 3 - Math.log2(Math.max(1, entries.length)) * .25));
  const spacing = Math.max(10, Math.min(22, 22 - Math.log2(Math.max(1, entries.length)) * 1.75));
  const headingActive = headings.filter(entry => active !== null && entry.start <= Number(active)).at(-1)?.key ?? null;
  useEffect(() => {
    if (onlyBookmarks || model.outlineOpen) return;
    const current = rail.current?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!current) return;
    const list = current.parentElement!;
    const item = current.getBoundingClientRect(), viewport = list.getBoundingClientRect();
    if (item.top < viewport.top) list.scrollTop += item.top - viewport.top;
    else if (item.bottom > viewport.bottom) list.scrollTop += item.bottom - viewport.bottom;
  }, [active, expanded, onlyBookmarks, model.outlineOpen]);
  const mutation = () => ({ operationId: crypto.randomUUID(), snapshot: result!.snapshot });
  const closeBookmarks = () => setNavigationView('rail');
  const escape = (event: React.KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation();
    if (event.currentTarget.closest('.quick-navigation-card')) (floating.refs.domReference.current as HTMLElement | null)?.focus({ preventScroll: true });
    setHovered(null); if (onlyBookmarks) closeBookmarks(); else setNavigationView('rail'); model.setOutlineOpen(false); } };
  if (!model.appearance.quickNavigation && !model.outlineOpen) return null;
  return <nav ref={rail} className="quick-navigation" aria-label="文档左侧快速导航" data-expanded={expanded || model.outlineOpen} data-outline={model.outlineOpen} data-page={model.outlineOpen || onlyBookmarks}
    style={{ '--quick-line-thickness': `${thickness}px`, '--quick-row-height': `${spacing}px` } as CSSProperties} onKeyDown={escape}>
    {!model.outlineOpen && !onlyBookmarks && <div className="quick-navigation-tools">
    <button className="quick-navigation-entry" aria-label="展开快速导航" title={expanded ? '收起快速导航' : '展开快速导航'} aria-expanded={expanded} onClick={() => { setNavigationView(expanded ? 'rail' : 'expanded'); }}>{expanded ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}</button>
    <button className="quick-navigation-outline-toggle" aria-label="展开文档目录" title="文档目录" aria-expanded={false} onClick={() => { model.setOutlineOpen(true); setHovered(null); }}><List size={16} /></button>
    <button ref={bookmarkToggle} aria-label="查看书签" title="查看书签" onClick={() => { setNavigationView('bookmarks'); model.setOutlineOpen(false); setHovered(null); }}><Bookmark size={16} /></button>
    </div>}
    {model.outlineOpen ? <MarkdownOutline embedded open entries={headings} active={headingActive} updating={!valid} toggle={() => { restoreOutlineFocus.current = true; model.setOutlineOpen(false); setNavigationView('rail'); }}
      jump={entry => { setHovered(null); locate(String(entry.start)); }} /> : onlyBookmarks ? <aside className="markdown-outline quick-bookmarks" data-expanded="true" data-embedded="true" aria-label="书签面板">
      <NavigationPanelHeader title="书签" controlLabel="收起书签" open embedded toggle={closeBookmarks} />
      <nav aria-label="当前文档书签" aria-busy={!valid}><div className="quick-navigation-items quick-bookmarks-list">
      {bookmarks.map(({ bookmark, entryId }) => <div className="quick-bookmark-row" key={bookmark.id}>
        <button disabled={!valid || !entryId} aria-label={`定位书签：${bookmark.label}`} onClick={() => entryId && locate(entryId)}><Bookmark size={14} /><span>{bookmark.label || '书签'}{!entryId && ' · 位置已失效/需重新定位'}</span></button>
        {!entryId && <button disabled={!valid || !active || busy} onClick={() => void operate({ action: 'update', ...mutation(), id: bookmark.id, expectedVersion: bookmark.version, label: bookmark.label, entryId: active! })}>绑定当前段落</button>}
        <button disabled={!valid || busy} aria-label={`删除书签：${bookmark.label}`} onClick={() => void operate({ action: 'delete', ...mutation(), id: bookmark.id, expectedVersion: bookmark.version })}>删除</button>
      </div>)}
      {!bookmarks.length && <p role="status">暂无书签</p>}
      </div></nav>
    </aside> : <div className="quick-navigation-items" onScroll={() => setHovered(null)} onMouseEnter={keep} onMouseLeave={closeLater} onBlur={closeLater}>
      {entries.map((entry, index) => <button key={entry.id} data-quick-id={entry.id} data-kind={entry.type} data-preview={hovered === entry.id}
        style={{ '--quick-proximity': hoveredIndex < 0 ? 0 : Math.max(0, 1 - Math.abs(index - hoveredIndex) / 4),
          '--quick-stretch': hoveredIndex < 0 ? 1 : [26 / 12, 22 / 12, 18 / 12, 15 / 12][Math.abs(index - hoveredIndex)] ?? 1 } as CSSProperties}
        aria-haspopup="dialog" aria-expanded={hovered === entry.id} aria-controls={hovered === entry.id ? cardId : undefined}
        aria-label={`定位${entry.type === 'heading' ? '标题' : '段落'}：${entry.type === 'heading' ? entry.sectionPath : entry.text}`} aria-current={active === entry.id ? 'location' : undefined}
        disabled={!valid} onMouseDown={event => event.preventDefault()} onFocus={event => open(entry, event.currentTarget)} onMouseEnter={event => open(entry, event.currentTarget)} onClick={() => locate(entry.id)}
        onKeyDown={event => { if (event.key === 'ArrowRight') { event.preventDefault(); floating.refs.floating.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true }); } }}>
        <i aria-hidden="true" />{bookmarks.some(b => b.entryId === entry.id) && <Bookmark size={12} aria-label="已加书签" />}<span>{entry.text}</span>
      </button>)}
      {!entries.length && <p>没有可导航的标题或段落</p>}
    </div>}
    {(!valid || message) && <p className="quick-navigation-status" role="status">{message || '导航更新中'}</p>}
    {retry !== null && <button disabled={busy} onClick={() => void operate(retry)}>重试原书签操作</button>}
    {target && valid && createPortal(<aside id={cardId} ref={floating.refs.setFloating} style={floating.floatingStyles} className="quick-navigation-card" role="dialog" aria-label="段落摘要"
      onMouseEnter={keep} onMouseLeave={closeLater} onFocus={keep} onBlur={closeLater} onKeyDown={escape}>
      <small className="quick-navigation-section">{target.sectionPath}</small>{target.type !== 'heading' && <p>{target.text}</p>}<span>{saved ? '已加书签' : '未加书签'} · {result.snapshot!.localVersion === store.getState().session?.committedVersion ? '已保存正文' : '当前草稿'}</span>
      <div><button onMouseDown={event => event.preventDefault()} onClick={() => locate(target.id)}><MapPin size={14} />定位此处</button>
        <button disabled={busy || model.disabled} onMouseDown={event => event.preventDefault()} onClick={() => void operate(saved ? { action: 'delete', ...mutation(), id: saved.bookmark.id, expectedVersion: saved.bookmark.version }
          : { action: 'create', ...mutation(), id: crypto.randomUUID(), entryId: target.id, label })}><Bookmark size={14} />{saved ? '取消书签' : '添加书签'}</button></div>
      {saved && <label>书签名称<input aria-label="书签名称" value={label} maxLength={200} onChange={event => setLabel(event.target.value)} /><button disabled={busy || model.disabled || label === saved.bookmark.label}
        onClick={() => void operate({ action: 'update', ...mutation(), id: saved.bookmark.id, expectedVersion: saved.bookmark.version, label })}>保存名称</button></label>}
      {message && <p role="status">{message}</p>}
    </aside>, document.body)}
  </nav>;
}
