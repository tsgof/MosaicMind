import { useLayoutEffect, useRef } from 'react';
import type { markdownSettings } from '../editor/markdownSettings';
import { acquireThumbnail } from '../editor/glass/imageSamples';
import { imageThemeRuntime } from './runtime';
import { paintForeground } from './foreground';

/** Ref-counted palette owner plus a disposable, viewport-only foreground binding. */
export function ImageThemeForeground({ settings }: { settings: typeof markdownSettings }) {
  const anchor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const host = anchor.current?.parentElement; if (!host) return;
    if (typeof ResizeObserver !== 'function') { imageThemeRuntime(settings).report.setState({ limitations: ['环境不支持尺寸观察，保留原前景'] }); return; }
    const runtime = imageThemeRuntime(settings), unmount = runtime.mount();
    let disposed = false, composing = false, timer = 0, generation = 0, restore = () => {}, release = () => {};
    const observe = () => observer.observe(host, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class', 'data-mode', 'data-status'] });
    const paint = async () => {
      if (composing) return;
      const job = ++generation; release(); release = () => {};
      const state = runtime.report.getState(), appearance = settings.getState().value;
      if (state.status === 'computing' || state.status === 'cancelled' || state.status === 'error') return;
      observer.disconnect(); restore(); restore = () => {}; observe();
      if (state.status !== 'ready' || !state.result || !appearance.imageTheme.enabled) return;
      const lease = appearance.backdrop.kind === 'image' && appearance.backdrop.image ? acquireThumbnail(appearance.backdrop.image) : null;
      release = () => lease?.release();
      try {
        const image = lease ? await lease.promise : null;
        if (disposed || composing || job !== generation) return;
        observer.disconnect();
        const painted = paintForeground(host, image, appearance, state.result); restore = painted.restore;
        runtime.report.setState({ diagnostics: painted.diagnostics, limitations: painted.limitations });
      } catch (reason) {
        if (!disposed && job === generation) runtime.report.setState({ limitations: ['前景保留原色：' + String(reason)] });
      } finally { lease?.release(); if (!disposed) observe(); }
    };
    const schedule = () => { if (!disposed) { window.clearTimeout(timer); timer = window.setTimeout(() => { void paint(); }, 80); } };
    const startComposition = () => { composing = true; generation++; };
    const endComposition = () => { composing = false; schedule(); };
    const observer = new MutationObserver(schedule), resize = new ResizeObserver(schedule);
    observe(); resize.observe(host);
    const unsubscribe = runtime.report.subscribe((next, old) => { if (next.result !== old.result || next.status !== old.status) schedule(); });
    const unsubSettings = settings.subscribe(schedule);
    host.addEventListener('scroll', schedule, true);
    host.addEventListener('compositionstart', startComposition, true); host.addEventListener('compositionend', endComposition, true); schedule();
    return () => { disposed = true; generation++; clearTimeout(timer); observer.disconnect(); resize.disconnect(); unsubscribe(); unsubSettings(); host.removeEventListener('scroll', schedule, true);
      host.removeEventListener('compositionstart', startComposition, true); host.removeEventListener('compositionend', endComposition, true); release(); restore(); unmount(); };
  }, [settings]);
  return <span ref={anchor} hidden aria-hidden="true" />;
}
