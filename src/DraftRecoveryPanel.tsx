import { VectorDocument } from './ui/VectorDocument';
import { VectorToggle } from './ui/VectorToggle';
import { VectorCopy } from './ui/VectorCopy';
import { VectorDialog } from './ui/VectorDialog';
import { VectorButton } from './ui/VectorButton';
import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { WorkspaceStore } from './state/workspace';
import type { DraftRecovery } from './services/draftRecovery';
import { keepDialogFocus } from './lifecycle/dialogFocus';

export function DraftRecoveryControl({ store }: { store: WorkspaceStore }) {
  const recovery = store.getState().draftRecovery;
  return recovery ? <RecoveryControl store={store} recovery={recovery} /> : null;
}
function RecoveryControl({ store, recovery }: { store: WorkspaceStore; recovery: DraftRecovery }) {
  const state = useStore(recovery.store);
  const hold = useStore(store, (s) => s.recoveryHold);
  const blocked = useStore(store, (s) => s.closing || s.busy);
  const [open, setOpen] = useState(false);
  return (
    <VectorCopy as="div" className="draft-recovery-control">
      <VectorButton
        type="button"
        disabled={blocked}
        onClick={() => {
          setOpen(true);
          void state.scan();
        }}
      >
        恢复草稿（{state.entries.filter((e) => !e.record.ignored && e.state !== 'committed').length}）
      </VectorButton>
      {hold && (
        <>
          <VectorCopy as="span" role="status">
            恢复草稿，自动保存暂停
          </VectorCopy>
          <VectorButton type="button" disabled={blocked} onClick={() => void store.getState().save(true)}>
            保存恢复草稿
          </VectorButton>
        </>
      )}
      <VectorCopy as="span" role="status" data-checkpoint-status={state.checkpoint}>
        {state.checkpoint === 'durable'
          ? `草稿检查点已落盘 v${state.checkpointVersion}`
          : state.checkpoint === 'writing'
            ? '草稿检查点写入中'
            : state.checkpoint === 'pending'
              ? '最新草稿尚未落盘'
              : state.checkpoint === 'error'
                ? '草稿检查点失败，尚未落盘'
                : ''}
      </VectorCopy>
      {state.pendingIntent && <VectorCopy as="span">提交结果待确认</VectorCopy>}
      {state.checkpoint === 'error' && (
        <VectorButton type="button" disabled={blocked} onClick={() => void store.getState().checkpointDraft()}>
          重试检查点
        </VectorButton>
      )}
      {state.diagnostics.length > 0 && <VectorCopy as="span">有 {state.diagnostics.length} 条日志诊断</VectorCopy>}
      {open && <RecoveryDialog store={store} recovery={recovery} close={() => setOpen(false)} />}
    </VectorCopy>
  );
}
function RecoveryDialog({ store, recovery, close }: { store: WorkspaceStore; recovery: DraftRecovery; close(): void }) {
  const state = useStore(recovery.store),
    working = useStore(store, (s) => s.busy || s.closing);
  const [selected, setSelected] = useState<string | null>(null);
  const [cleanup, setCleanup] = useState<string | null>(null);
  const [showIgnored, setShowIgnored] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement,
      node = ref.current;
    node?.showModal();
    node?.querySelector<HTMLElement>('button')?.focus();
    return () => {
      if (node?.open) node.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  const disabled = state.busy || working;
  const restore = async (id: string, copy: boolean) => {
    await store.getState().restoreDraft(id, copy);
    if (store.getState().recoveryHold) close();
  };
  return (
    <VectorDialog
      ref={ref}
      className="dialog draft-recovery-dialog"
      aria-label="崩溃草稿恢复"
      onKeyDown={keepDialogFocus}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <VectorCopy as="h2">崩溃草稿恢复</VectorCopy>
      <VectorCopy as="p">
        先核对原操作回执与数据库。恢复仅打开草稿，需明确保存；安全副本保留可核实的资源关联。只能找回最近完成的检查点。
      </VectorCopy>
      <div className="draft-recovery-actions">
        <VectorButton type="button" disabled={disabled} onClick={() => void state.scan()}>
          重新核对恢复记录
        </VectorButton>
        <VectorCopy as="label">
          <VectorToggle type="checkbox" checked={showIgnored} onChange={(e) => setShowIgnored(e.target.checked)} />
          显示已忽略记录
        </VectorCopy>
      </div>
      {state.error && (
        <VectorCopy as="p" role="alert">
          {state.error}
        </VectorCopy>
      )}
      {state.entries
        .filter((e) => showIgnored || !e.record.ignored)
        .map((entry) => (
          <section
            key={entry.record.sessionId}
            data-recovery-session={entry.record.sessionId}
            data-recovery-state={entry.state}
          >
            <VectorCopy as="h3">{entry.record.draft.title || '未命名草稿'}</VectorCopy>
            <VectorCopy as="p">
              文档 {entry.record.noteId} · 检查点 #{entry.record.generation} · v{entry.record.localVersion} / r
              {entry.record.baseRevision}
            </VectorCopy>
            <VectorCopy as="p">{entry.message}</VectorCopy>
            {entry.record.pending && (
              <VectorCopy as="p">
                原提交 {entry.record.pending.operationId} · v{entry.record.pending.version} / 预期 r
                {entry.record.pending.revision}（与最新草稿分开保留）
              </VectorCopy>
            )}
            <VectorCopy as="div" className="draft-recovery-actions">
              <VectorButton
                type="button"
                onClick={() => setSelected(selected === entry.record.sessionId ? null : entry.record.sessionId)}
              >
                查看检查点正文
              </VectorButton>
              {['ready', 'retry'].includes(entry.state) && (
                <VectorButton
                  type="button"
                  disabled={disabled}
                  onClick={() => void restore(entry.record.sessionId, false)}
                >
                  恢复为当前草稿
                </VectorButton>
              )}
              {entry.state !== 'unknown' && (
                <VectorButton
                  type="button"
                  disabled={disabled}
                  onClick={() => void restore(entry.record.sessionId, true)}
                >
                  恢复安全副本
                </VectorButton>
              )}
              {entry.state === 'retry' && (
                <VectorButton
                  type="button"
                  disabled={disabled}
                  onClick={() => void state.retry(entry.record.sessionId)}
                >
                  核实并重试原固定请求
                </VectorButton>
              )}
              <VectorButton type="button" disabled={disabled} onClick={() => void state.ignore(entry.record.sessionId)}>
                {entry.record.ignored ? '保留并重新提示' : '忽略提示（保留记录）'}
              </VectorButton>
              {!entry.record.pending && entry.state !== 'unknown' && (
                <VectorButton type="button" disabled={disabled} onClick={() => setCleanup(entry.record.sessionId)}>
                  清理此检查点…
                </VectorButton>
              )}
            </VectorCopy>
            {selected === entry.record.sessionId && (
              <VectorDocument className="recovery-source" aria-label="检查点正文">
                {entry.record.draft.content.format === 'markdown' ? entry.record.draft.content.source : ''}
              </VectorDocument>
            )}
            {cleanup === entry.record.sessionId && (
              <VectorCopy as="p">
                清理将删除这份本地恢复正文，数据库和资源不变。
                <VectorButton
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setCleanup(null);
                    void state.clear(entry.record.sessionId);
                  }}
                >
                  确认清理此检查点
                </VectorButton>
                <VectorButton type="button" onClick={() => setCleanup(null)}>
                  保留
                </VectorButton>
              </VectorCopy>
            )}
          </section>
        ))}
      {!state.entries.length && <VectorCopy as="p">没有待恢复记录。</VectorCopy>}
      {!!state.diagnostics.length && (
        <details>
          <VectorCopy as="summary">隔离日志诊断（原文件保留）</VectorCopy>
          <ul>
            {state.diagnostics.map((d, i) => (
              <VectorCopy as="li" key={i}>
                {d}
              </VectorCopy>
            ))}
          </ul>
        </details>
      )}
      <VectorButton type="button" onClick={close}>
        关闭恢复记录
      </VectorButton>
    </VectorDialog>
  );
}
