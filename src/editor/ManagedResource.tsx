import { ManagedImageViewer } from './ManagedImageViewer';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { usePreviewImageWidth, type BeginImageResize } from './usePreviewImageWidth';
import { useEffect, useRef, useState } from 'react';
import { managedImageLease, saveManagedAttachment } from '../services/resourceResolver';
import {
  defaultImagePresentation,
  imagePresentationStyle,
  type ImagePresentation,
} from '../domain/markdownImagePresentation';

export function ManagedImage({
  noteId,
  id,
  label,
  presentation = defaultImagePresentation,
  beginResize,
  viewerScope,
}: {
  noteId: string;
  id: string;
  label: string;
  presentation?: ImagePresentation;
  beginResize?: BeginImageResize | undefined;
  viewerScope?: string | undefined;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [opened, setOpened] = useState<string | null>(null);
  const scope = viewerScope === undefined ? null : `${viewerScope}:${noteId}:${id}`;
  const viewing = scope !== null && opened === scope && !!url && !error;
  const retained = visible || viewing;
  useEffect(() => { if (opened !== null && opened !== scope) setOpened(null); }, [opened, scope]);
  const resize = usePreviewImageWidth(host, presentation.align, url && !error ? beginResize : undefined);
  const width = resize.width ?? presentation.width;
  const release = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    if (!host.current) return;
    if (!globalThis.IntersectionObserver) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setVisible(entries.some((entry) => entry.isIntersecting));
      },
      { rootMargin: '160px' },
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!retained) {
      setUrl(null);
      return;
    }
    setUrl(null);
    setError(null);
    const dispose = managedImageLease(noteId, id, (next) => setUrl(next), setError);
    release.current = dispose;
    return () => {
      dispose();
      if (release.current === dispose) release.current = undefined;
    };
  }, [noteId, id, retained, attempt]);
  const image = url && !error && <img
    src={url}
    alt={label}
    decoding="async"
    style={{ width: width ? '100%' : undefined, height: 'auto', maxHeight: 'none' }}
    onError={() => {
      release.current?.();
      setOpened(null);
      setError('图片解码失败；保留源码，可重试或明确选择资源重新插入。');
    }}
  />;
  return (
    <VectorCopy
      as="span"
      className="managed-resource-image"
      ref={host}
      data-resource-id={id}
      style={imagePresentationStyle({ ...presentation, width })}
    >
      {url && !error ? (
        <>
          {viewerScope !== undefined ? <VectorButton type="button" className="preview-image-view-trigger"
            aria-label={`查看图片：${label}`} title="查看大图" aria-haspopup="dialog"
            style={{ width: width ? '100%' : undefined }} onClick={() => setOpened(scope)}>{image}</VectorButton> : image}
          {viewing && <ManagedImageViewer noteId={noteId} id={id} label={label} url={url} close={() => setOpened(null)} />}
          {resize.handle}
        </>
      ) : (
        <span role="status">
          {error ? `图片不可用：${error}` : '受管图片等待显示 / 读取中…'} · {label} · mosaicmind-resource:{id}
        </span>
      )}
      {error && (
        <VectorButton type="button" onClick={() => setAttempt((value) => value + 1)}>
          重试读取图片
        </VectorButton>
      )}
    </VectorCopy>
  );
}
export function ManagedAttachment({
  noteId,
  id,
  children,
  allowed,
}: {
  noteId: string;
  id: string;
  children: React.ReactNode;
  allowed?: (() => boolean) | undefined;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return (
    <VectorCopy as="span" className="managed-resource-attachment" data-resource-id={id}>
      <VectorButton
        type="button"
        className="preview-link"
        disabled={busy}
        title={`受管附件 ${id}；另存副本，不自动执行`}
        onClick={() => {
          if (allowed && !allowed()) return;
          setBusy(true);
          setMessage('等待选择副本位置…');
          void saveManagedAttachment(noteId, id)
            .then((saved) => {
              if (alive.current) setMessage(saved ? '附件副本已保存；未自动打开。' : '已取消另存。');
            })
            .catch((error) => {
              if (alive.current)
                setMessage(
                  `附件不可用 ${id}：${typeof error === 'string' ? error : error instanceof Error ? error.message : '读取或另存失败，请重试。'}`,
                );
            })
            .finally(() => {
              if (alive.current) setBusy(false);
            });
        }}
      >
        {children}（另存附件副本）
      </VectorButton>
      {message && <small role="status">{message}</small>}
    </VectorCopy>
  );
}
