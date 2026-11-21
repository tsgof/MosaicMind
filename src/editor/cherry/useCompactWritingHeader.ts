import { useLayoutEffect, useState, type RefObject } from 'react';

/** Keep keyboard order aligned with the visible rows, measured in the editor container. */
export function useCompactWritingHeader(panel: RefObject<HTMLElement | null>, enabled: boolean) {
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const element = panel.current;
    if (!enabled || !element) return;
    const update = () => setCompact(element.clientWidth < 920);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [panel, enabled]);
  return enabled && compact;
}
