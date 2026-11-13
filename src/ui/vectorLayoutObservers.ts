const listeners = new Set<() => void>();
let observer: MutationObserver | null = null;
const notify = () => {
  for (const listener of listeners) listener();
};

/** One shared font/theme subscription, released with the last SVG label. */
export function observeVectorLayout(listener: () => void) {
  listeners.add(listener);
  if (!observer) {
    observer = new MutationObserver(notify);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    document.fonts?.addEventListener('loadingdone', notify);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      observer?.disconnect();
      observer = null;
      document.fonts?.removeEventListener('loadingdone', notify);
    }
  };
}
