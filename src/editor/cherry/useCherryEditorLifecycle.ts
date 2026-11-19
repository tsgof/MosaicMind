import { selectionChangedEvent } from './markdownSelectionTarget';
import { closeBrackets,closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap,historyKeymap,insertNewlineAndIndent,redoDepth,undoDepth } from '@codemirror/commands';
import { deleteMarkupBackward,markdown,markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle,indentUnit,syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { quickTargetHighlight } from './quickTargetHighlight';
import { drawSelection,EditorView,highlightActiveLine,keymap,lineNumbers,type KeyBinding } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { cherryInsertNewlineContinueMarkup } from '@mosaicmind/cherry-editor/markdown-enter';
import { isTauri } from '@tauri-apps/api/core';
import type * as React from 'react';
import { useEffect } from 'react';
import { attachMarkdownEditor } from '../../application/editorPort';
import { markdownCommand } from '../markdownCommands';
import { sourceStats } from '../markdownDerived';
import { liveMarkdown } from '../markdownLive';
import { markdownPlainRuns } from '../markdownPlainRuns';
import { connectMarkdownScroll } from '../markdownScroll';
import { markdownSearch } from '../markdownSearch';
import type { markdownSettings } from '../markdownSettings';
import { indentString } from '../markdownSettings';
import { nativeMarkdownInput,needsNativeMarkdownInput } from '../nativeMarkdownInput';
import { createCherryAdapter } from './cherryAdapter';
import { cherryMarkdownSyntax } from './cherryMarkdownSyntax';
import './markdownToc.css';
import type { WorkspaceStore } from '../../state/workspace';
import type { Compartment, Extension } from '@codemirror/state';
import type { SourceStats } from '../markdownDerived';
import type { MarkdownParseResult } from '../../services/markdownPipeline';

type DisplayMode = 'source' | 'split' | 'live' | 'preview';
interface CherryEditorLifecycleContext {
store: WorkspaceStore;
parent: React.RefObject<HTMLDivElement | null>;
liveExtension: React.RefObject<Extension>;
modeRef: React.RefObject<DisplayMode>;
composing: React.RefObject<boolean>;
settings: typeof markdownSettings;
setNotice: React.Dispatch<React.SetStateAction<string>>;
canEdit: React.RefObject<boolean>;
displayConfig: React.RefObject<Compartment>;
indentConfig: React.RefObject<Compartment>;
tabStep: (target: EditorView, shift: boolean) => boolean;
appearanceConfig: React.RefObject<Compartment>;
editable: React.RefObject<Compartment>;
disabled: boolean;
inputConfig: React.RefObject<Compartment>;
compatibleInput: boolean;
setDepth: React.Dispatch<React.SetStateAction<{ undo: number; redo: number; }>>;
setSelectionStats: React.Dispatch<React.SetStateAction<SourceStats | null>>;
view: React.RefObject<EditorView | null>;
tablePatch: React.RefObject<((patches: readonly { from: number; to: number; expected: string; insert: string; }[]) => boolean) | null>;
appliedInput: React.RefObject<boolean | null>;
pane: React.RefObject<HTMLDivElement | null>;
analysisRef: React.RefObject<MarkdownParseResult | null>;
scrollSyncHeld: React.RefObject<boolean>;
}
export function useCherryEditorLifecycle({store, parent, liveExtension, modeRef, composing, settings, setNotice, canEdit, displayConfig, indentConfig, tabStep, appearanceConfig, editable, disabled, inputConfig, compatibleInput, setDepth, setSelectionStats, view, tablePatch, appliedInput, pane, analysisRef, scrollSyncHeld}: CherryEditorLifecycleContext) {
useEffect(() => {
    const session = store.getState().session;
    if (!parent.current || !session || session.draft.content.format !== 'markdown') return;
    liveExtension.current = liveMarkdown({ noteId: session.noteId,
      current: () => store.getState().session === session && modeRef.current === 'live' && !store.getState().closing,
      composing: () => composing.current || session.composing,
      nativeInput: () => needsNativeMarkdownInput(settings.getState().value.inputMode, isTauri(), navigator.userAgent),
      notice: setNotice,
    });
    const adapter = createCherryAdapter({
      parent: parent.current, session, current: () => store.getState().session,
      editable: () => canEdit.current && !store.getState().closing,
      composing: () => composing.current,
      changed: draft => store.getState().acceptEditorUpdate(draft),
      failed: () => store.getState().reportEditorError(),
      extensions: [
        drawSelection(), highlightActiveLine(), quickTargetHighlight,
        displayConfig.current.of(lineNumbers()),
        markdown({ base: markdownLanguage, extensions: [markdownPlainRuns, cherryMarkdownSyntax], addKeymap: false, pasteURLAsLink: false }), closeBrackets(), indentConfig.current.of(indentUnit.of(indentString(settings.getState().value))), syntaxHighlighting(HighlightStyle.define([
          { tag: tags.heading, class: 'theme-syntax-heading', color: 'var(--accent)', fontWeight: 'bold' },
          { tag: [tags.emphasis, tags.strong], class: 'theme-syntax-emphasis', color: 'var(--warning)' },
          { tag: [tags.link, tags.url], class: 'theme-syntax-link', color: 'var(--ai)' },
          { tag: [tags.monospace, tags.processingInstruction], class: 'theme-syntax-code', color: 'var(--accent)' },
          { tag: tags.meta, class: 'theme-syntax-secondary', color: 'var(--muted)' },
        ])),
        markdownSearch(() => canEdit.current, () => undefined),
        keymap.of(([
          { key: 'Mod-b', run: target => { if (target.composing || !canEdit.current) return false; return markdownCommand('bold')(target); } },
          { key: 'Mod-i', run: target => { if (target.composing || !canEdit.current) return false; return markdownCommand('italic')(target); } },
          { key: 'Enter', run: target => !target.composing && canEdit.current && (cherryInsertNewlineContinueMarkup(target) || insertNewlineAndIndent(target)) },
          { key: 'Backspace', run: target => !target.composing && canEdit.current && deleteMarkupBackward(target) },
          { key: 'Tab', run: target => tabStep(target, false), shift: target => tabStep(target, true) },
          ...closeBracketsKeymap, ...historyKeymap, ...defaultKeymap,
        ] satisfies KeyBinding[]).map(binding => ({ ...binding,
          ...(binding.run ? { run: (target: EditorView) => composing.current || target.compositionStarted ? false : binding.run!(target) } : {}),
          ...('shift' in binding && binding.shift ? { shift: (target: EditorView) => composing.current || target.compositionStarted ? false : binding.shift!(target) } : {}),
        }))), appearanceConfig.current.of(EditorView.lineWrapping),
        editable.current.of([EditorView.editable.of(!disabled), EditorState.readOnly.of(disabled)]),
        inputConfig.current.of(compatibleInput ? nativeMarkdownInput(() => settings.getState().value.wrap, () => modeRef.current === 'live', () => composing.current) : []),
        EditorView.contentAttributes.of({ 'aria-label': '笔记正文', role: 'textbox', 'aria-multiline': 'true', spellcheck: 'false' }),
        EditorView.theme({ '&': { height: '100%', color: 'var(--text)', backgroundColor: 'transparent' },
          '.cm-scroller': { fontFamily: 'Consolas, "Microsoft YaHei", monospace', lineHeight: '1.7', overflow: 'auto' },
          '.cm-content': { padding: '16px 12px 80px', caretColor: 'var(--text)' },
          '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--muted)', border: 'none' },
          '&.cm-focused': { outline: 'none' }, '.cm-activeLine': { backgroundColor: 'var(--hover)' },
          '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: '#6879c544' },
        }),
        EditorView.updateListener.of(update => {
          if (update.selectionSet) update.view.dom.dispatchEvent(new Event('markdown-outline-selection'));
          if (update.docChanged || !update.startState.selection.eq(update.state.selection) || update.startState.readOnly !== update.state.readOnly) {
            update.view.dom.dispatchEvent(new Event(selectionChangedEvent, { bubbles: true }));
          }
          if (update.docChanged || update.viewportChanged || update.geometryChanged) {
            update.view.dom.dispatchEvent(new CustomEvent('markdown-reading-layout', { bubbles: true, detail: update }));
          }
          const nextDepth = { undo: undoDepth(update.state), redo: redoDepth(update.state) };
          setDepth(previous => previous.undo === nextDepth.undo && previous.redo === nextDepth.redo ? previous : nextDepth);
          if (update.selectionSet || update.docChanged) {
            const selected = update.state.selection.ranges.filter(range => !range.empty).map(range => update.state.sliceDoc(range.from, range.to));
            setSelectionStats(selected.length ? selected.map(sourceStats).reduce((a, b) => ({ characters: a.characters + b.characters, han: a.han + b.han, english: a.english + b.english })) : null);
          }
        }),
      ],
    });
    const instance = adapter.view;
    view.current = instance;
    tablePatch.current = adapter.patch;
    const detachExternal = attachMarkdownEditor(store, { patch: patches => {
      const applied = adapter.patch(patches);
      if (applied) setNotice('外部客户端已局部修改正文；可在当前编辑器撤销。');
      return applied;
    } });
    appliedInput.current = compatibleInput;
    store.getState().documentExport.getState().setGuard(() => !composing.current && !instance.compositionStarted && store.getState().session === session);
    const resourceEditor = { noteId: session.noteId, sessionId: session.sessionId, insert: adapter.insertResources };
    store.getState().resourceTasks.getState().setEditor(resourceEditor);
    const stopScroll = pane.current ? connectMarkdownScroll(instance, pane.current, () => {
      const session = store.getState().session;
      return { result: analysisRef.current, noteId: session?.noteId ?? '', version: session?.localVersion ?? -1, enabled: !scrollSyncHeld.current && settings.getState().value.sync && modeRef.current === 'split' };
    }) : () => undefined;
    return () => { detachExternal(); stopScroll(); store.getState().documentExport.getState().setGuard(null); if (store.getState().resourceTasks.getState().editor === resourceEditor) store.getState().resourceTasks.getState().setEditor(null); analysisRef.current = null; view.current = null; tablePatch.current = null; adapter.destroy(); };
    // Each EditorHost is keyed by session ID. Save receipts never recreate or replace this state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);
}
