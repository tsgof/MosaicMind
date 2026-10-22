import { useEffect, useRef, useImperativeHandle, type Ref } from 'react';
import { useStore } from 'zustand';
import { isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { WorkspaceStore } from './state/workspace';
import { keepDialogFocus } from './lifecycle/dialogFocus';

export function DocumentExportControl({ store, controlRef, hidden = false }: { store: WorkspaceStore; controlRef?: Ref<{ open(): void }>; hidden?: boolean }) {
  const tasks = store.getState().documentExport;
  const visible = useStore(tasks, s => s.visible);
  const hasSnapshot = useStore(tasks, s => !!s.snapshot);
  const available = useStore(store, s => !s.closing && !s.busy && !!s.active && s.draft?.content.format === 'markdown');
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false, stop: (() => void) | undefined;
    void listen<{ id: string; completed: number; total: number; stage: string }>('document-export-progress', e => tasks.getState().progress(e.payload.id, e.payload.completed, e.payload.total, e.payload.stage)).then(fn => { if (disposed) fn(); else stop = fn; });
    return () => { disposed = true; stop?.(); };
  }, [tasks]);
  useImperativeHandle(controlRef, () => ({ open: () => tasks.getState().open() }));
  return <><button hidden={hidden} type="button" className="icon-button export-control" aria-label={hasSnapshot ? '查看导出任务' : '导出当前 Markdown'} title="导出 Markdown 或文档及资源" disabled={!available && !hasSnapshot} onClick={() => tasks.getState().open()}>导出</button>{visible && <DocumentExportDialog store={store} />}</>;
}
function DocumentExportDialog({ store }: { store: WorkspaceStore }) {
  const tasks = store.getState().documentExport, state = useStore(tasks);
  const closing = useStore(store, s => s.closing);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement, node = ref.current;
    node?.showModal(); node?.querySelector<HTMLElement>('button')?.focus();
    return () => { if (node?.open) node.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  const outcome = { idle: '请选择导出模式', authorized: '目标已授权', preparing: '正在暂存和校验', ready: '暂存校验完成，等待发布确认', failed: '导出失败', publishing: '发布并核实结果', published: '已完整导出', partial: '已部分导出（经确认）', cancelled: '已取消，未发布输出', unknown: '结果未确认' }[state.phase];
  return <dialog ref={ref} className="dialog markdown-import-dialog export-dialog" aria-label="导出 Markdown 文档" onKeyDown={keepDialogFocus} onCancel={e => { e.preventDefault(); state.hide(); }}>
    <h2>导出 Markdown 文档</h2>
    <p>导出点击模式时的当前可见草稿快照。后续编辑、切换或重试不会改变它；不会触发正文保存。</p>
    <p className="import-policy">原始 Markdown 保留受管 URI；需要带走图片和附件时选择文档及资源。文档包为新目录，含 document.md、资源及 issues.json。默认不覆盖。</p>
    {state.snapshot && <p data-export-snapshot data-export-id={state.snapshot.id}>固定对象：{state.snapshot.title || '未命名笔记'} · 会话 v{state.snapshot.version} / 基线 r{state.snapshot.revision} · 捕获时{state.snapshot.status} · {state.snapshot.mode === 'bundle' ? '携带已绑定资源' : '仅原始 Markdown'}</p>}
    <p role="status" aria-live="polite" data-export-phase={state.phase} data-export-busy={state.busy}>{outcome ?? state.phase} {state.busy ? `· 已完成 ${state.completed}${state.total ? ` / ${state.total}` : ''} 项` : ''}{state.cancelRequested && state.busy ? ' · 正在停止后续工作并等待核实' : ''}</p>
    {state.result && <p>目标名称：{state.result.name} · 已校验 {state.result.files.length} 个文件。{state.result.issues.length > 0 ? '含未携带项，不能作为完整离线资源包。' : ''}</p>}
    {state.result?.location && <p className="import-policy" style={{ overflowWrap: 'anywhere' }}>目标位置：{state.result.location}</p>}
    {state.error && <p role="alert">{state.error}</p>}
    {state.result && state.result.issues.length > 0 && <ol className="markdown-import-results" aria-label="导出问题清单">{state.result.issues.map((issue, i) => <li key={i}>引用 {issue.reference ?? '—'}：{issue.reason}</li>)}</ol>}
    {(state.phase === 'published' || state.phase === 'partial') && <p>导出结果已核实。正文保存状态请看编辑区；导出成功不代表正文已保存。</p>}
    <div className="dialog-actions">
      <button type="button" onClick={state.hide}>返回编辑{state.busy ? '（后台继续）' : ''}</button>
      {!state.snapshot && <><button type="button" disabled={closing || state.busy} onClick={() => void state.start('markdown')}>导出 Markdown</button><button type="button" disabled={closing || state.busy} onClick={() => void state.start('bundle')}>导出文档及资源</button></>}
      {state.snapshot && !['published', 'partial', 'cancelled'].includes(state.phase) && <button type="button" disabled={state.cancelRequested || closing} onClick={() => void state.cancel()}>取消导出</button>}
      {state.phase === 'ready' && <button className="primary-button" type="button" disabled={state.busy || closing} onClick={() => void state.publish(!!state.result?.issues.length)}>{state.result?.issues.length ? '确认部分导出（附问题清单）' : '确认发布导出'}</button>}
      {state.phase === 'ready' && !!state.result?.issues.length && <button type="button" disabled={state.busy || closing} onClick={() => void state.retry()}>重新核实缺失资源（固定快照）</button>}
      {state.error && <button type="button" disabled={state.busy || closing} onClick={() => void state.retry()}>核实并重试原导出</button>}
      {!state.busy && <button type="button" disabled={state.phase === 'unknown'} onClick={() => void state.dismiss()}>关闭导出结果</button>}
    </div>
  </dialog>;
}
