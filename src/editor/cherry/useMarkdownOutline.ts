import { useEffect, useRef, useState, type RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import type { MarkdownParseResult } from '../../services/markdownPipeline';
import { validMapping, type OutlineEntry } from '../markdownDerived';
import { fullNativeMarkdownElement } from '../markdownInputFocus';
import { visiblePreviewDetailTarget } from '../previewDetailTarget';
import { previewLocations } from '../markdownScroll';
import type { WorkspaceStore } from '../../state/workspace';

/** Observe current source selection / visible heading without dispatching edits,
 * stealing focus, or scrolling the document when the active item changes. */
export function useMarkdownOutline({ analysis, mode, view, pane, store, compatibleInput, navigationEntries, owner }: {
  analysis: MarkdownParseResult | null; mode: 'source' | 'split' | 'live' | 'preview';
  view: RefObject<EditorView | null>; pane: RefObject<HTMLDivElement | null>; store: WorkspaceStore; compatibleInput: boolean;
  navigationEntries?: OutlineEntry[]; owner?: { current: 'source' | 'preview' };
}) {
  const [active, setActive] = useState<string | null>(null);
  const previous = useRef<MarkdownParseResult | null>(null);
  const session = store.getState().session;
  if (analysis) previous.current = analysis;
  const current = previous.current?.noteId === session?.noteId ? previous.current : null;
  useEffect(() => {
    const editor = view.current, preview = pane.current, entries = navigationEntries ?? analysis?.analysis.derived?.outline;
    if (!editor || !preview || !entries?.length) return;
    let frame = 0, side: 'source' | 'preview' | 'selection' = mode === 'preview' || mode === 'split' && owner?.current === 'preview' ? 'preview' : 'selection';
    let followingSelection = false;
    let mirror: HTMLDivElement | null = null, mirrorSignature = '';
    const markers: HTMLSpanElement[] = [];
    const valid = () => {
      const session = store.getState().session;
      return session && validMapping(analysis, session.noteId, session.localVersion);
    };
    const nativeHeading = (input: HTMLTextAreaElement) => {
      // Match the existing native input's browser-measured mirror approach.
      // Build only on native scroll, and reuse until source/layout changes.
      const style = getComputedStyle(input), signature = `${input.clientWidth}/${input.wrap}/${style.cssText}/${style.font}/${style.lineHeight}/${style.tabSize}`;
      if (!mirror || mirrorSignature !== signature) {
        mirror?.remove(); markers.length = 0;
        mirror = document.createElement('div'); mirror.ariaHidden = 'true'; mirror.inert = true;
        for (const property of ['font', 'line-height', 'padding', 'border', 'box-sizing', 'tab-size', 'overflow-wrap', 'word-break', 'white-space', 'letter-spacing']) mirror.style.setProperty(property, style.getPropertyValue(property));
        Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', pointerEvents: 'none', top: '0', left: '0', width: `${input.clientWidth}px`, whiteSpace: input.wrap === 'off' ? 'pre' : 'pre-wrap' });
        let offset = 0;
        for (const entry of entries) {
          const position = editor.state.doc.line(entry.line).from;
          mirror.append(document.createTextNode(editor.state.sliceDoc(offset, position)));
          const marker = document.createElement('span'); marker.textContent = '\u200b'; mirror.append(marker); markers.push(marker); offset = position;
        }
        mirror.append(document.createTextNode(editor.state.sliceDoc(offset)));
        document.body.append(mirror); mirrorSignature = signature;
      }
      let selected = entries[0]!;
      for (let index = 0; index < markers.length; index++) {
        if (markers[index]!.offsetTop > input.scrollTop + 24) break;
        selected = entries[index]!;
      }
      return selected.key;
    };
    const update = () => {
      frame = 0; if (!valid()) return;
      let key = entries[0]!.key;
      if (side === 'preview') {
        const top = preview.getBoundingClientRect().top, locations = previewLocations(preview);
        for (const entry of entries) {
          const element = locations.get(entry.start);
          if (visiblePreviewDetailTarget(element) !== element) continue;
          if (element && element.getBoundingClientRect().top > top + 32) break;
          if (element) key = entry.key;
        }
      } else {
        const native = fullNativeMarkdownElement(editor);
        if (side === 'source' && native && mode !== 'live') key = nativeHeading(native);
        else {
          const position = side === 'selection' ? editor.state.selection.main.head : editor.lineBlockAtHeight(editor.scrollDOM.scrollTop + 16).from;
          const line = editor.state.doc.lineAt(position).number;
          for (const entry of entries) { if (entry.line > line) break; key = entry.key; }
        }
      }
      setActive(key);
    };
    const queue = (next: typeof side) => { side = next; cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    const sourceScroll = (event: Event) => { if (mode !== 'preview' && (!owner || owner.current === 'source') && (event.target === editor.scrollDOM || event.target === fullNativeMarkdownElement(editor))) queue(followingSelection ? 'selection' : 'source'); };
    const previewScroll = () => { if ((mode === 'preview' || mode === 'split') && (!owner || mode === 'preview' || owner.current === 'preview')) queue('preview'); };
    const selection = () => { if (mode !== 'preview') { if (owner) owner.current = 'source'; followingSelection = true; queue('selection'); } };
    const userScroll = () => { followingSelection = false; if (owner) owner.current = 'source'; };
    const userPreview = () => { if (owner) owner.current = 'preview'; followingSelection = false; queue('preview'); };
    editor.dom.addEventListener('scroll', sourceScroll, true); editor.dom.addEventListener('markdown-outline-selection', selection);
    preview.addEventListener('scroll', previewScroll);
    for (const event of ['wheel', 'pointerdown', 'keydown']) editor.dom.addEventListener(event, userScroll, true);
    for (const event of ['wheel', 'pointerdown', 'keydown']) preview.addEventListener(event, userPreview, true);
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => queue(side));
    resize?.observe(preview); resize?.observe(editor.dom);
    queue(side);
    return () => {
      cancelAnimationFrame(frame); mirror?.remove(); resize?.disconnect();
      editor.dom.removeEventListener('scroll', sourceScroll, true); editor.dom.removeEventListener('markdown-outline-selection', selection); preview.removeEventListener('scroll', previewScroll);
      for (const event of ['wheel', 'pointerdown', 'keydown']) editor.dom.removeEventListener(event, userScroll, true);
      for (const event of ['wheel', 'pointerdown', 'keydown']) preview.removeEventListener(event, userPreview, true);
    };
  }, [analysis, mode, view, pane, store, compatibleInput, navigationEntries, owner]);
  return { active, entries: current?.analysis.derived?.outline ?? [] };
}
