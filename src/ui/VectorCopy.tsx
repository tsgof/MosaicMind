import { createElement, type ComponentPropsWithRef } from 'react';
import { paintVectorLabels } from './paintVectorLabels';

type CopyTag =
  | 'p'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'span'
  | 'strong'
  | 'small'
  | 'dt'
  | 'dd'
  | 'legend'
  | 'summary'
  | 'label'
  | 'li'
  | 'th'
  | 'td'
  | 'caption'
  | 'time'
  | 'b'
  | 'em'
  | 'kbd'
  | 'a'
  | 'div';

/** Display copy only. Editors, source/code, inputs and selection logic stay native. */
export function VectorCopy<T extends CopyTag = 'p'>({ as, children, ...props }: { as?: T } & ComponentPropsWithRef<T>) {
  return createElement(as ?? 'p', props, paintVectorLabels(children, true));
}
