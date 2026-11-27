import { useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { loadManagedMedia } from '../services/managedMedia';
import type { MarkdownMediaMime } from '../domain/markdownMedia';
import { mimeFromMarkdownMediaTitle, posterUriFromMarkdownMediaTitle } from '../domain/markdownMedia';
import { resourceId } from '../domain/resourceIdentity';
import { usePreviewVideoCover } from './usePreviewVideoCover';
import { PreviewVideoCoverAction } from './PreviewVideoCoverAction';
import { VectorButton } from '../ui/VectorButton';
import { ManagedAttachment } from './ManagedResource';
import { MarkdownMediaScope } from './markdownMediaScope';
import './markdownMedia.css';

type Attachment = { noteId: string; id: string; children: ReactNode; allowed?: (() => boolean) | undefined };

export function PreviewResourceLink({ title, from, ...attachment }: Attachment & { title: unknown; from?: number | undefined }) {
  const mime = mimeFromMarkdownMediaTitle(title);
  const enabled = useContext(MarkdownMediaScope);
  const posterId = resourceId(posterUriFromMarkdownMediaTitle(title) ?? '');
  return mime && enabled
    ? <InlineMedia key={`${attachment.noteId}:${attachment.id}:${mime}`} mime={mime} from={from} posterId={posterId} {...attachment} />
    : <ManagedAttachment {...attachment} />;
}

function InlineMedia({ noteId, id, mime, from, posterId, children, allowed }: Attachment & {
  mime: MarkdownMediaMime; from: number | undefined; posterId: string | null;
}) {
  const [state, setState] = useState<{ loading?: boolean; url?: string; error?: string }>({});
  const root = useRef<HTMLSpanElement>(null);
  const player = useRef<HTMLMediaElement>(null);
  const cover = usePreviewVideoCover(root, noteId, posterId, allowed);
  const release = useRef<(() => void) | undefined>(undefined);
  const nameId = useId();
  const video = mime === 'video/mp4';
  const label = video ? '视频' : '音频';
  const bindPlayer = useCallback((element: HTMLMediaElement | null) => {
    const previous = player.current;
    if (!element && previous) { previous.pause(); previous.removeAttribute('src'); previous.load(); }
    if (element) element.disableRemotePlayback = true;
    player.current = element;
  }, []);
  const stop = useCallback(() => {
    const element = player.current;
    if (element) { element.pause(); element.removeAttribute('src'); element.load(); }
    release.current?.();
    release.current = undefined;
  }, []);
  useEffect(() => {
    const stopIfHidden = () => {
      const host = root.current;
      if (release.current && (document.hidden || !host?.getClientRects().length || host.closest('details:not([open])'))) {
        stop(); setState({});
      }
    };
    document.addEventListener('visibilitychange', stopIfHidden);
    document.addEventListener('change', stopIfHidden, true);
    document.addEventListener('toggle', stopIfHidden, true);
    return () => {
      document.removeEventListener('visibilitychange', stopIfHidden);
      document.removeEventListener('change', stopIfHidden, true);
      document.removeEventListener('toggle', stopIfHidden, true);
      stop();
    };
  }, [stop]);
  const start = () => {
    if (release.current || (allowed && !allowed())) return;
    const fail = (error: string) => { stop(); setState({ error }); };
    try {
      release.current = loadManagedMedia(noteId, id, mime, url => {
        if (allowed && !allowed()) { stop(); setState({}); }
        else setState({ url });
      }, fail);
      setState({ loading: true });
    } catch (error) { fail(error instanceof Error ? error.message : '读取媒体失败，请重试。'); }
  };
  const unavailable = () => { if (release.current) { stop(); setState({ error: `无法解码此${label}，可另存副本。` }); } };
  const active = state.url || state.loading;
  return <span ref={root} className="markdown-inline-media" role="group" aria-labelledby={nameId}>
    <span id={nameId} className="markdown-inline-media-name">{children}</span>
    <VectorButton type="button" onClick={active ? () => { stop(); setState({}); } : start}>
      {state.loading ? '取消加载' : state.url ? '关闭播放器' : state.error ? `重试加载${label}` : `加载${label}`}
    </VectorButton>
    {state.loading && <span role="status">正在读取{label}…</span>}
    {video && !state.url && cover.url && <img className="markdown-video-cover" src={cover.url} alt="视频封面" decoding="async" onError={cover.decodeFailed} />}
    {video && cover.failed && <span role="status">封面不可用，仍可加载视频。</span>}
    {state.url && (video ? <video ref={bindPlayer} aria-label="正文视频播放器" src={state.url} poster={cover.url} controls controlsList="nodownload" disablePictureInPicture playsInline preload="metadata" onError={unavailable} />
      : <audio ref={bindPlayer} aria-label="正文音频播放器" src={state.url} controls controlsList="nodownload" preload="metadata" onError={unavailable} />)}
    {state.error && <span role="alert">{state.error}</span>}
    {video && <PreviewVideoCoverAction from={from} posterId={posterId} />}
    <ManagedAttachment noteId={noteId} id={id} allowed={allowed}>媒体文件</ManagedAttachment>
  </span>;
}
