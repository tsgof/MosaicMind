import { createElement, type ComponentPropsWithoutRef, type Ref } from 'react';

type DocumentTag = 'pre' | 'article' | 'blockquote' | 'div';

/** Compatibility wrapper for document consumers. Browser layout is the drawing
 * authority; no measured text projection or second document tree is created. */
export function VectorDocument<T extends DocumentTag = 'pre'>({ as, children, ref, editing: _editing, ...props }: { as?: T; ref?: Ref<HTMLElement>; editing?: boolean } & ComponentPropsWithoutRef<T>) {
  void _editing;
  return createElement(as ?? 'pre', { ...props, ref }, children);
}
