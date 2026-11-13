import { Children, Fragment, cloneElement, createElement, isValidElement, type ReactNode } from 'react';
import { VectorText } from './VectorText';

const labelTags = new Set(['span', 'strong', 'small', 'b', 'em', 'kbd', 'a']);
export function paintVectorLabels(children: ReactNode, wrap = false): ReactNode {
  const result: ReactNode[] = [];
  let text = '',
    sequence = 0;
  const flush = () => {
    if (text)
      result.push(text.trim() ? createElement(VectorText, { key: `text-${sequence++}`, wrap, children: text }) : text);
    text = '';
  };
  for (const child of Children.toArray(children)) {
    if (typeof child === 'string' || typeof child === 'number') {
      text += child;
      continue;
    }
    flush();
    if (
      isValidElement<{ children?: ReactNode; className?: string }>(child) &&
      (child.type === Fragment || (typeof child.type === 'string' && labelTags.has(child.type))) &&
      !child.props.className?.split(/\s+/).includes('sr-only')
    ) {
      result.push(cloneElement(child, {}, paintVectorLabels(child.props.children, wrap)));
    } else result.push(child);
  }
  flush();
  return result;
}
