import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { changeImageTheme } from '../application/imageThemeTool';
import type { markdownSettings } from '../editor/markdownSettings';
import { VectorPaintInput } from '../ui/VectorPaintInput';

const seedSettleMs = 180;

/** Color input can emit a stream while the native picker is open. Keep its
 * swatch responsive without refitting the window or persisting every sample. */
export function ThemeSeedPicker({ settings, seed }: { settings: typeof markdownSettings; seed: string }) {
  const [candidate, setCandidate] = useState<{ base: string; color: string } | null>(null);
  const pending = useRef<{ base: string; color: string; timer: number } | null>(null);
  const take = useCallback(() => {
    const next = pending.current;
    if (next) window.clearTimeout(next.timer);
    pending.current = null;
    return next;
  }, []);
  const commit = useCallback(() => {
    const next = take(), current = settings.getState().value.imageTheme;
    if (next && current.enabled && current.seed === next.base && next.color !== current.seed) {
      void changeImageTheme(settings, { kind: 'settings', value: { ...current, seed: next.color } });
    }
  }, [settings, take]);

  useLayoutEffect(() => {
    const unsubscribe = settings.subscribe((state, previous) => {
      const current = state.value.imageTheme, old = previous.value.imageTheme;
      if (current.enabled !== old.enabled || current.seed !== old.seed) {
        take();
        // The renderer may be about to unmount the picker (override off).
        if (current.enabled && current.seed) setCandidate(null);
      }
    });
    return () => { unsubscribe(); commit(); };
  }, [settings, take, commit]);

  return <VectorPaintInput type="color" aria-label="主题种子颜色" value={candidate?.base === seed ? candidate.color : seed}
    onChange={event => {
      const color = event.currentTarget.value;
      if (pending.current?.color === color) return;
      take();
      setCandidate(color === seed ? null : { base: seed, color });
      if (color !== seed) pending.current = { base: seed, color, timer: window.setTimeout(commit, seedSettleMs) };
    }} />;
}
