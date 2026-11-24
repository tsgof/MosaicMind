import { useEffect, useLayoutEffect, useRef } from 'react';
import { defaultKeymap, historyKeymap } from '@codemirror/commands';
import { EditorView, keymap } from '@codemirror/view';
import { Compartment, EditorState } from '@codemirror/state';
import { DocumentSession } from '../editor/documentSession';
import { createCherryAdapter } from '../editor/cherry/cherryAdapter';
import { importedContent } from '../services/markdownImport';

export function ExternalMarkdownSource({ source, path, editable, onChange, onComposition }: {
  source: string; path: string; editable: boolean; onChange(source: string): void; onComposition(value: boolean): void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const initial = useRef({ source, path });
  const state = useRef({ editable, onChange, onComposition });
  const adapterRef = useRef<ReturnType<typeof createCherryAdapter> | null>(null);
  const compartment = useRef(new Compartment());
  state.current = { editable, onChange, onComposition };
  useLayoutEffect(() => {
    if (!element.current) return;
    const { source, path } = initial.current;
    const content = importedContent(source), date = new Date().toISOString();
    const session = new DocumentSession({ id: crypto.randomUUID(), title: path.split(/[\\/]/u).at(-1)!.slice(0, 200),
      revision: 1, createdAt: date, updatedAt: date, deletedAt: null, excerpt: '', plainText: '', content });
    let composing = false;
    const adapter = createCherryAdapter({ parent: element.current, session, current: () => session,
      editable: () => state.current.editable, composing: () => composing, holdPublication: () => composing,
      changed(draft) { session.apply(draft); if (draft.content.format === 'markdown') state.current.onChange((content.textFormat.bom ? '\ufeff' : '') + draft.content.source); },
      failed() { /* The source history only publishes validated Markdown deltas. */ },
      extensions: [keymap.of([...historyKeymap, ...defaultKeymap]), EditorView.lineWrapping,
        compartment.current.of([EditorView.editable.of(state.current.editable), EditorState.readOnly.of(!state.current.editable)]),
        EditorView.contentAttributes.of({ 'aria-label': '外部 Markdown 正文', role: 'textbox', 'aria-multiline': 'true' }),
        EditorView.domEventObservers({
          compositionstart() { composing = true; state.current.onComposition(true); },
          compositionend() { setTimeout(() => {
            if (adapterRef.current !== adapter) return;
            composing = false; adapter.publish(); state.current.onComposition(false);
          }, 0); },
        })] });
    adapterRef.current = adapter;
    return () => { adapterRef.current = null; adapter.destroy(); };
  }, []);
  useEffect(() => {
    adapterRef.current?.view.dispatch({ effects: compartment.current.reconfigure([EditorView.editable.of(editable), EditorState.readOnly.of(!editable)]) });
  }, [editable]);
  return <div className="external-markdown-source" ref={element} />;
}
