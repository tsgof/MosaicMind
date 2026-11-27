import { useLayoutEffect } from 'react';
import type { Text } from '@codemirror/state';
import { validMapping } from '../markdownDerived';
import { nativeMarkdownElement } from '../markdownInputFocus';
import { previewLocations } from '../markdownScroll';
import { visiblePreviewTarget } from '../previewDisclosureTarget';
import { sourceOffsetMapper } from '../sourceChanges';
import type { useCherryController } from './useCherryController';
import './previewSourceHighlight.css';

export function usePreviewSourceHighlight({ analysis, analysisError, mode, pane, view, store, composing }: Pick<
  ReturnType<typeof useCherryController>, 'analysis' | 'analysisError' | 'mode' | 'pane' | 'view' | 'store' | 'composing'
>) {
  useLayoutEffect(() => {
    const editor = view.current, preview = pane.current;
    const blocks = analysis?.analysis.derived?.blocks;
    if (mode !== 'split' || !editor || !preview || analysisError || !blocks?.length) return;
    let marked: HTMLElement | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let mappedDoc: Text | undefined;
    let mapOffset: ReturnType<typeof sourceOffsetMapper> | undefined;
    const clear = () => {
      clearTimeout(timer);
      marked?.classList.remove('cherry-highlight-line');
      marked = undefined;
    };
    const keyup = (event: KeyboardEvent) => {
      const { session, closing } = store.getState();
      if (event.isComposing || event.keyCode === 229 || composing.current || editor.compositionStarted ||
          !session || session.composing || closing || !validMapping(analysis, session.noteId, session.localVersion) ||
          event.target !== editor.contentDOM && event.target !== nativeMarkdownElement(editor)) return;
      const content = session.draft.content;
      if (content.format !== 'markdown') return;
      const { doc, selection } = editor.state;
      if (doc !== mappedDoc) {
        mappedDoc = doc;
        try { mapOffset = sourceOffsetMapper(content.source, doc); }
        catch { mapOffset = undefined; }
      }
      if (!mapOffset) { clear(); return; }
      const offset = mapOffset(selection.main.head);
      const block = blocks.find(item => item.start <= offset && offset <= item.end);
      if (marked?.isConnected && marked.dataset.sourceStart === String(block?.start) && visiblePreviewTarget(marked) === marked) return;
      const target = block && previewLocations(preview).get(block.start);
      if (!target || visiblePreviewTarget(target) !== target) { clear(); return; }
      if (marked === target) return;
      clear();
      marked = target;
      target.classList.add('cherry-highlight-line');
      timer = setTimeout(clear, 1000);
    };
    const unsubscribe = store.subscribe(({ session }) => {
      if (!session || !validMapping(analysis, session.noteId, session.localVersion)) clear();
    });
    editor.dom.addEventListener('keyup', keyup);
    editor.dom.addEventListener('compositionstart', clear);
    return () => {
      editor.dom.removeEventListener('keyup', keyup);
      editor.dom.removeEventListener('compositionstart', clear);
      unsubscribe();
      clear();
    };
  }, [analysis, analysisError, mode, pane, view, store, composing]);
}
