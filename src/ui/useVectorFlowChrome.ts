import { useLayoutEffect, useRef, type RefObject } from 'react';
import { attachVectorFrame } from './attachVectorFrame';
import { attachVectorDocument } from './attachVectorDocument';
import './vectorFlowChrome.css';

/** Adapt installed ReactFlow DOM in place. The library retains every node,
 * control, connection handle, pointer capture and keyboard handler. */
export function useVectorFlowChrome<T extends HTMLElement>(existing?: RefObject<T | null>) {
  const ownRef = useRef<T>(null);
  const ref = existing ?? ownRef;
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const frames = new Map<HTMLElement, () => void>();
    const labels = new Map<HTMLElement, ReturnType<typeof attachVectorDocument>>();
    // Standalone map handles are explicit zero-size, opacity:0 layout anchors.
    // They draw no pixels; allocating thousands of SVG/observer pairs would
    // harm its existing virtualized canvas for no visible result.
    const selector = '.react-flow__node-default,.react-flow__controls,.react-flow__controls-button,.react-flow__selection,.react-flow__nodesselection-rect' + (root.matches('.map-canvas') ? '' : ',.react-flow__handle');
    let frame = 0;
    const scan = () => {
      frame = 0;
      for (const [node, dispose] of frames) if (!root.contains(node)) { dispose(); frames.delete(node); }
      for (const [node, dispose] of labels) if (!root.contains(node)) { dispose(); labels.delete(node); }
      root.querySelectorAll<HTMLElement>(selector).forEach(node => {
        const kind = node instanceof HTMLButtonElement ? 'button' : 'box';
        // ReactFlow owns className and rewrites it on selection/lock updates.
        // Restore only absent adapter classes; never replace library classes.
        if (!node.classList.contains(`vector-${kind}`) || !node.classList.contains('vector-flow-chrome')) node.classList.add(`vector-${kind}`, 'vector-flow-chrome');
        if (frames.has(node)) return;
        node.dataset.vectorFlowChrome = 'true';
        const dispose = attachVectorFrame(node, kind);
        frames.set(node, () => { dispose(); node.removeAttribute('data-vector-flow-chrome'); node.classList.remove(`vector-${kind}`, 'vector-flow-chrome'); });
      });
      root.querySelectorAll<HTMLElement>('.react-flow__node-default').forEach(node => {
        if (!labels.has(node)) labels.set(node, attachVectorDocument(node));
      });
      labels.forEach(label => label.refresh());
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(scan); };
    const observer = new MutationObserver(records => {
      if (records.some(record => {
        const node = record.target instanceof Element ? record.target : record.target.parentElement;
        if (node?.closest('svg')) return false;
        if (record.type === 'childList') return [...record.addedNodes, ...record.removedNodes].some(node => !(node instanceof SVGElement));
        return true;
      })) schedule();
    });
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });
    scan();
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame);
      labels.forEach(dispose => dispose()); frames.forEach(dispose => dispose());
    };
  }, [ref]);
  return ref;
}
