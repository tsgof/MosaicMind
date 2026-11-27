import { useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { externalMp4Url } from '../domain/markdownExternalVideo';
import { loadConfirmedExternalVideo } from '../services/externalVideo';
import { VectorButton } from '../ui/VectorButton';
import { WorkspaceDialog } from '../workbench/WorkspaceDialog';
import { ExternalVideoScope } from './externalVideoScope';
import { MarkdownMediaScope } from './markdownMediaScope';
import './markdownMedia.css';

export function PreviewExternalVideo({ raw, label, fallback }: { raw: string; label: string; fallback: ReactNode }) {
  const scope = useContext(ExternalVideoScope);
  const enabled = useContext(MarkdownMediaScope);
  const url = externalMp4Url(raw);
  if (!scope || !enabled || !url) return fallback;
  return <ExternalVideoPlayer key={`${scope.key}:${url.href}`} current={scope.current} url={url} label={label} />;
}

type Loading = ReturnType<typeof loadConfirmedExternalVideo>;
function ExternalVideoPlayer({ current, url, label }: { current(): boolean; url: URL; label: string }) {
  const [review, setReview] = useState(false);
  const [status, setStatus] = useState<{ loading?: boolean; url?: string; error?: string }>({});
  const active = useRef<Loading | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const name = useId();
  const stop = useCallback(() => {
    if (player.current) {
      player.current.pause(); player.current.removeAttribute('src'); player.current.load();
    }
    active.current?.release(); active.current = null;
  }, []);
  useEffect(() => {
    const hidden = () => {
      if (document.hidden || !root.current?.getClientRects().length || root.current.closest('details:not([open])')) {
        stop(); setStatus({}); setReview(false);
      }
    };
    document.addEventListener('visibilitychange', hidden);
    document.addEventListener('toggle', hidden, true);
    document.addEventListener('change', hidden, true);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      document.removeEventListener('toggle', hidden, true);
      document.removeEventListener('change', hidden, true);
      stop();
    };
  }, [stop]);
  const fail = (error: unknown) => {
    stop();
    setStatus({ error: typeof error === 'string' ? error : error instanceof Error ? error.message : '视频加载失败。' });
  };
  const start = () => {
    setReview(false);
    if (!current() || document.hidden || active.current) return;
    try {
      const task = active.current = loadConfirmedExternalVideo(url.href);
      setStatus({ loading: true });
      void task.ready.then(objectUrl => {
        if (active.current !== task) return;
        if (!objectUrl || !current() || document.hidden) { stop(); setStatus({}); return; }
        setStatus({ url: objectUrl });
      }, error => { if (active.current === task) fail(error); });
    } catch (error) { fail(error); }
  };
  return <div ref={root} className="markdown-inline-media" role="group" aria-labelledby={name}>
    <span id={name} className="markdown-inline-media-name">{label}</span>
    <bdi>{url.hostname}</bdi>
    <VectorButton type="button" onClick={event => {
      if (!event.nativeEvent.isTrusted) return;
      if (active.current) { stop(); setStatus({}); }
      else if (current()) setReview(true);
    }}>{status.loading ? '取消加载' : status.url ? '关闭播放器' : status.error ? '重试加载外链视频…' : '加载外链视频…'}</VectorButton>
    {status.loading && <span role="status">正在加载外链视频…</span>}
    {status.error && <span role="status">{status.error}</span>}
    {status.url && <video ref={element => { player.current = element; if (element) element.disableRemotePlayback = true; }}
      src={status.url} controls controlsList="nodownload" disablePictureInPicture playsInline preload="metadata" aria-label="外链视频播放器"
      onError={() => fail('无法解码此 MP4。')} />}
    {review && <WorkspaceDialog title="加载外链视频" description="只连接下方视频来源，不请求封面，不会自动播放。" close={() => setReview(false)}>
      <p className="markdown-inline-media-name"><bdi>{url.href}</bdi></p>
      <div className="dialog-actions">
        <VectorButton type="button" data-autofocus onClick={() => setReview(false)}>取消</VectorButton>
        <VectorButton type="button" onClick={event => { if (event.nativeEvent.isTrusted) start(); }}>确认加载</VectorButton>
      </div>
    </WorkspaceDialog>}
  </div>;
}
