import { createElement, useLayoutEffect, useRef, type ComponentPropsWithoutRef, type Ref } from 'react';
import { documentVectorBlocks } from './documentVectorBlocks';
import { attachVectorDocument } from './attachVectorDocument';
import './vectorDocument.css';

type DocumentTag = 'pre' | 'article' | 'blockquote' | 'div';

/** SVG projection of native layout. Read-only strings may use layout blocks;
 * editable DOM stays intact. This never handles keys or writes source text. */
export function VectorDocument<T extends DocumentTag = 'pre'>({ as, children, ref: forwarded, editing = false, ...props }: { as?: T; ref?: Ref<HTMLElement>; editing?: boolean } & ComponentPropsWithoutRef<T>) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (typeof forwarded === 'function') {
      const cleanup = forwarded(ref.current);
      return () => { if (typeof cleanup === 'function') cleanup(); else forwarded(null); };
    }
    if (forwarded) { forwarded.current = ref.current; return () => { forwarded.current = null; }; }
  }, [forwarded]);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || typeof Range.prototype.getBoundingClientRect !== 'function') return;
    return attachVectorDocument(root, editing);
  }, [editing]);
  return createElement(as ?? 'pre', { ...props, ref }, editing ? children : documentVectorBlocks(children));
}
