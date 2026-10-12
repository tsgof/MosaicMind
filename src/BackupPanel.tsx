import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { decodeBackup, MAX_BACKUP_BYTES } from './domain/backup';
import { errorMessage } from './domain/notes';
import type { WorkspaceStore } from './state/workspace';
import { keepDialogFocus } from './lifecycle/dialogFocus';

export interface BackupService {
  export(): Promise<string>;
  restore(file: string, operationId: string): Promise<number>;
}

export function BackupPanel({ store, service, onClose }: { store: WorkspaceStore; service: BackupService; onClose(): void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [candidate, setCandidate] = useState<{ file: string; count: number; trash: number; operationId: string } | null>(null);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [running, setRunning] = useState(false);
  const closing = useStore(store, state => state.closing);
  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    closeRef.current?.focus();
    return () => { dialog?.close(); if (previousFocus instanceof HTMLElement) previousFocus.focus(); };
  }, []);

  const run = async (action: () => Promise<string>) => {
    if (store.getState().busy || store.getState().closing || running) return;
    store.setState({ busy: true });
    setRunning(true); setFailed(false); setMessage('正在处理本地数据…');
    try {
      if (!(await store.getState().save())) throw new Error('Save failed');
      setMessage(await action());
    } catch (error) { setFailed(true); setMessage(errorMessage(error)); }
    finally { store.setState({ busy: false }); setRunning(false); }
  };

  return <dialog ref={dialogRef} className="dialog backup-dialog" aria-labelledby="backup-title" onKeyDown={keepDialogFocus} onCancel={event => { event.preventDefault(); if (!running) onClose(); }}>
    <h2 id="backup-title">本地备份与恢复</h2>
    <p>备份包含所有笔记和回收站内容，不包含应用设置或凭据。文件保存在本机，可自行复制到其他磁盘。</p>
    <button type="button" disabled={running || closing} onClick={() => void run(async () => '备份已写入并回读验证：' + await service.export())}>创建本地备份</button>
    <label className="backup-file">选择备份文件<input aria-label="选择备份文件" type="file" accept=".json" disabled={running || closing} onChange={event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      setCandidate(null);
      if (!file) return;
      void run(async () => {
        if (file.size > MAX_BACKUP_BYTES) throw new Error('File too large');
        const contents = await file.text();
        const payload = await decodeBackup(contents);
        setCandidate({ file: contents, count: payload.notes.length, trash: payload.notes.filter(note => note.deletedAt).length, operationId: crypto.randomUUID() });
        return '文件完整性校验通过。请确认是否恢复。';
      });
    }} /></label>
    {candidate && <div className="restore-confirmation"><p>将恢复 {candidate.count} 篇笔记，其中 {candidate.trash} 篇在回收站。恢复为独立副本，不覆盖当前笔记。</p><button type="button" disabled={running || closing} onClick={() => void run(async () => {
      const count = await service.restore(candidate.file, candidate.operationId);
      setCandidate(null);
      await store.getState().refresh();
      return '恢复完成：' + count + ' 篇独立副本。';
    })}>确认恢复为副本</button></div>}
    {message && <p className="backup-message" role={failed ? 'alert' : 'status'}>{message}</p>}
    <div className="dialog-actions"><button ref={closeRef} type="button" disabled={running} onClick={onClose}>关闭</button></div>
  </dialog>;
}
