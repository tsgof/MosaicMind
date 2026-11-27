import './markdownImageFloat.css';
import { ManagedImageViewer, type ViewerImage } from './ManagedImageViewer';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { usePreviewImageWidth, type BeginImageResize } from './usePreviewImageWidth';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { managedImageLease, saveManagedAttachment } from '../services/resourceResolver';
import {
  defaultImagePresentation,
  imageDecorationStyle,
  imageFloatSide,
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
  floatActions,
  allowFloat = false,
}: {
  noteId: string;
  id: string;
  label: string;
  presentation?: ImagePresentation;
  beginResize?: BeginImageResize | undefined;
  viewerScope?: string | undefined;
  floatActions?: ReactNode;
  allowFloat?: boolean;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [opened, setOpened] = useState<{ scope: string; selected: ViewerImage; candidates: ViewerImage[] } | null>(null);
  const scope = viewerScope === undefined ? null : `${viewerScope}:${noteId}`;
  const viewing = opened && opened.scope === scope && opened.selected.url === url && !error ? opened : null;
  const retained = visible || viewing !== null;
  const closeViewer = useCallback(() => setOpened(null), []);
  useEffect(() => { if (opened && !viewing) closeViewer(); }, [opened, viewing, closeViewer]);
  const openViewer = (trigger: HTMLButtonElement) => {
    if (!scope || !url) return;
    const selected = { id, label, url };
    const buttons = Array.from(trigger.closest('.markdown-preview-body')?.querySelectorAll<HTMLButtonElement>('button[data-viewer-image]') ?? [])
      .filter(button => button.dataset.viewerScope === scope);
    const index = buttons.indexOf(trigger);
    // Only already mounted images near the selected reference, never a document-wide fetch.
    const candidates = index < 0 ? [selected] : buttons.slice(Math.max(0, index - 2), index + 3).flatMap(button => {
      if (button === trigger) return [selected];
      const image = button.querySelector('img');
      return image?.src.startsWith('blob:') && button.dataset.viewerImage
        ? [{ id: button.dataset.viewerImage, label: image.alt, url: image.src }] : [];
    });
    setOpened({ scope, selected, candidates });
  };
  const resize = usePreviewImageWidth(host, presentation.align, url && !error ? beginResize : undefined);
  const width = resize.width ?? presentation.width;
  const float = allowFloat ? imageFloatSide(presentation.align) : undefined;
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
    style={{ width: width ? '100%' : undefined, height: 'auto', maxHeight: 'none', ...imageDecorationStyle(presentation.decoration) }}
    onError={() => {
      release.current?.();
      setOpened(null);
      setError('图片解码失败；保留源码，可重试或明确选择资源重新插入。');
    }}
  />;
  const media = url && !error && (
    <>
      {viewerScope !== undefined ? <VectorButton type="button" className="preview-image-view-trigger"
        aria-label={`查看图片：${label}`} title="查看大图" aria-haspopup="dialog"
        data-viewer-image={id} data-viewer-scope={scope}
        style={{ width: width ? '100%' : undefined }} onClick={event => openViewer(event.currentTarget)}>{image}</VectorButton> : image}
      {resize.handle}
    </>
  );
  return (
    <VectorCopy
      as="span"
      className="managed-resource-image"
      ref={host}
      data-resource-id={id}
      data-image-float={float}
      style={imagePresentationStyle({ ...presentation, width })}
    >
      {url && !error ? (
        <>
          {float ? <span className="managed-image-media">{media}</span> : media}
          {viewing && <ManagedImageViewer noteId={noteId} selected={viewing.selected} candidates={viewing.candidates} close={closeViewer} />}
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
      {float && floatActions}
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
