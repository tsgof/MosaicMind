import { useEffect,useRef } from 'react';
import { Archive,Paperclip,Star } from 'lucide-react';
import './styles.css';
import { keepDialogFocus } from './lifecycle/dialogFocus';
import type { Asset } from './domain/library';

export function ConfirmDelete({ title, onCancel, onConfirm }: { title: string; onCancel: () => void; onConfirm: () => void }) {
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
    <dialog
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
      <h2 id="delete-title">移到回收站？</h2>
      <p id="delete-description">将“{title}”移到回收站。笔记仍保存在本机，可随时恢复。</p>
      <div className="dialog-actions">
        <button ref={cancelRef} type="button" onClick={onCancel}>
          取消
        </button>
        <button className="danger" type="button" onClick={onConfirm}>
          移到回收站
        </button>
      </div>
    </dialog>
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
    <section className="asset-tray" aria-label="素材收件箱">
      <div className="asset-tray-head">
        <strong>素材收件箱</strong>
        <span>{assets.length} 项</span>
        <button type="button" onClick={onFavorite} title="收藏所选">
          <Star size={14} />
        </button>
        <button type="button" onClick={onDismiss} title="忽略所选">
          <Archive size={14} />
        </button>
        {currentNoteId && (
          <button type="button" onClick={onAttach} title="附加到当前笔记">
            <Paperclip size={14} />
          </button>
        )}
      </div>
      {assets.map((asset) => (
        <label key={asset.id} className="asset-row">
          <input type="checkbox" checked={selected.includes(asset.id)} onChange={() => onToggle(asset.id)} />
          <span className="asset-kind">{asset.kind}</span>
          <strong title={asset.originalFileName}>{asset.originalFileName}</strong>
          <small>{asset.processingStatus === 'failed' ? '失败，可重试' : asset.processingStatus}</small>
        </label>
      ))}
    </section>
  );
}
