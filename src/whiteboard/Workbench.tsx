import { VectorField } from '../ui/VectorField';
import { VectorToggle } from '../ui/VectorToggle';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { PlaitBoard } from '@plait/core';
import type { WhiteboardWorkspace } from './workspace';
import { WhiteboardHandlers } from './handlers';
import type { BoardSummary } from './repository';
import { WorkspaceDialog } from '../workbench/WorkspaceDialog';
import { nativeResourceFiles, type SelectedResource } from '../services/documentResources';
import { applyBoardImport, insertPreparedImages, planBoardImport, type BoardImportPlan } from './import';
import { exchangeWithImages, finishBoardExport, pngBytes, stageBoardExport, type BoardExport } from './files';
import type { BoardBinding } from './handlers';
import type { BoardFileHandler } from './tool';
import './whiteboard.css';
const Editor = lazy(() => import('./Editor').then(m => ({ default: m.WhiteboardEditor })));
const phases = { saved: '已保存', dirty: '未保存', saving: '正在保存固定快照', unknown: '原回执未确认，草稿保留', conflict: '保存冲突，草稿保留', recoveryHold: '恢复草稿待确认' };
export function WhiteboardWorkbench({ workspace, projectId, visible }: { workspace: WhiteboardWorkspace; projectId: string | null; visible: boolean }) {
  const state = useStore(workspace.store), active = workspace.get();
  const [items, setItems] = useState<BoardSummary[]>([]), [trash, setTrash] = useState(false), [offset, setOffset] = useState(0), [more, setMore] = useState(false);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [listVisible, showList] = useState(true);
  const [deleting, setDeleting] = useState(false), [images, setImages] = useState<SelectedResource[]>([]), [importPlan, setImportPlan] = useState<BoardImportPlan | null>(null);
  const [exportTask, setExportTask] = useState<BoardExport | null>(null), [exportResult, setExportResult] = useState('');
  const boards = useRef(new Map<string, PlaitBoard>()), input = useRef<HTMLInputElement>(null), composing = useRef(false);
  const exportTasks = useRef(new Map<string, BoardExport>()), imageTarget = useRef<BoardBinding | null>(null), deleteTarget = useRef<BoardBinding | null>(null), working = useRef(false);
  const visited = useRef(new Set<string>());
  if (state.activeId) visited.current.add(state.activeId);
  const handlers = new WhiteboardHandlers(workspace);
  useEffect(() => { workspace.visible = visible; return () => { workspace.visible = false; }; }, [workspace, visible]);
  useEffect(() => { workspace.revealList = () => showList(true); return () => { workspace.revealList = undefined; }; }, [workspace]);
  const refresh = useCallback(async () => { const page = await workspace.repository.list(projectId, trash, offset); setItems(page.items); setMore(page.more); }, [workspace, projectId, trash, offset]);
  useEffect(() => { if (visible) void refresh().catch(e => setError(String(e))); }, [visible, refresh, active?.revision]);
  useEffect(() => { setOffset(0); }, [projectId, trash]);
  useEffect(() => { if (workspace.get() && workspace.get()!.document.projectId !== projectId) workspace.store.setState({ activeId: null }); }, [workspace, projectId]);
  const act = async (action: () => unknown | Promise<unknown>) => { if (working.current) return; working.current = true; setBusy(true); setError(''); try { await action(); await refresh(); } catch (e) { setError(String(e)); } finally { working.current = false; setBusy(false); } };
  useEffect(() => workspace.blockClose(() => !working.current && ![...exportTasks.current.values()].some(t => ['staged', 'unknown'].includes(t.phase))), [workspace]);
  useEffect(() => {
    const handler: BoardFileHandler = async (request, signal, authorized) => {
      const h = new WhiteboardHandlers(workspace), s = h.assertBinding(request);
      const cancelled = () => !!signal?.aborted || !authorized();
      if (cancelled()) throw Error('cancelled');
      if (working.current) throw Error('operation_in_progress');
      working.current = true; setBusy(true);
      try {
        let data: Record<string, unknown>;
        if (request.action === 'import') {
          const value = await invoke<{ name: string; exchange: unknown } | null>('whiteboard_pick_import');
          if (!value || cancelled()) return { version: 1, correlationId: crypto.randomUUID(), operationId: request.operationId, state: 'cancelled', data: {}, error: null };
          h.assertBinding(request);
          const plan = planBoardImport(value.exchange, request.projectId, value.name.replace(/\.drawnix$/i, '').slice(0, 200));
          // The original task ID also identifies the imported copy on retry.
          plan.document.id = request.operationId;
          const documentId = await applyBoardImport(workspace, plan, cancelled);
          data = { documentId, revision: workspace.get(documentId)!.revision };
        } else {
          let task = exportTasks.current.get(request.operationId);
          if (!task) {
            const board = boards.current.get(request.documentId);
            const bytes = request.format === 'drawnix' ? new TextEncoder().encode(JSON.stringify(await exchangeWithImages(s.document))) : board ? await pngBytes(board) : null;
            if (!bytes) throw Error('not_ready'); h.assertBinding(request); if (cancelled()) throw Error('cancelled');
            task = { id: request.operationId, documentId: request.documentId, sessionId: request.sessionId, version: request.localVersion, format: request.format, bytes, phase: 'ready' }; exportTasks.current.set(task.id, task);
          }
          setExportTask(task);
          if (task.phase === 'ready' && !await stageBoardExport(task)) return { version: 1, correlationId: crypto.randomUUID(), operationId: request.operationId, state: 'cancelled', data: {}, error: null };
          if (cancelled()) { await finishBoardExport(task, false); throw Error('cancelled'); }
          try { data = await finishBoardExport(task, true); } catch (e) { task.phase = 'unknown'; throw e; }
          setExportResult(JSON.stringify(data));
        }
        await refresh();
        return { version: 1, correlationId: crypto.randomUUID(), operationId: request.operationId, state: 'committed', data, error: null };
      } finally { working.current = false; setBusy(false); }
    };
    workspace.fileAction = handler;
    workspace.cancelFile = async id => { const task = exportTasks.current.get(id); if (!task || task.phase === 'cancelled' || task.phase === 'ready') return true; if (task.phase === 'published') return false; try { await finishBoardExport(task, false); return true; } catch { task.phase = 'unknown'; return false; } };
    return () => { if (workspace.fileAction === handler) workspace.fileAction = undefined; workspace.cancelFile = undefined; };
  }, [workspace, refresh]);
  const ready = useCallback((id: string, board: PlaitBoard | null) => { if (board) boards.current.set(id, board); else boards.current.delete(id); }, []);
  const prepareExport = async (format: 'drawnix' | 'png') => {
    const s = workspace.get(); if (!s || s.composing) throw Error('请先完成输入');
    const binding = handlers.binding(s.document.id), board = boards.current.get(s.document.id);
    const bytes = format === 'drawnix' ? new TextEncoder().encode(JSON.stringify(await exchangeWithImages(s.document), null, 2)) : board ? await pngBytes(board) : null;
    if (!bytes) throw Error('画布尚未就绪'); handlers.assertBinding(binding);
    if ([...exportTasks.current.values()].some(t => ['staged', 'unknown'].includes(t.phase))) throw Error('请先核实或取消原导出任务');
    const task: BoardExport = { id: crypto.randomUUID(), documentId: s.document.id, sessionId: s.sessionId, version: s.localVersion, format, bytes, phase: 'ready' };
    exportTasks.current.set(task.id, task); setExportTask(task); setExportResult('');
  };
  useEffect(() => {
    const pick = (event: Event) => { const id = (event as CustomEvent<{ id: string }>).detail.id; if (workspace.visible && id === workspace.store.getState().activeId) { imageTarget.current = new WhiteboardHandlers(workspace).binding(id); void nativeResourceFiles.select().then(setImages).catch(e => setError(String(e))); } };
    document.addEventListener('mosaicmind:whiteboard-pick-image', pick); return () => document.removeEventListener('mosaicmind:whiteboard-pick-image', pick);
  }, [workspace]);
  const blocked = busy || !active || !workspace.canEdit(active.document.id);
  return <section className="whiteboard-host" hidden={!visible} aria-label="图示白板工作台">
    <VectorCopy as="div" className="whiteboard-toolbar">
      <VectorButton type="button" aria-label="显示白板列表" aria-expanded={listVisible} onClick={() => showList(v => !v)}>白板列表</VectorButton>
      <VectorButton type="button" disabled={busy} onClick={() => void act(() => workspace.create(projectId))}>新建白板</VectorButton>
      <VectorButton type="button" disabled={busy} onClick={() => { if (!isTauri()) { input.current?.click(); return; } void act(async () => { const value = await invoke<{ name: string; exchange: unknown } | null>('whiteboard_pick_import'); if (value) setImportPlan(planBoardImport(value.exchange, projectId, value.name.replace(/\.drawnix$/i, '').slice(0, 200))); }); }}>导入 .drawnix</VectorButton>
      <input ref={input} type="file" accept=".drawnix" hidden onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; void act(async () => { if (file.size > 48 * 1024 * 1024) throw Error('文件超过 48 MiB'); setImportPlan(planBoardImport(JSON.parse(await file.text()), projectId, file.name.replace(/\.drawnix$/i, '').slice(0, 200))); }); }} />
      {active && <><VectorField aria-label="白板名称" value={active.document.title} maxLength={200} disabled={blocked} onCompositionStart={() => { composing.current = true; workspace.update(active.document.id, { composing: true }); }} onCompositionEnd={() => { composing.current = false; workspace.update(active.document.id, { composing: false }); }} onChange={e => { if (e.target.value.trim()) try { handlers.titleInput(active.document.id, e.target.value); } catch (err) { setError(String(err)); } }} />
        <VectorButton type="button" disabled={busy || active.composing} onClick={() => void act(() => workspace.save())}>保存 / 核实</VectorButton>
        <VectorButton type="button" disabled={blocked || !active.history.length} onClick={() => workspace.undo()}>撤销</VectorButton>
        <VectorButton type="button" disabled={blocked || !active.future.length} onClick={() => workspace.undo(undefined, true)}>重做</VectorButton>
        <VectorButton type="button" disabled={blocked} onClick={() => void act(async () => { imageTarget.current = handlers.binding(active.document.id); const selected = await nativeResourceFiles.select(); if (selected.length > 16 || selected.reduce((n, x) => n + x.size, 0) > 32 * 1024 * 1024) throw Error('每批最多 16 项 / 32 MiB'); setImages(selected); })}>添加图片</VectorButton>
        <VectorButton type="button" disabled={busy} onClick={() => void act(() => prepareExport('drawnix'))}>导出 .drawnix</VectorButton>
        <VectorButton type="button" disabled={busy} onClick={() => void act(() => prepareExport('png'))}>导出 PNG</VectorButton>
        <VectorButton type="button" disabled={busy || !!active.deletedAt} onClick={() => void act(async () => { if (!await workspace.save(active.document.id)) throw Error('请先核实原保存；草稿保留'); deleteTarget.current = handlers.binding(active.document.id); setDeleting(true); })}>移到回收站</VectorButton>
        {active.deletedAt && <VectorButton type="button" disabled={busy} onClick={() => void act(() => workspace.save(active.document.id, 'restore'))}>恢复白板</VectorButton>}
        <VectorButton type="button" disabled={busy} onClick={() => void act(() => workspace.close())}>关闭白板</VectorButton></>}
    </VectorCopy>
    <VectorCopy as="div" className="whiteboard-body">
      {listVisible && <aside className="whiteboard-list" aria-label="项目白板"><VectorCopy as="label"><VectorToggle type="checkbox" checked={trash} onChange={e => setTrash(e.target.checked)} />回收站</VectorCopy>
        {Object.values(state.sessions).filter(s => s.phase === 'recoveryHold' && s.document.projectId === projectId).map(s => <VectorButton type="button" key={s.sessionId} onClick={() => void act(() => workspace.open(s.document.id))}>恢复草稿 · {s.document.title}</VectorButton>)}
        {items.map(item => <VectorButton type="button" aria-current={item.id === state.activeId} key={item.id} onClick={() => void act(() => workspace.open(item.id))}>{item.title}{item.deletedAt ? '（只读）' : ''}</VectorButton>)}
        {offset > 0 && <VectorButton type="button" onClick={() => setOffset(n => Math.max(0, n - 40))}>上一页</VectorButton>}{more && <VectorButton type="button" onClick={() => setOffset(n => n + 40)}>下一页</VectorButton>}
        {!items.length && <VectorCopy as="p">此项目暂无{trash ? '已删除' : ''}白板</VectorCopy>}
      </aside>}
      <VectorCopy as="div" className="whiteboard-scene">
        {!active && <div className="whiteboard-empty"><VectorCopy as="h2">图示白板</VectorCopy><VectorCopy as="p">在同一画布组织思维导图、流程图和自由绘制。新建白板或打开项目中的白板。</VectorCopy></div>}
        {Object.values(state.sessions).filter(s => visited.current.has(s.document.id)).map(s => <BoardSessionEditor key={s.sessionId} workspace={workspace} id={s.document.id} visible={visible && s.document.id === state.activeId} error={setError} ready={ready} />)}
      </VectorCopy>
    </VectorCopy>
    {(error || active?.error || state.error) && <VectorCopy as="div" className="whiteboard-error" role="alert">{error || active?.error || state.error}</VectorCopy>}
    {active && ['conflict', 'recoveryHold'].includes(active.phase) && <VectorCopy as="div" className="whiteboard-toolbar">
      {active.phase === 'recoveryHold' && <VectorButton type="button" disabled={busy} onClick={() => void act(() => workspace.recover(active.document.id))}>核实并恢复原草稿</VectorButton>}
      <VectorButton type="button" disabled={busy} onClick={() => void act(() => workspace.recoveryCopy(active.document.id))}>保存为恢复副本</VectorButton></VectorCopy>}
    <VectorCopy as="div" className="whiteboard-status" role="status">{busy ? '正在处理真实任务…' : active ? `${phases[active.phase]} · revision ${active.revision} · 本地版本 ${active.localVersion} · ${active.document.elements.length} 个顶层对象` : '本机白板 · 未提交草稿不在备份内'} · Tab 切换焦点；Enter 编辑主题</VectorCopy>
    {deleting && active && <WorkspaceDialog title="移到回收站？" description={`“${active.document.title}”仍保存在本机，可在白板回收站恢复。`} close={() => setDeleting(false)}><div className="dialog-actions"><VectorButton type="button" onClick={() => setDeleting(false)}>取消</VectorButton><VectorButton type="button" onClick={() => void act(async () => { if (!deleteTarget.current) throw Error('stale_snapshot'); handlers.assertBinding(deleteTarget.current); if (!await workspace.save(deleteTarget.current.documentId, 'trash')) throw Error('删除回执尚未核实'); setDeleting(false); })}>确认移到回收站</VectorButton></div></WorkspaceDialog>}
    {!!images.length && active && <WorkspaceDialog title="确认添加图片" description="仅准备并关联本次明确选择的 PNG/JPEG；不会读取远程或相邻文件。" close={() => { void nativeResourceFiles.release?.([], images.map(i => i.token)); setImages([]); }}><ul>{images.map(i => <VectorCopy as="li" key={i.token}>{i.name} · {i.size} 字节</VectorCopy>)}</ul><VectorButton type="button" disabled={busy} onClick={() => void act(async () => {
      const binding = imageTarget.current; if (!binding) throw Error('stale_snapshot'); handlers.assertBinding(binding);
      const prepared = [];
      for (const item of images) { const resourceId = crypto.randomUUID(); const file = await nativeResourceFiles.prepare(item, resourceId, () => undefined, () => false); handlers.assertBinding(binding); prepared.push({ file, elementId: crypto.randomUUID() }); }
      await insertPreparedImages(workspace, binding, prepared);
      await nativeResourceFiles.release?.([], images.map(i => i.token)); setImages([]);
    })}>确认处理并插入</VectorButton></WorkspaceDialog>}
    {importPlan && <WorkspaceDialog title="导入为新白板" description={`${importPlan.document.elements.length} 个顶层对象，${importPlan.images.length} 张嵌入图片。导入不会覆盖已有白板或 Markdown。`} close={() => setImportPlan(null)}><VectorButton type="button" disabled={busy} onClick={() => void act(async () => { const id = await applyBoardImport(workspace, importPlan); setImportPlan(null); await workspace.open(id); })}>确认导入副本</VectorButton></WorkspaceDialog>}
    {exportTask && <WorkspaceDialog title="确认导出固定快照" description={`${exportTask.format} · ${exportTask.bytes.length} 字节 · 本地版本 ${exportTask.version}。选择新文件，原生发布不覆盖已有文件。`} close={() => { if (exportTask.phase === 'ready' || exportTask.phase === 'published' || exportTask.phase === 'cancelled') { exportTasks.current.delete(exportTask.id); setExportTask(null); } }}>
      <VectorCopy as="p" role="status">{exportResult || exportTask.phase}</VectorCopy><VectorButton type="button" disabled={busy || ['published', 'cancelled'].includes(exportTask.phase)} onClick={() => void act(async () => {
        if (exportTask.phase === 'ready' && !await stageBoardExport(exportTask)) { setExportResult('已取消选择'); return; }
        try { const receipt = await finishBoardExport(exportTask, true); setExportResult(JSON.stringify(receipt)); } catch (e) { exportTask.phase = 'unknown'; throw e; }
      })}>确认选择并发布 / 重试原任务</VectorButton><VectorButton type="button" disabled={busy || exportTask.phase === 'published'} onClick={() => void act(async () => { if (exportTask.phase !== 'ready') await finishBoardExport(exportTask, false); setExportTask(null); })}>取消原导出</VectorButton>
    </WorkspaceDialog>}
  </section>;
}
function BoardSessionEditor({ workspace, id, visible, error, ready }: { workspace: WhiteboardWorkspace; id: string; visible: boolean; error(message: string): void; ready(id: string, board: PlaitBoard | null): void }) {
  const setBoard = useCallback((board: PlaitBoard | null) => ready(id, board), [id, ready]);
  return <div className="whiteboard-session" hidden={!visible}><Suspense fallback={<VectorCopy as="p" role="status">加载本地图示编辑器…</VectorCopy>}><Editor workspace={workspace} id={id} visible={visible} error={error} ready={setBoard} /></Suspense></div>;
}
