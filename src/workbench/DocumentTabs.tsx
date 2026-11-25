import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { List, X } from 'lucide-react';
import { displayTitle } from '../domain/notes';
import type { WorkspaceStore } from '../state/workspace';
import { documentTabState } from './documentTabState';
import './documentTabs.css';

export function DocumentTabs({ store, visible }: { store: WorkspaceStore; visible: boolean }) {
  const state = useStore(store, useShallow(s => ({ active: s.active, title: s.draft?.title, mode: s.editorMode, projectId: s.projectId, tabs: s.documentTabs,
    saveStatus: s.saveStatus, saveProblem: s.saveProblem, editorInvalid: s.editorInvalid, recoveryHold: s.recoveryHold, organizations: s.organizations, folders: s.folders })));
  const activeId = state.active?.id;
  const items = state.tabs.filter(tab => (tab.note.projectId ?? null) === (state.active ? state.active.projectId ?? null : state.projectId))
    .map(tab => {
      const isActive = tab.note.id === activeId;
      return { id: tab.note.id, title: displayTitle(isActive ? state.title ?? tab.note.title : tab.note.title),
        ...documentTabState(isActive && state.active ? { ...tab, note: state.active, mode: state.mode } : tab, isActive ? state : undefined) };
    });
  const [slots, setSlots] = useState(1);
  const [focused, setFocused] = useState<string>();
  const [feedback, setFeedback] = useState('');
  const [highlight, setHighlight] = useState({ x: 0, width: 0 });
  const [open, setOpen] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const switcher = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const recent = useRef<string | undefined>(undefined);
  const latest = useRef(activeId);
  const hasTabs = items.length > 0;
  const activeIndex = items.findIndex(item => item.id === activeId);
  const start = Math.max(0, activeIndex - slots + 1);
  const shown = items.slice(start, start + slots);
  const currentFocus = shown.some(item => item.id === focused) ? focused : activeId ?? shown[0]?.id;
  const target = (id: string) => document.getElementById(`document-tab-${id}`);
  useLayoutEffect(() => {
    const node = rail.current;
    if (!visible || !node) return;
    const sync = () => setSlots(Math.max(1, Math.floor((node.clientWidth + 3) / 133)));
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasTabs, visible]);
  useLayoutEffect(() => {
    const node = rail.current;
    if (!node || !visible) return;
    const sync = () => {
      const selected = node.querySelector<HTMLElement>('[data-current="true"]');
      if (!selected) return;
      const x = selected.offsetLeft, width = selected.offsetWidth;
      setHighlight(previous => previous.x === x && previous.width === width ? previous : { x, width });
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => observer.disconnect();
  }, [activeId, slots, state.tabs, visible]);
  useLayoutEffect(() => {
    if (latest.current !== activeId) { recent.current = latest.current; latest.current = activeId; }
  }, [activeId]);
  const activate = async (id: string, returnFocus = false) => {
    const next = store.getState();
    if (next.session?.composing || next.busy || next.closing) { setFeedback('请结束候选输入或等待当前操作完成。'); return; }
    setFeedback('');
    await next.openNote(id);
    const now = store.getState();
    if (now.active?.id !== id) { setFeedback(now.error ?? '未能切换文档，当前文档仍保持打开。'); return; }
    setOpen(false);
    if (returnFocus) requestAnimationFrame(() => target(id)?.focus({ preventScroll: true }));
  };
  useEffect(() => {
    if (!visible || !activeId) return;
    const keydown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || !event.ctrlKey || event.altKey || event.key !== 'Tab' || event.isComposing || event.keyCode === 229 ||
          (event.target instanceof HTMLElement && event.target.closest('dialog[open],[role="dialog"],[role="menu"]'))) return;
      const state = store.getState();
      if (state.session?.composing) return;
      const ids = state.documentTabs.filter(tab => (tab.note.projectId ?? null) === (state.active?.projectId ?? null)).map(tab => tab.note.id);
      if (ids.length < 2) return;
      const step = event.shiftKey ? -1 : 1;
      const other = recent.current;
      const id = !event.shiftKey && other && other !== activeId && ids.includes(other) ? other : ids[(ids.indexOf(activeId) + step + ids.length) % ids.length];
      if (id) { event.preventDefault(); void activate(id, true); }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });
  useLayoutEffect(() => { if (open) (popup.current?.querySelector<HTMLButtonElement>('[aria-current="true"]') ?? popup.current?.querySelector<HTMLButtonElement>('button'))?.focus(); }, [open]);
  const close = async (id: string) => {
    setFeedback('');
    if (!await store.getState().closeDocumentTab(id)) {
      setFeedback(store.getState().error ?? '请结束候选输入或等待当前操作完成后再关闭。'); return;
    }
    const next = store.getState().active?.id;
    requestAnimationFrame(() => next ? target(next)?.focus({ preventScroll: true }) : document.getElementById('file-menu-trigger')?.focus());
  };
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number, id: string) => {
    if (event.nativeEvent.isComposing || store.getState().session?.composing) return;
    if (event.key === 'Delete') { event.preventDefault(); void close(id); return; }
    const at = event.key === 'Home' ? 0 : event.key === 'End' ? shown.length - 1 : event.key === 'ArrowLeft' ? (index + shown.length - 1) % shown.length : event.key === 'ArrowRight' ? (index + 1) % shown.length : -1;
    if (at < 0) return;
    event.preventDefault();
    const next = shown[at];
    if (next) { setFocused(next.id); target(next.id)?.focus(); }
  };
  if (!visible || !items.length) return null;
  const locationName = (id: string) => {
    const parts: string[] = [], seen = new Set<string>();
    for (let key = state.organizations[id]?.folderId; key && !seen.has(key);) {
      seen.add(key);
      const folder = state.folders.find(value => value.id === key);
      if (!folder) break;
      parts.unshift(folder.name); key = folder.parentId;
    }
    return parts.join(' / ') || '未归档';
  };
  const duplicates = (title: string) => items.filter(tab => tab.title === title).length > 1;
  return <div className="document-tabs" onMouseDownCapture={event => {
    if (store.getState().session?.composing) event.preventDefault();
  }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }} onKeyDown={event => {
    if (event.key === 'Escape' && open && !event.nativeEvent.isComposing) { event.stopPropagation(); setOpen(false); switcher.current?.focus(); }
  }}>
    <div ref={rail} className="document-tab-rail" role="tablist" aria-label="已打开文档">
      <span className="document-tab-light" aria-hidden="true" style={{ width: activeId ? highlight.width : 0, transform: `translateX(${highlight.x}px)` }} />
      {shown.map(({ id, title, Icon, tone, detail }, index) => {
        const selected = activeId === id;
        const full = `${title}，${detail}${duplicates(title) ? '，' + locationName(id) : ''}`;
        return <div className="document-tab" key={id} data-current={selected}>
          <button type="button" role="tab" aria-selected={selected} aria-controls={selected ? 'active-document-panel' : undefined}
            id={`document-tab-${id}`} tabIndex={currentFocus === id ? 0 : -1} className="document-tab-select" data-tab-id={id} data-document-title={selected ? true : undefined}
            title={full} aria-label={full} onFocus={() => setFocused(id)} onClick={() => void activate(id, true)} onKeyDown={event => move(event, index, id)}>
            <Icon size={16} className="document-tab-icon" data-tone={tone} aria-hidden="true" /><span>{title}</span>
          </button>
          <button type="button" className="document-tab-close" aria-label={`关闭${title}`} title={`关闭${title}`} tabIndex={-1} onClick={() => void close(id)}><X size={14} aria-hidden="true" /></button>
        </div>;
      })}
    </div>
    <div className="document-tab-menu">
      <button type="button" ref={switcher} className="document-tab-menu-toggle" aria-label={`全部已打开文档，${items.length} 篇`} aria-expanded={open} aria-controls="document-tab-menu-items" onClick={() => setOpen(!open)}><List size={16} aria-hidden="true" /><span>{items.length}</span></button>
      {open && <div ref={popup} id="document-tab-menu-items" className="document-tab-menu-items" role="group" aria-label="全部已打开文档及状态">
        {items.map(({ id, title, Icon, tone, detail }) => <div className="document-tab-menu-row" key={id}>
          <button type="button" className="document-tab-menu-select" aria-current={id === activeId || undefined} onClick={() => void activate(id, true)}><Icon size={16} className="document-tab-icon" data-tone={tone} aria-hidden="true" /><span><strong>{title}</strong><small>{detail}{duplicates(title) ? ` · ${locationName(id)}` : ''}</small></span></button>
          <button type="button" className="document-tab-close" aria-label={`关闭${title}`} onClick={() => { setOpen(false); void close(id); }}><X size={14} aria-hidden="true" /></button>
        </div>)}
      </div>}
    </div>
    {feedback && <span className="document-tab-feedback" role="status">{feedback}</span>}
  </div>;
}
