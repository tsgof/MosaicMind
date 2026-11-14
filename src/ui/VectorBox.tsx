import { createElement, useLayoutEffect, type HTMLAttributes, type Ref } from 'react';
import { useVectorFrame } from './useVectorFrame';
import { paintVectorLabels } from './paintVectorLabels';

type BoxTag = 'div' | 'section' | 'header' | 'footer' | 'nav' | 'aside' | 'span' | 'article' | 'label' | 'p';

/** Preserve the original layout/semantic element; SVG paints its CSS frame. */
export function VectorBox({
  as = 'div',
  children,
  className = '',
  ref,
  copy = false,
  ...props
}: HTMLAttributes<HTMLElement> & {
  as?: BoxTag;
  ref?: Ref<HTMLElement>;
  copy?: boolean;
}) {
  const box = useVectorFrame<HTMLElement>('box');
  useLayoutEffect(() => {
    if (typeof ref === 'function') {
      const cleanup = ref(box.current);
      return () => {
        if (typeof cleanup === 'function') cleanup();
        else ref(null);
      };
    }
    if (ref) {
      ref.current = box.current;
      return () => {
        ref.current = null;
      };
    }
  }, [ref, box]);
  return createElement(
    as,
    { ...props, ref: box, className: `vector-box ${className}` },
    copy ? paintVectorLabels(children, true) : children,
  );
}
