import { createElement, type HTMLAttributes, type Ref } from 'react';
import './vector.css';
type BoxTag = 'div' | 'section' | 'header' | 'footer' | 'nav' | 'aside' | 'span' | 'article' | 'label' | 'p';
/** Retain call-site semantics and CSS without a measured drawing adapter. */
export function VectorBox({as='div',children,className='',ref,copy,...props}:HTMLAttributes<HTMLElement> & {as?:BoxTag;ref?:Ref<HTMLElement>;copy?:boolean}) {
  void copy;
  return createElement(as,{...props,ref,className: `vector-box ${className}`},children);
}
