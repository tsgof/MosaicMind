import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { verifyManagedImage } from '../services/resourceResolver';
import { VectorButton } from '../ui/VectorButton';
import { WorkspaceDialog } from '../workbench/WorkspaceDialog';
import './managedImageViewer.css';

const scales = [{ value: 0, label: '适应窗口' }, { value: 1, label: '100%' }, { value: 2, label: '200%' }] as const;

export function ManagedImageViewer({ noteId, id, label, url, close }: {
  noteId: string; id: string; label: string; url: string; close(): void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<{ kind: 'loading' | 'ready' } | { kind: 'error'; message: string }>({ kind: 'loading' });
  const [scale, setScale] = useState<(typeof scales)[number]['value']>(0);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    let active = true;
    void verifyManagedImage(noteId, id).then(() => {
      if (active) setStatus({ kind: 'ready' });
    }, reason => {
      if (active) setStatus({ kind: 'error', message: reason instanceof Error ? reason.message : String(reason) });
    });
    return () => { active = false; };
  }, [noteId, id, attempt]);

  return createPortal(<WorkspaceDialog title="查看图片" close={close} className="managed-image-viewer">
    <div className="managed-image-viewer-actions">
      <VectorButton type="button" data-autofocus onClick={close}>关闭</VectorButton>
      <div role="group" aria-label="图片缩放">
        {scales.map(option => <VectorButton key={option.value} type="button" disabled={!width || status.kind !== 'ready'}
          aria-pressed={scale === option.value} onClick={() => setScale(option.value)}>{option.label}</VectorButton>)}
      </div>
    </div>
    {status.kind === 'loading' && <p role="status">正在核实此文档的图片授权…</p>}
    {status.kind === 'error' && <>
      <p role="alert">图片不可用：{status.message}</p>
      <VectorButton type="button" onClick={() => {
        setStatus({ kind: 'loading' }); setScale(0); setWidth(0); setAttempt(value => value + 1);
      }}>重试查看</VectorButton>
    </>}
    {status.kind === 'ready' && <div className="managed-image-viewer-scroll" role="region" tabIndex={0} aria-label="图片查看区域">
      <img src={url} alt={label} data-fit={scale === 0} style={{ width: scale && width ? scale * width : undefined }}
        onLoad={event => setWidth(event.currentTarget.naturalWidth)}
        onError={() => setStatus({ kind: 'error', message: '图片解码失败。' })} />
    </div>}
    <p className="managed-image-viewer-caption">{label}</p>
  </WorkspaceDialog>, document.body);
}
