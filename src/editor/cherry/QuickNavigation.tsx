import type { WritingEntry } from './writingFormats';
import { useMarkdownWorkbenchCommands } from './useMarkdownWorkbenchCommands';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import { Bookmark, List, LoaderCircle, Minus, MapPin } from 'lucide-react';
import { useStore } from 'zustand';
import { navigationHandler, trustedNavigationGrant, type NavigationResult } from '../../application/navigationHandler';
import { validMapping } from '../markdownDerived';
import type { NavigationEntry } from '../quickNavigation';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import { useQuickNavigation } from './useQuickNavigation';
import { MarkdownOutline } from './MarkdownOutline';
import { NavigationPanelHeader } from './NavigationPanelHeader';
import { quickNavigationBranches } from './quickNavigationBranches';
import { QuickNavigationBranchPreview } from './QuickNavigationBranchPreview';
import './quickNavigation.css';
import './quickNavigationBranches.css';

export function QuickNavigation({ model, openWritingEntry, closeOutline }: { model: CherryEditorPanelModel; openWritingEntry?: (entry: WritingEntry) => void; closeOutline(): void }) {
  const { store } = model, { active, entries, headings } = useQuickNavigation(model);
  const handler = navigationHandler(store);
  const version = useStore(store, s => `${s.session?.sessionId}/${s.session?.localVersion}/${s.session?.baseRevision}`);
  const [query, setQuery] = useState<{ version: string; result: NavigationResult } | null>(null);
  const result = query?.version === version ? query.result : null;
  const [message, setMessage] = useState('');
  useMarkdownWorkbenchCommands(model, entries, result, model.setNotice, openWritingEntry);
  const [hovered, setHovered] = useState<string | null>(null);
  const [navigationView, setNavigationView] = useState<'rail' | 'expanded' | 'bookmarks'>('rail');
  const expanded = navigationView !== 'rail', onlyBookmarks = navigationView === 'bookmarks' && !model.outlineOpen;
  const branches = useMemo(() => quickNavigationBranches(entries), [entries]);
  const branchRail = model.appearance.quickNavigationStyle === 'branch' && !expanded && !model.outlineOpen && branches.items.length > 0;
  const items = branchRail ? branches.items : entries;
  const activeBranch = branchRail && active !== null ? branches.items.filter(entry => entry.start <= Number(active)).at(-1)?.id : undefined;
  const activeItem = branchRail ? activeBranch : active;
  const [label, setLabel] = useState(''), [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<unknown>(null);
  const cardId = useId();
  const rail = useRef<HTMLElement>(null), closing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), request = useRef(0);
  const bookmarkToggle = useRef<HTMLButtonElement>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const focusCard = useRef(false);
  const previousView = useRef(navigationView);
  useLayoutEffect(() => {
    const previous = previousView.current;
    previousView.current = navigationView;
    if (previous === 'rail' || navigationView !== 'rail' || model.outlineOpen) return;
    const trigger = previous === 'bookmarks' ? bookmarkToggle.current
      : rail.current?.querySelector<HTMLButtonElement>('.quick-navigation-outline-toggle');
    trigger?.focus({ preventScroll: true });
  }, [navigationView, model.outlineOpen]);
  const floating = useFloating({ open: hovered !== null, placement: 'right-start', middleware: [offset(branchRail ? 0 : 6), flip(), shift({ padding: 8 })], whileElementsMounted: autoUpdate });
  const refresh = useCallback(() => {
    const id = ++request.current;
    // Publication can briefly disappear between parses or display modes. This is
    // a loading state, not a failed query to announce in the document.
    if (!handler.hasCurrentMapping()) { setQuery(null); return; }
    void handler.run({ action: 'query' }, () => trustedNavigationGrant(store)).then(value => { if (request.current === id) setQuery({ version, result: value }); });
  }, [handler, store, version]);
  useEffect(() => { refresh(); return handler.subscribe(refresh); }, [handler, refresh, version, entries]);
  useEffect(() => { setHovered(null); setRetry(null); setMessage(''); focusCard.current = false; }, [version]);
  useEffect(() => { setHovered(null); focusCard.current = false; }, [branchRail]);
  useEffect(() => {
    setHovered(null);
    if (model.outlineOpen) setNavigationView(view => view === 'bookmarks' ? 'rail' : view);
  }, [model.outlineOpen]);
  useEffect(() => () => { clearTimeout(closing.current); request.current++; }, []);
  const keep = () => clearTimeout(closing.current);
  const closeLater = () => { keep(); closing.current = setTimeout(() => setHovered(null), 200); };
  const bookmarks = result?.bookmarks ?? [], target = entries.find(e => e.id === hovered);
  const branch = branchRail && target ? branches.byId.get(target.id) : undefined;
  const saved = target && bookmarks.find(b => b.entryId === target.id);
  const session = store.getState().session;
  const valid = !model.analysisError && result?.state === 'ok' && result.snapshot?.sessionId === session?.sessionId &&
    result.snapshot?.localVersion === session?.localVersion && result.snapshot?.revision === session?.baseRevision;
  const mapped = session && validMapping(model.analysis, session.noteId, session.localVersion);
  const failure = model.analysisError || (mapped && result?.error?.message);
  const updating = !valid && !failure;
  const { setNotice } = model;
  useEffect(() => {
    if (!failure || !(model.appearance.quickNavigation || model.outlineOpen)) return;
    const notice = `快速导航不可用：${failure}`;
    setNotice(notice);
    return () => setNotice(current => current === notice ? '' : current);
  }, [failure, model.appearance.quickNavigation, model.outlineOpen, setNotice]);
  useLayoutEffect(() => {
    if (!focusCard.current || !valid || !target) return;
    focusCard.current = false;
    cardFirst()?.focus({ preventScroll: true });
  });
  const cardFirst = () => floating.refs.floating.current?.querySelector<HTMLButtonElement>('button[data-branch-child]')
    ?? floating.refs.floating.current?.querySelector<HTMLButtonElement>('button');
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
    else model.setNotice(failure ? `快速导航不可用：${failure}` : '目录正在更新，请稍后定位。');
  };
  const open = (entry: NavigationEntry, element: HTMLElement) => {
    keep(); floating.refs.setReference(element); setHovered(entry.id);
    setLabel(bookmarks.find(b => b.entryId === entry.id)?.bookmark.label ?? entry.text.slice(0, 100));
  };
  const hoveredIndex = items.findIndex(entry => entry.id === hovered);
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
  }, [activeItem, expanded, onlyBookmarks, model.outlineOpen]);
  const mutation = () => ({ operationId: crypto.randomUUID(), snapshot: result!.snapshot });
  const toggleBookmark = () => target && void operate(saved ? { action: 'delete', ...mutation(), id: saved.bookmark.id, expectedVersion: saved.bookmark.version }
    : { action: 'create', ...mutation(), id: crypto.randomUUID(), entryId: target.id, label });
  const nameEditor = saved && <label>书签名称<input aria-label="书签名称" value={label} maxLength={200} onChange={event => setLabel(event.target.value)} /><button disabled={busy || model.disabled || label === saved.bookmark.label}
    onClick={() => void operate({ action: 'update', ...mutation(), id: saved.bookmark.id, expectedVersion: saved.bookmark.version, label })}>保存名称</button></label>;
  const tabStop = items.find(entry => entry.id === focusedId)?.id ?? items.find(entry => entry.id === activeItem)?.id ?? items[0]?.id;
  const navigate = (event: KeyboardEvent<HTMLButtonElement>, entry: NavigationEntry) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      const first = hovered === entry.id && cardFirst();
      if (first) first.focus({ preventScroll: true });
      else { focusCard.current = true; open(entry, event.currentTarget); }
      return;
    }
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const list = event.currentTarget.parentElement!;
    const next = event.key === 'Home' ? list.firstElementChild : event.key === 'End' ? list.lastElementChild
      : event.key === 'ArrowUp' ? event.currentTarget.previousElementSibling : event.currentTarget.nextElementSibling;
    if (!(next instanceof HTMLButtonElement)) return;
    const item = next.getBoundingClientRect(), viewport = list.getBoundingClientRect();
    if (item.top < viewport.top) list.scrollTop += item.top - viewport.top;
    else if (item.bottom > viewport.bottom) list.scrollTop += item.bottom - viewport.bottom;
    next.focus({ preventScroll: true });
  };
  const closeBookmarks = () => setNavigationView('rail');
  const escape = (event: React.KeyboardEvent) => { if (event.key === 'Escape' || (event.key === 'ArrowLeft' && branch && event.currentTarget.closest('.quick-navigation-card'))) { event.preventDefault(); event.stopPropagation();
    if (event.currentTarget.closest('.quick-navigation-card')) {
      (floating.refs.domReference.current as HTMLElement | null)?.focus({ preventScroll: true });
      setHovered(null);
      return;
    }
    setHovered(null);
    if (model.outlineOpen) closeOutline();
    else if (onlyBookmarks) closeBookmarks();
    else if (expanded) setNavigationView('rail');
  } };
  if (!model.appearance.quickNavigation && !model.outlineOpen) return null;
  return <nav ref={rail} className="quick-navigation" aria-label="文档左侧快速导航" data-branch-rail={branchRail} data-expanded={expanded || model.outlineOpen} data-outline={model.outlineOpen} data-page={expanded || model.outlineOpen}
    style={{ '--quick-line-thickness': `${thickness}px`, '--quick-row-height': `${spacing}px` } as CSSProperties} onKeyDown={escape}>
    {!model.outlineOpen && !onlyBookmarks && navigationView !== 'expanded' && <div className="quick-navigation-tools">
    <button className="quick-navigation-outline-toggle" aria-label="展开文档目录" title="文档目录" aria-expanded={false} onClick={() => { model.setOutlineOpen(true); setHovered(null); }}><List size={16} /></button>
    <button ref={bookmarkToggle} aria-label="查看书签" title="查看书签" onClick={() => { setNavigationView('bookmarks'); model.setOutlineOpen(false); setHovered(null); }}><Bookmark size={16} /></button>
    </div>}
    {!model.outlineOpen && navigationView === 'expanded' && <NavigationPanelHeader title="段落列表" controlLabel="收起段落列表" open embedded toggle={() => setNavigationView('rail')} />}
    {!model.outlineOpen && !onlyBookmarks && !failure && (updating || !entries.length) && <p className="quick-navigation-state" role="status">
      {updating ? <LoaderCircle size={14} aria-hidden="true" /> : <Minus size={14} aria-hidden="true" />}
      <span>{updating ? '导航更新中…' : '没有可导航的标题或段落'}</span>
    </p>}
    {model.outlineOpen ? <MarkdownOutline embedded open entries={headings} active={headingActive} updating={updating} unavailable={!!failure} toggle={closeOutline}
      openParagraphs={model.appearance.quickNavigation ? () => { model.setOutlineOpen(false); setNavigationView('expanded'); } : undefined}
      jump={entry => { setHovered(null); locate(String(entry.start)); }} /> : onlyBookmarks ? <aside className="markdown-outline quick-bookmarks" data-expanded="true" data-embedded="true" aria-label="书签面板">
      <NavigationPanelHeader title="书签" controlLabel="收起书签" open embedded toggle={closeBookmarks} />
      <nav aria-label="当前文档书签" aria-busy={updating}><div className="quick-navigation-items quick-bookmarks-list">
      {bookmarks.map(({ bookmark, entryId }) => <div className="quick-bookmark-row" key={bookmark.id}>
        <button disabled={!valid || !entryId} aria-label={`定位书签：${bookmark.label}`} onClick={() => entryId && locate(entryId)}><Bookmark size={14} /><span>{bookmark.label || '书签'}{!entryId && ' · 位置已失效/需重新定位'}</span></button>
        {!entryId && <button disabled={!valid || !active || busy} onClick={() => void operate({ action: 'update', ...mutation(), id: bookmark.id, expectedVersion: bookmark.version, label: bookmark.label, entryId: active! })}>绑定当前段落</button>}
        <button disabled={!valid || busy} aria-label={`删除书签：${bookmark.label}`} onClick={() => void operate({ action: 'delete', ...mutation(), id: bookmark.id, expectedVersion: bookmark.version })}>删除</button>
      </div>)}
      {!bookmarks.length && !failure && <p role="status">{updating ? '书签加载中…' : '暂无书签'}</p>}
      </div></nav>
    </aside> : <div className="quick-navigation-items" role="group" aria-label={branchRail ? '文档章节（上下方向键移动，向右键进入分支）' : '标题和段落（上下方向键移动，向右键打开摘要）'} aria-busy={updating}
      onScroll={event => { if (!event.currentTarget.contains(document.activeElement)) setHovered(null); }} onMouseEnter={keep} onMouseLeave={closeLater} onBlur={closeLater}>
      {items.map((entry, index) => {
        const node = branchRail ? branches.byId.get(entry.id) : undefined;
        const level = node?.level ?? 0, indent = level * 3, length = 19 - level * 2;
        const child = !!branch && node?.parent === branch;
        return <button key={entry.id} data-quick-id={entry.id} data-kind={entry.type} data-preview={hovered === entry.id}
        data-branch-chapter={node?.chapter || undefined} data-branch-child={child || undefined}
        style={node ? { '--branch-indent': `${indent}px`, '--branch-length': `${length}px`, '--quick-stretch': hovered === entry.id ? (25 - indent) / length : 1 } as CSSProperties
          : { '--quick-proximity': hoveredIndex < 0 ? 0 : Math.max(0, 1 - Math.abs(index - hoveredIndex) / 4),
            '--quick-stretch': hoveredIndex < 0 ? 1 : [26 / 12, 22 / 12, 18 / 12, 15 / 12][Math.abs(index - hoveredIndex)] ?? 1 } as CSSProperties}
        aria-haspopup="dialog" aria-expanded={hovered === entry.id} aria-controls={hovered === entry.id ? cardId : undefined}
        aria-label={`定位${entry.type === 'heading' ? '标题' : '段落'}：${entry.type === 'heading' ? entry.sectionPath : entry.text}`} aria-current={activeItem === entry.id ? 'location' : undefined}
        tabIndex={tabStop === entry.id ? 0 : -1} disabled={!valid} onMouseDown={event => event.preventDefault()}
        onFocus={event => { setFocusedId(entry.id); open(entry, event.currentTarget); }}
        onMouseEnter={branchRail ? undefined : event => open(entry, event.currentTarget)}
        onPointerEnter={branchRail ? event => { if (event.pointerType === 'mouse' && !floating.refs.floating.current?.contains(document.activeElement)) open(entry, event.currentTarget); } : undefined}
        onClick={event => {
          const pointer = (event.nativeEvent as PointerEvent).pointerType;
          if (branchRail && (pointer === 'touch' || pointer === 'pen')) open(entry, event.currentTarget);
          else { if (branchRail) setHovered(null); locate(entry.id); }
        }}
        onKeyDown={event => navigate(event, entry)}>
        <i aria-hidden="true" />{bookmarks.some(b => b.entryId === entry.id) && <Bookmark size={12} aria-label="已加书签" />}<span>{entry.text}</span>
      </button>; })}
    </div>}
    {message && !target && <p className="quick-navigation-status" role="status">{message}</p>}
    {retry !== null && <button disabled={busy} onClick={() => void operate(retry)}>重试原书签操作</button>}
    {target && valid && createPortal(<aside id={cardId} ref={floating.refs.setFloating} style={floating.floatingStyles} className="quick-navigation-card" data-branch-card={!!branch} role="dialog" aria-label={branch ? '章节分支' : '段落摘要'}
      onMouseEnter={keep} onMouseLeave={closeLater} onFocus={keep} onBlur={closeLater} onKeyDown={escape}>
      {branch ? <QuickNavigationBranchPreview key={target.id} branch={branch} saved={!!saved} disabled={busy || model.disabled}
        toggleBookmark={toggleBookmark} nameEditor={nameEditor} jump={id => {
          if (floating.refs.floating.current?.contains(document.activeElement)) (floating.refs.domReference.current as HTMLElement | null)?.focus({ preventScroll: true });
          setHovered(null); locate(id);
        }} /> : <>
        <small className="quick-navigation-section">{target.sectionPath}</small>{target.type !== 'heading' && <p>{target.text}</p>}
        <span>{saved ? '已加书签' : '未加书签'} · {result.snapshot!.localVersion === store.getState().session?.committedVersion ? '已保存正文' : '当前草稿'}</span>
        <div><button onMouseDown={event => event.preventDefault()} onClick={() => locate(target.id)}><MapPin size={14} />定位此处</button>
          <button disabled={busy || model.disabled} onMouseDown={event => event.preventDefault()} onClick={toggleBookmark}><Bookmark size={14} />{saved ? '取消书签' : '添加书签'}</button></div>
        {nameEditor}
      </>}
      {branch ? <p role="status" className="sr-only">{message}</p> : message && <p role="status">{message}</p>}
    </aside>, document.body)}
  </nav>;
}
