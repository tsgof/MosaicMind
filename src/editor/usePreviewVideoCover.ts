import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { managedImageLease } from '../services/resourceResolver';

export function usePreviewVideoCover(host: RefObject<HTMLSpanElement | null>, noteId: string, posterId: string | null, allowed?: () => boolean) {
  const [visible, setVisible] = useState(false);
  const [result, setResult] = useState<{ posterId: string; url?: string; failed?: true } | null>(null);
  const release = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    if (!posterId || !host.current) return;
    if (!globalThis.IntersectionObserver) { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => setVisible(entries.some(entry => entry.isIntersecting)), { rootMargin: '160px' });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [posterId, host]);
  useEffect(() => {
    if (!posterId || !visible || (allowed && !allowed())) { setResult(null); return; }
    setResult(null);
    const dispose = managedImageLease(noteId, posterId,
      url => { if (!allowed || allowed()) setResult({ posterId, url }); },
      () => setResult({ posterId, failed: true }));
    release.current = dispose;
    return () => { dispose(); if (release.current === dispose) release.current = undefined; };
  }, [noteId, posterId, visible, allowed]);
  const decodeFailed = useCallback(() => {
    if (!posterId) return;
    release.current?.();
    setResult({ posterId, failed: true });
  }, [posterId]);
  const current = visible && result?.posterId === posterId ? result : null;
  return { url: current?.url, failed: current?.failed, decodeFailed };
}
