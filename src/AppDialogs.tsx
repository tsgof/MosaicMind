import { VectorBox } from './ui/VectorBox';
import { VectorToggle } from './ui/VectorToggle';
import { VectorCopy } from './ui/VectorCopy';
import { VectorDialog } from './ui/VectorDialog';
import { VectorButton } from './ui/VectorButton';
import { useEffect, useRef } from 'react';
import { Archive, Paperclip, Star } from 'lucide-react';
import './styles.css';
import { keepDialogFocus } from './lifecycle/dialogFocus';
import type { Asset } from './domain/library';

export function ConfirmDelete({
  title,
  onCancel,
  onConfirm,
}: {
  title: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    cancelRef.current?.focus();
    return () => {
      if (dialog?.open) dialog.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);
  return (
    <VectorDialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="delete-title"
      aria-describedby="delete-description"
      onKeyDown={keepDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <VectorCopy as="h2" id="delete-title">
        移到回收站？
      </VectorCopy>
      <VectorCopy as="p" id="delete-description">
        将“{title}”移到回收站。笔记仍保存在本机，可随时恢复。
      </VectorCopy>
      <div className="dialog-actions">
        <VectorButton ref={cancelRef} type="button" onClick={onCancel}>
          取消
        </VectorButton>
        <VectorButton className="danger" type="button" onClick={onConfirm}>
          移到回收站
        </VectorButton>
      </div>
    </VectorDialog>
  );
}

export function AssetTray({
  assets,
  selected,
  onToggle,
  onDismiss,
  onFavorite,
  onAttach,
  currentNoteId,
}: {
  assets: Asset[];
  selected: string[];
  onToggle: (id: string) => void;
  onDismiss: () => void;
  onFavorite: () => void;
  onAttach: () => void;
  currentNoteId?: string | undefined;
}) {
  if (!assets.length) return null;
  return (
    <VectorBox as="section" className="asset-tray" aria-label="素材收件箱">
      <VectorCopy as="div" className="asset-tray-head">
        <VectorCopy as="strong">素材收件箱</VectorCopy>
        <VectorCopy as="span">{assets.length} 项</VectorCopy>
        <VectorButton type="button" onClick={onFavorite} title="收藏所选">
          <Star size={14} />
        </VectorButton>
        <VectorButton type="button" onClick={onDismiss} title="忽略所选">
          <Archive size={14} />
        </VectorButton>
        {currentNoteId && (
          <VectorButton type="button" onClick={onAttach} title="附加到当前笔记">
            <Paperclip size={14} />
          </VectorButton>
        )}
      </VectorCopy>
      {assets.map((asset) => (
        <VectorBox as="label" key={asset.id} className="asset-row">
          <VectorToggle type="checkbox" checked={selected.includes(asset.id)} onChange={() => onToggle(asset.id)} />
          <VectorCopy as="span" className="asset-kind">
            {asset.kind}
          </VectorCopy>
          <VectorCopy as="strong" title={asset.originalFileName}>
            {asset.originalFileName}
          </VectorCopy>
          <VectorCopy as="small">
            {asset.processingStatus === 'failed' ? '失败，可重试' : asset.processingStatus}
          </VectorCopy>
        </VectorBox>
      ))}
    </VectorBox>
  );
}
