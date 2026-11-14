import { useLayoutEffect, useRef } from 'react';
import { attachVectorFrame } from './attachVectorFrame';

export function useVectorFrame<T extends HTMLElement>(kind: 'button' | 'box') {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    if (ref.current && typeof ResizeObserver !== 'undefined') return attachVectorFrame(ref.current, kind);
  }, [kind]);
  return ref;
}
