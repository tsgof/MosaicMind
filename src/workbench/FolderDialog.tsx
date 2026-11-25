import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { WorkspaceStore } from '../state/workspace';
import { keepDialogFocus } from '../lifecycle/dialogFocus';
import { VectorField } from '../ui/VectorField';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorDialog } from '../ui/VectorDialog';
import { VectorButton } from '../ui/VectorButton';

export function FolderDialog({
  mode,
  name,
  onClose,
  store,
}: {
  mode: 'create' | 'rename' | 'delete';
  name: string;
  onClose(): void;
  store: WorkspaceStore;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(name);
  const targetFolder = useRef(store.getState().folderId);
  const composing = useRef(false);
  const { organizationBusy, organizationError } = useStore(
    store,
    useShallow((s) => ({ organizationBusy: s.organizationBusy, organizationError: s.organizationError })),
  );
  useEffect(() => {
    const previous = document.activeElement;
    const node = dialog.current;
    node?.showModal();
    node?.querySelector<HTMLElement>(mode === 'delete' ? 'button' : 'input,button')?.focus();
    return () => {
      if (node?.open) node.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [mode]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (composing.current) return;
    if (mode === 'create') await store.getState().createFolder(value);
    else if (targetFolder.current) {
      if (mode === 'rename') await store.getState().renameFolder(targetFolder.current, value);
      else await store.getState().deleteFolder(targetFolder.current);
    }
    if (!store.getState().organizationError) onClose();
  };
  const cancel = () => {
    if (!organizationBusy) {
      store.getState().dismissOrganizationError();
      onClose();
    }
  };
  return (
    <VectorDialog
      ref={dialog}
      className="dialog folder-dialog"
      aria-labelledby="folder-dialog-title"
      onKeyDown={keepDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      <form
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (composing.current || event.nativeEvent.isComposing || event.keyCode === 229))
            event.preventDefault();
        }}
        onSubmit={(event) => void submit(event)}
      >
        <VectorCopy as="h2" id="folder-dialog-title">
          {mode === 'create' ? '新建文件夹' : mode === 'rename' ? '重命名文件夹' : '删除文件夹？'}
        </VectorCopy>
        {mode === 'delete' ? (
          <VectorCopy as="p">
            删除“{name}
            ”后，其中的文档（含回收站）移回未分类，收藏保留。不会删除正文或历史。存在子文件夹或素材引用时拒绝删除。
          </VectorCopy>
        ) : (
          <VectorCopy as="label">
            文件夹名称
            <VectorField
              aria-label="文件夹名称"
              maxLength={200}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </VectorCopy>
        )}
        {organizationError && (
          <VectorCopy as="p" role="alert">
            {organizationError} 可再次提交重试。
          </VectorCopy>
        )}
        <div className="dialog-actions">
          <VectorButton type="button" disabled={organizationBusy} onClick={cancel}>
            取消
          </VectorButton>
          <VectorButton type="submit" disabled={organizationBusy}>
            {organizationBusy ? '正在整理…' : mode === 'delete' ? '确认删除文件夹' : '保存文件夹'}
          </VectorButton>
        </div>
      </form>
    </VectorDialog>
  );
}
