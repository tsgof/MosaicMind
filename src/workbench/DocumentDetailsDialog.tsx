import type { ReactNode } from 'react';
import { useStore } from 'zustand';
import type { Project } from '../domain/core';
import { displayTitle } from '../domain/notes';
import type { WorkspaceStore } from '../state/workspace';
import { VectorButton } from '../ui/VectorButton';
import { DocumentInformation } from './FileDialogs';
import { WorkspaceDialog } from './WorkspaceDialog';
import './documentDetails.css';

export function DocumentDetailsDialog({ store, projects, knowledge, close, copy, onDelete }: {
  store: WorkspaceStore; projects: Project[]; knowledge: ReactNode;
  close(): void; copy(): void;
  onDelete(target: { id: string; revision: number; title: string }): void;
}) {
  const active = useStore(store, s => s.active);
  const unavailable = useStore(store, s => s.busy || s.closing || !!s.session?.composing);
  const invalid = useStore(store, s => s.editorInvalid);
  const saveFailed = useStore(store, s => s.saveStatus === 'error');
  if (!active) return null;
  const remove = () => {
    const current = store.getState();
    if (current.active?.id !== active.id || current.active.deletedAt || current.editorInvalid) return;
    close();
    onDelete({ id: active.id, revision: current.active.revision, title: displayTitle(current.draft?.title ?? active.title) });
  };
  return <WorkspaceDialog title="文档详情" className="document-details" close={close}>
    <div className="document-details-body">
      <DocumentInformation store={store} projects={projects} />
      {knowledge}
    </div>
    <div className="dialog-actions">
      {saveFailed && !invalid && !active.deletedAt && <>
        <VectorButton type="button" disabled={unavailable} onClick={() => void store.getState().save()}>重试保存</VectorButton>
        <VectorButton type="button" disabled={unavailable} onClick={copy}>创建工作区副本</VectorButton>
      </>}
      {active.deletedAt ? <VectorButton type="button" disabled={unavailable} onClick={() => void store.getState().setDeleted(false)}>恢复笔记</VectorButton>
        : <VectorButton type="button" disabled={unavailable || invalid} onClick={remove}>移到回收站</VectorButton>}
      <VectorButton type="button" data-autofocus onClick={close}>关闭</VectorButton>
    </div>
  </WorkspaceDialog>;
}
