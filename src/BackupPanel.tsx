import { VectorDocument } from './ui/VectorDocument';
import { VectorCopy } from './ui/VectorCopy';
import { VectorDialog } from './ui/VectorDialog';
import { VectorButton } from './ui/VectorButton';
import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import type { WorkspaceStore } from './state/workspace';
import { keepDialogFocus } from './lifecycle/dialogFocus';
import { BACKUP_SCOPE, BACKUP_EXCLUSIONS } from './domain/documentBackup';
import type { DocumentBackupStore } from './services/documentBackup';
export type BackupService = DocumentBackupStore;
const phases: Record<string, string> = {
  idle: '等待选择',
  snapshot: '读取一致快照 / 选择并校验备份',
  checking: '逐项校验正文与引用',
  writing: '流式写入、刷新及完整回读',
  ready: '完整性预检通过，等待明确确认',
  preparing: '固定意图落盘 / 准备受管文件',
  committing: '整批事务提交中，此边界不能取消',
  complete: '已提交范围备份成功',
  restored: '恢复完成，独立副本已提交',
  failed: '任务失败，未报告完整成功',
  unknown: '恢复结果未知，请核对原操作',
  uncommitted: '原恢复尚未提交，可固定重试',
  cancelled: '任务已取消',
};
export function BackupPanel({
  store,
  service,
  onClose,
}: {
  store: WorkspaceStore;
  service: BackupService;
  onClose(): void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null),
    closeRef = useRef<HTMLButtonElement>(null);
  const state = useStore(service),
    closing = useStore(store, (s) => s.closing);
  useEffect(() => {
    const dialog = dialogRef.current,
      previous = document.activeElement;
    dialog?.showModal();
    closeRef.current?.focus();
    return () => {
      dialog?.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  useEffect(() => {
    void service.getState().inspect();
  }, [service]);
  const summary = state.summary,
    disabled = state.busy || closing;
  const newTaskDisabled = disabled || state.phase === 'unknown' || state.restores.some((r) => r.phase !== 'restored');
  return (
    <VectorDialog
      ref={dialogRef}
      className="dialog backup-dialog"
      aria-labelledby="backup-title"
      onKeyDown={keepDialogFocus}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <VectorCopy as="h2" id="backup-title">
        本地备份与恢复
      </VectorCopy>
      <VectorCopy as="p">{BACKUP_SCOPE}</VectorCopy>
      <VectorCopy as="p">{BACKUP_EXCLUSIONS}</VectorCopy>
      <VectorCopy as="p">
        截止于数据库读取事务固定的已提交快照；检查不会保存、丢弃或替换可见草稿。新包无压缩：单资源 32 MiB、资源 4096
        项、清单 64 MiB、总包 512 MiB；笔记/导图各 10000 份、两类历史各 50000 条、总记录 100000 条；单图 8 MiB、5000
        主题、10000 关系，背景 PNG/JPEG 受图片字节与像素预算校验。超限或受管资源缺失会整项失败。
      </VectorCopy>
      {!state.id && (
        <div className="backup-actions">
          <VectorButton type="button" disabled={newTaskDisabled} onClick={() => void state.start('create')}>
            创建本地备份
          </VectorButton>
          <VectorButton type="button" disabled={newTaskDisabled} onClick={() => void state.start('restore')}>
            选择备份并预检
          </VectorButton>
        </div>
      )}
      <VectorCopy as="p" role="status" data-backup-phase={state.phase}>
        {phases[state.phase] ?? state.phase}
        {state.busy && summary ? `：正文 ${state.completed}/${summary.records}` : ''}
      </VectorCopy>
      {summary && (
        <section aria-label="备份预检清单">
          <VectorCopy as="p">
            {summary.format} · {summary.createdAt}
            <br />
            {summary.whiteboards ?? 0} 份白板 / 白板历史 {summary.whiteboardHistory ?? 0} 条 / {summary.notes}{' '}
            篇笔记（回收站 {summary.trash}） / {summary.mindmaps} 份导图 / 笔记历史 {summary.history} 条 / 导图历史{' '}
            {summary.mindmapHistory} 条 / {summary.resources} 个资源 / {summary.backgrounds} 份嵌入背景（含历史重复） /
            书签 {summary.bookmarks ?? 0} 条 / 逻辑字节 {summary.bytes.toLocaleString()}
          </VectorCopy>
          {!summary.format.startsWith('v3') && !summary.format.startsWith('v4') && !summary.format.startsWith('v5') && (
            <VectorCopy as="p">此旧包不包含独立导图及其历史/背景；恢复不会补回包外数据。</VectorCopy>
          )}
          {!summary.format.startsWith('v5') && <VectorCopy as="p">此旧包不含文档快速导航书签。</VectorCopy>}
          {summary.legacy && (
            <VectorCopy as="p">
              旧 v1 只有笔记和回收站；不含项目、整理、资源和历史。仅以当前正文建立历史基线，不声称找回原历史。
            </VectorCopy>
          )}
          <VectorCopy as="p">
            恢复将新建项目/工作区、文件夹、标签、笔记、导图和保留历史的独立副本；同内容受管资源仅在核实目标文件后复用。现有文档和资源不会被覆盖。
          </VectorCopy>
          <VectorCopy as="p">
            检测到 {summary.external} 项外部、相邻或未识别的链接；这些链接不会下载或绑定到目标库。包内文档关系按
            note_links 映射；当前未启用正文内部文档 URI 协议。
          </VectorCopy>
          {summary.packageHash && (
            <VectorCopy as="p" className="backup-hash">
              包 SHA-256：{summary.packageHash}
            </VectorCopy>
          )}
          <details>
            <VectorCopy as="summary">ID 映射清单</VectorCopy>
            <VectorDocument>{JSON.stringify(summary.mapping, null, 2)}</VectorDocument>
          </details>
          {state.phase === 'complete' && (
            <VectorCopy as="p" className="backup-output">
              已写入并回读验证：{String((summary.result as { path?: string } | null)?.path ?? '')}
              。可复制此文件到其他磁盘。
            </VectorCopy>
          )}
        </section>
      )}
      {state.pendingConfirmation && (
        <VectorButton type="button" disabled={disabled} onClick={() => void state.confirm()}>
          确认恢复为副本
        </VectorButton>
      )}
      {state.error && (
        <VectorCopy as="p" role="alert">
          {state.error}
        </VectorCopy>
      )}
      {state.id && !state.busy && ['failed', 'uncommitted', 'unknown'].includes(state.phase) && !state.cancelled && (
        <VectorButton type="button" disabled={closing} onClick={() => void state.retry()}>
          重试原任务
        </VectorButton>
      )}
      {state.id &&
        !['complete', 'cancelled', 'committing', 'restored', 'unknown', 'uncommitted'].includes(state.phase) && (
          <VectorButton type="button" disabled={closing} onClick={() => void state.cancel()}>
            取消本次任务
          </VectorButton>
        )}
      {state.confirmed && state.phase !== 'restored' && (
        <VectorCopy as="p">
          本次确认已固定包、目标、operationId
          和全部映射。不会另开操作；准备后进入整批事务时不能取消。失败留下的本任务文件保守保留供核对。
        </VectorCopy>
      )}
      {state.id && !state.busy && state.phase !== 'unknown' && (
        <VectorButton type="button" onClick={() => void state.dismiss()}>
          结束本次结果
        </VectorButton>
      )}
      <section aria-label="持久恢复结果">
        <VectorCopy as="h3">本机已确认过的恢复</VectorCopy>
        <VectorButton type="button" disabled={disabled} onClick={() => void state.inspect()}>
          核对持久回执
        </VectorButton>
        {state.restores.map((r) => (
          <VectorCopy as="div" key={r.id} data-restore-id={r.id}>
            <code>{r.id}</code>
            <VectorCopy as="p">{phases[r.phase] ?? r.phase}</VectorCopy>
            {r.error && (
              <VectorCopy as="p" role="alert">
                {r.error}
              </VectorCopy>
            )}
            {!state.id && r.phase !== 'restored' && (
              <VectorButton type="button" disabled={disabled} onClick={() => void state.resume(r.id)}>
                重试原恢复
              </VectorButton>
            )}
          </VectorCopy>
        ))}
      </section>
      <div className="dialog-actions">
        <VectorButton ref={closeRef} type="button" onClick={onClose}>
          返回编辑
        </VectorButton>
      </div>
    </VectorDialog>
  );
}
