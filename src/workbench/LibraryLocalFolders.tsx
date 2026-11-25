import { invoke } from '@tauri-apps/api/core';
import { ChevronDown, ChevronRight, FileText, Folder, FolderPlus, MoreHorizontal, Unlink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { VectorButton } from '../ui/VectorButton';
import { releaseLibraryReview, type LibraryFileAction } from '../services/libraryFolderHandoff';
import type { WorkspaceStore } from '../state/workspace';
import './libraryLocalFolders.css';

const id = z.string().uuid();
const rootSchema = z.object({ id, name: z.string(), displayPath: z.string(), error: z.string().nullable() });
const scopeSchema = z.object({ token: id, roots: rootSchema.array().max(16) });
const rowSchema = z.object({ id: id.nullable(), name: z.string(), kind: z.enum(['directory', 'markdown']), error: z.string().nullable() });
const pageSchema = z.object({ rows: rowSchema.array().max(40), next: z.string().nullable() });
type Scope = z.infer<typeof scopeSchema>;
type Row = z.infer<typeof rowSchema>;
type FolderPage = z.infer<typeof pageSchema>;
type RowAction = (entry: Parameters<LibraryFileAction>[0], kind: Parameters<LibraryFileAction>[1]) => Promise<void>;
const problem = (reason: unknown) => typeof reason === 'string' ? reason : '本地文件夹操作未完成，请重试。';

export function LibraryLocalFolders({ store, projectId, hidden, allowed, onFile }: {
  store: WorkspaceStore; projectId: string | null; hidden: boolean; allowed(): boolean; onFile: LibraryFileAction;
}) {
  const [scope, setScope] = useState<Scope | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState('');
  const [handoffBusy, setHandoffBusy] = useState(false);
  const connect = useRef<HTMLButtonElement>(null);
  const mounted = useRef(false);
  const scopeToken = useRef<string | null>(null);
  const revoked = useRef(new Set<string>());
  const transferring = useRef(false);
  useEffect(() => {
    let active = true;
    let token: string | undefined;
    const release = (value: string) => void releaseLibraryReview(value).catch(() => undefined);
    const invalidate = () => {
      active = false;
      if (scopeToken.current === token) scopeToken.current = null;
      if (token) release(token);
    };
    const unsubscribe = store.subscribe((next, before) => { if (next.projectId !== before.projectId) invalidate(); });
    mounted.current = true;
    setScope(null);
    setError('');
    void invoke('library_folder_scope', { projectId }).then(value => {
      const next = scopeSchema.nullable().parse(value);
      token = next?.token;
      if (!active) { if (token) release(token); return; }
      scopeToken.current = token ?? null;
      setScope(next);
    }).catch(reason => { if (active) setError(problem(reason)); });
    return () => { unsubscribe(); invalidate(); mounted.current = false; };
  }, [projectId, reload, store]);

  const handoff: RowAction = async (entry, kind) => {
    if (transferring.current || !allowed()) return;
    const current = () => mounted.current && scopeToken.current === entry.token && !revoked.current.has(entry.rootId) && store.getState().projectId === projectId;
    if (!current()) return;
    transferring.current = true;
    setHandoffBusy(true); setError('');
    try { await onFile(entry, kind, current); }
    catch (reason) { if (current()) setError(reason instanceof Error ? reason.message : problem(reason)); }
    finally { transferring.current = false; if (mounted.current) setHandoffBusy(false); }
  };

  async function mutate(rootId?: string) {
    if (!scope || busy || !allowed()) return;
    const { token } = scope;
    setError('');
    setBusy(true);
    try {
      if (rootId) {
        const disconnected = z.boolean().parse(await invoke('library_folder_disconnect', { token, rootId }));
        if (!disconnected) throw '此连接已不存在，请刷新本地文件夹。';
        revoked.current.add(rootId);
        if (!mounted.current || scopeToken.current !== token) return;
        setScope({ token, roots: scope.roots.filter(root => root.id !== rootId) });
        setSelected('');
        connect.current?.focus();
      } else {
        const root = rootSchema.nullable().parse(await invoke('library_folder_connect', { token }));
        if (!root || !mounted.current || scopeToken.current !== token) return;
        setScope({ token, roots: [...scope.roots.filter(item => item.id !== root.id), root] });
        setSelected(`${root.id}:${Date.now()}`);
      }
    } catch (reason) {
      if (mounted.current) setError(problem(reason));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  if (!scope && !error) return null;
  return <section className="local-folders" aria-label="本地文件夹" hidden={hidden}>
    {!!scope?.roots.length && <h3>本地文件夹</h3>}
    <VectorButton ref={connect} type="button" className="library-tree-row local-folder-row"
      aria-disabled={!scope || busy} onClick={() => void mutate()}>
      <FolderPlus size={16} aria-hidden="true" /> <span>连接本地文件夹…</span>
    </VectorButton>
    {(!scope && !error || busy) && <p role="status">{busy ? '正在处理本地连接…' : '正在载入本地连接…'}</p>}
    {handoffBusy && <p role="status">正在预检 Markdown…</p>}
    {error && <p role="alert">{error} <VectorButton type="button" onClick={() => setReload(value => value + 1)}>刷新连接</VectorButton></p>}
    {scope?.roots.map(root => <LocalBranch key={`${scope.token}:${root.id}`} name={root.name} title={root.displayPath}
      token={scope.token} rootId={root.id} branch={null} problemText={root.error} selected={selected.startsWith(`${root.id}:`) ? selected : ''}
      allowed={allowed} onFile={handoff} handoffBusy={handoffBusy} action={<VectorButton type="button" disabled={busy} className="local-folder-unlink"
        title="断开连接" aria-label={`断开连接：${root.name}`} onClick={() => void mutate(root.id)}><Unlink size={15} aria-hidden="true" /></VectorButton>} />)}
  </section>;
}

function LocalBranch({ name, title, token, rootId, branch, selected, problemText, allowed, action, onFile, handoffBusy }: {
  name: string; title?: string; token: string; rootId: string; branch: string | null;
  selected?: string; problemText?: string | null; allowed(): boolean; action?: React.ReactNode;
  onFile: RowAction; handoffBusy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<FolderPage | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const rowRef = useRef<HTMLButtonElement>(null);
  const request = useRef(0);
  const lastCursor = useRef<string | null>(null);
  useEffect(() => () => { request.current++; }, []);
  useEffect(() => { if (selected) rowRef.current?.focus(); }, [selected]);

  async function load(after: string | null) {
    if (busy || !allowed()) return;
    const current = ++request.current;
    lastCursor.current = after;
    setBusy(true); setError('');
    try {
      const result = pageSchema.parse(await invoke('library_folder_page', { token, rootId, branch, after }));
      if (current !== request.current) return;
      setPage(previous => ({ ...result, rows: after === null ? result.rows : [
        ...(previous?.rows ?? []), ...result.rows.filter(row => !previous?.rows.some(old => old.kind === row.kind && old.name === row.name)),
      ] }));
    } catch (reason) {
      if (current === request.current) setError(problem(reason));
    } finally {
      if (current === request.current) setBusy(false);
    }
  }
  function expand(value: boolean) {
    if (!allowed()) return;
    setOpen(value);
    if (value && !page && !error) void load(null);
  }
  function renderRow(row: Row) {
    const key = row.id ?? `${row.kind}:${row.name}`;
    if (row.id && row.kind === 'markdown') return <LocalFile key={key} name={row.name} busy={handoffBusy}
      run={kind => void onFile({ token, rootId, entryId: row.id! }, kind)} />;
    return row.kind === 'directory' && row.id ? <LocalBranch key={key} name={row.name} token={token} rootId={rootId} branch={row.id} allowed={allowed} onFile={onFile} handoffBusy={handoffBusy} /> :
      <div className="local-folder-file" key={key} title={row.error ? `${row.name}：${row.error}` : row.name}>
        {row.kind === 'directory' ? <Folder size={16} aria-hidden="true" /> : <FileText size={16} aria-hidden="true" />}
        <span>{row.name}</span>{row.error && <small>{row.error}</small>}
      </div>;
  }
  return <div className="local-folder-branch">
    <div className="local-folder-line">
      <VectorButton ref={rowRef} type="button" className="library-tree-row local-folder-row" aria-expanded={open}
        aria-description={title} title={title ?? name} onClick={() => expand(!open)} onKeyDown={event => {
          if (event.nativeEvent.isComposing || !allowed()) return;
          if (event.key === 'ArrowRight' && !open) { event.preventDefault(); expand(true); }
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            if (open) expand(false);
            else event.currentTarget.closest('.local-folder-branch')?.parentElement?.closest('.local-folder-branch')
              ?.querySelector<HTMLElement>('.local-folder-row')?.focus();
          }
        }}>
        {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
        <Folder size={16} aria-hidden="true" /><span>{name}</span>
      </VectorButton>
      {action}
    </div>
    {!open && problemText && !page && <p>{problemText}</p>}
    {open && <div className="local-folder-children" role="group" aria-label={name}>
      {busy && <p role="status">正在读取目录…</p>}
      {error && <p role="alert">{error}</p>}
      {page?.rows.map(renderRow)}
      {page && !page.rows.length && !error && <p>暂无 Markdown 或子目录</p>}
      {error && <VectorButton type="button" onClick={() => void load(lastCursor.current)}>重试目录</VectorButton>}
      {!error && page?.next && <VectorButton type="button" aria-disabled={busy} onClick={() => void load(page.next)}>加载更多目录条目</VectorButton>}
      {(page || error) && <VectorButton type="button" aria-disabled={busy} onClick={() => void load(null)}>刷新目录</VectorButton>}
    </div>}
  </div>;
}

function LocalFile({ name, busy, run }: { name: string; busy: boolean; run(kind: 'original' | 'copy'): void }) {
  const [more, setMore] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const copy = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (more) copy.current?.focus(); }, [more]);
  const close = () => { setMore(false); menu.current?.focus(); };
  return <div onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setMore(false); }} onKeyDown={event => {
    if (more && event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); close(); }
  }}>
    <div className="local-folder-line">
      <VectorButton type="button" className="library-tree-row local-folder-row" title={`打开原件：${name}`}
        aria-label={`打开原件：${name}`} aria-disabled={busy} onClick={() => { if (!busy) { setMore(false); run('original'); } }}>
        <FileText size={16} aria-hidden="true" /><span>{name}</span>
      </VectorButton>
      <VectorButton ref={menu} type="button" className="local-folder-unlink" title="更多文件操作" aria-label={`更多文件操作：${name}`}
        aria-expanded={more} aria-disabled={busy} onClick={() => { if (!busy) setMore(value => !value); }}>
        <MoreHorizontal size={16} aria-hidden="true" />
      </VectorButton>
    </div>
    {more && <VectorButton ref={copy} type="button" className="local-folder-copy" onClick={() => { close(); run('copy'); }}>导入为项目副本…</VectorButton>}
  </div>;
}
