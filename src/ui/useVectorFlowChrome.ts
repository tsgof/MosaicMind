import { useRef, type RefObject } from 'react';
import './vectorFlowChrome.css';
/** Keep ReactFlow's node, handle, focus and selection painting and the theme. */
export function useVectorFlowChrome<T extends HTMLElement>(existing?: RefObject<T | null>) {
  const ownRef = useRef<T>(null);
  return existing ?? ownRef;
}
