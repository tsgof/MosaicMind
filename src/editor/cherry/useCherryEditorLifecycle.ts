import { sourceColorMarkers } from './sourceColorMarkers';
import { showSourceFullWidthMarkers, sourceFullWidthMarkers } from './sourceFullWidthMarkers';
import { prepareWritingHalfWidth } from './writingHalfWidth';
import { sourceFoldProtection, sourceFoldSyntax, sourceFoldView, sourceLineDisplay, workbenchNativeInput } from './sourceHeadingFold';
import { protectInsertComposition, restoreInsertComposition } from './insertCompositionGuard';
import { pendingDocumentComposition } from '../pendingDocumentEdits';
import { closeSearchPanel } from '@codemirror/search';
import { parkedMarkdownView, parkMarkdownView } from './parkedMarkdownView';
import { captureWritingScroll, type WritingScroll } from './writingReaderScroll';
import type { RichPastePatch } from './richPasteEvent';
import { selectionChangedEvent } from './markdownSelectionTarget';
import { closeBrackets,closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap,historyKeymap,insertNewlineAndIndent,redoDepth,undoDepth } from '@codemirror/commands';
import { deleteMarkupBackward,markdown,markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle,indentUnit,syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { quickTargetHighlight } from './quickTargetHighlight';
import { drawSelection,EditorView,highlightActiveLine,keymap,rectangularSelection,type KeyBinding } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { cherryInsertNewlineContinueMarkup } from '@mosaicmind/cherry-editor/markdown-enter';
import { isTauri } from '@tauri-apps/api/core';
import type * as React from 'react';
import { useLayoutEffect } from 'react';
import { attachMarkdownEditor } from '../../application/editorPort';
import { writingShortcutKeymap } from './writingShortcutKeymap';
import { writingLinkTemplate } from './writingLinkTemplate';
import { openWritingResources } from './openWritingResources';
import { writingShortcutChord } from '../markdownShortcutSettings';
import { isBuiltinWordEditKey } from './builtinWordShortcuts';
import { builtinLineShortcutKeymap } from './builtinLineShortcuts';
import { splitLineCursors, splitLineCursorsKey } from './splitLineCursors';
import { selectNextSourceOccurrence } from './selectNextSourceOccurrence';
import { closeSourceGoToLine, sourceGoToLine } from './sourceGoToLine';
import { sourceStats } from '../markdownDerived';
import { liveMarkdown } from '../markdownLive';
import { markdownPlainRuns } from '../markdownPlainRuns';
import { connectMarkdownScroll } from '../markdownScroll';
import { markdownSearch, repeatMarkdownSearch } from '../markdownSearch';
import type { markdownSettings } from '../markdownSettings';
import { indentString } from '../markdownSettings';
import { needsNativeMarkdownInput } from '../nativeMarkdownInput';
import { type HostMarkdownPatch, createCherryAdapter } from './cherryAdapter';
import { cherryMarkdownSyntax } from './cherryMarkdownSyntax';
import './markdownToc.css';
import type { WorkspaceStore } from '../../state/workspace';
import type { Compartment, Extension, StateEffect } from '@codemirror/state';
import type { SourceStats } from '../markdownDerived';
import type { MarkdownParseResult } from '../../services/markdownPipeline';

type DisplayMode = 'source' | 'split' | 'live' | 'preview';
// The native textarea only owns a single selection, including after undo.
export const standardMarkdownInput = [EditorState.allowMultipleSelections.of(true), showSourceFullWidthMarkers.of(true)];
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
pastePatch: React.RefObject<RichPastePatch | null>;
tablePatch: React.RefObject<HostMarkdownPatch | null>;
appliedInput: React.RefObject<boolean | null>;
pane: React.RefObject<HTMLDivElement | null>;
analysisRef: React.RefObject<MarkdownParseResult | null>;
scrollSyncHeld: React.RefObject<boolean>;
writingScroll: React.RefObject<WritingScroll | null>;
writingMode: React.RefObject<Exclude<DisplayMode, 'preview'>>;
scrollAnchor: React.RefObject<StateEffect<unknown> | null>;
}
export function useCherryEditorLifecycle({store, parent, liveExtension, modeRef, composing, settings, setNotice, canEdit, displayConfig, indentConfig, tabStep, appearanceConfig, editable, disabled, inputConfig, compatibleInput, setDepth, setSelectionStats, view, tablePatch, pastePatch, appliedInput, pane, analysisRef, scrollSyncHeld, writingScroll, writingMode, scrollAnchor}: CherryEditorLifecycleContext) {
useLayoutEffect(() => {
    const session = store.getState().session;
    if (!parent.current || !session || session.draft.content.format !== 'markdown') return;
    liveExtension.current = liveMarkdown({ noteId: session.noteId,
      current: () => store.getState().session === session && modeRef.current === 'live' && !store.getState().closing,
      composing: () => composing.current || session.composing,
      nativeInput: () => needsNativeMarkdownInput(settings.getState().value.inputMode, isTauri(), navigator.userAgent),
      notice: setNotice,
    });
    // The adapter can publish during construction, before the DOM guard is attached.
    // eslint-disable-next-line prefer-const
    let compositionGuard: ReturnType<typeof protectInsertComposition> | undefined;
    const canNavigateSource = () => sourceFoldView(modeRef.current) && store.getState().session === session &&
      !store.getState().closing && !session.composing && !composing.current && !pendingDocumentComposition(session);
    const insertLinkTemplate = writingLinkTemplate(session, () => store.getState().session === session &&
      modeRef.current !== 'preview' && !session.composing, (patches, effect) => tablePatch.current?.(patches, effect) ?? false, setNotice);
    const canSelectSourceRanges = (target: EditorView) => sourceFoldView(modeRef.current) && appliedInput.current === false &&
      canEdit.current && !target.state.readOnly && store.getState().session === session && !store.getState().closing &&
      !composing.current && !target.compositionStarted && !session.composing && !pendingDocumentComposition(session);
    const adapter = createCherryAdapter({
      parent: parent.current, session, resume: parkedMarkdownView(session), current: () => store.getState().session,
      editable: () => canEdit.current && !store.getState().closing,
      composing: () => composing.current,
      changed: draft => store.getState().acceptEditorUpdate(draft),
      holdPublication: () => !!compositionGuard?.holding(),
      failed: () => store.getState().reportEditorError(),
      extensions: [
        drawSelection(), highlightActiveLine(), quickTargetHighlight,
        rectangularSelection({ eventFilter: event => !!view.current && canSelectSourceRanges(view.current) && event.altKey && event.button === 0 }),
        displayConfig.current.of(sourceLineDisplay(modeRef.current)),
        sourceColorMarkers,
        sourceFullWidthMarkers(() => sourceFoldView(modeRef.current), (editor, from) =>
          prepareWritingHalfWidth({ store, view, canEdit, composing, tablePatch }, editor, from)?.() ?? false),
        sourceFoldProtection(() => sourceFoldView(modeRef.current), () => composing.current, () => parent.current?.closest('.cherry-markdown-panel') as HTMLElement | null),
        markdown({ base: markdownLanguage, extensions: [markdownPlainRuns, cherryMarkdownSyntax, ...sourceFoldSyntax], addKeymap: false, pasteURLAsLink: false }), closeBrackets(), indentConfig.current.of(indentUnit.of(indentString(settings.getState().value))), syntaxHighlighting(HighlightStyle.define([
          { tag: tags.heading, class: 'theme-syntax-heading', color: 'var(--accent)', fontWeight: 'bold' },
          { tag: [tags.emphasis, tags.strong], class: 'theme-syntax-emphasis', color: 'var(--warning)' },
          { tag: [tags.link, tags.url], class: 'theme-syntax-link', color: 'var(--ai)' },
          { tag: [tags.monospace, tags.processingInstruction], class: 'theme-syntax-code', color: 'var(--accent)' },
          { tag: tags.meta, class: 'theme-syntax-secondary', color: 'var(--muted)' },
        ])),
        markdownSearch(() => canEdit.current && !store.getState().closing, () => undefined, () => composing.current || !!store.getState().session?.composing),
        keymap.of(([
          ...writingShortcutKeymap(() => settings.getState().value, () => canEdit.current && !store.getState().closing, insertLinkTemplate,
            target => modeRef.current !== 'preview' && store.getState().session === session && openWritingResources(store, target, true)),
          ...builtinLineShortcutKeymap(
            () => modeRef.current !== 'preview' && store.getState().session === session && !store.getState().closing && !pendingDocumentComposition(session),
            () => canEdit.current,
          ),
          { key: splitLineCursorsKey, run: target => target.contentDOM === target.dom.ownerDocument.activeElement &&
            canSelectSourceRanges(target) && splitLineCursors(target) },
          { key: 'Mod-d', run: target => target.contentDOM === target.dom.ownerDocument.activeElement &&
            canSelectSourceRanges(target) && selectNextSourceOccurrence(target) },
          ...['Mod-g', 'F3'].map(key => ({ key, run: (target: EditorView) => repeatMarkdownSearch(target, true, canNavigateSource),
            shift: (target: EditorView) => repeatMarkdownSearch(target, false, canNavigateSource) })),
          { key: 'Mod-Alt-g', run: target => sourceGoToLine(target, canNavigateSource) },
          { key: 'Enter', run: target => !target.composing && canEdit.current && (cherryInsertNewlineContinueMarkup(target) || insertNewlineAndIndent(target)) },
          { key: 'Backspace', run: target => !target.composing && canEdit.current && deleteMarkupBackward(target) },
          { key: 'Tab', run: target => tabStep(target, false), shift: target => tabStep(target, true) },
          ...closeBracketsKeymap, ...historyKeymap, ...defaultKeymap,
        ] satisfies KeyBinding[]).map(binding => ({ ...binding,
          ...(binding.run ? { run: (target: EditorView) => composing.current || target.compositionStarted ? false : binding.run!(target) } : {}),
          ...('shift' in binding && binding.shift ? { shift: (target: EditorView) => composing.current || target.compositionStarted ? false : binding.shift!(target) } : {}),
        }))), appearanceConfig.current.of(EditorView.lineWrapping),
        editable.current.of([EditorView.editable.of(!disabled), EditorState.readOnly.of(disabled)]),
        inputConfig.current.of(compatibleInput ? workbenchNativeInput(() => settings.getState().value.wrap, () => modeRef.current, () => composing.current) : standardMarkdownInput),
        EditorView.contentAttributes.of({ 'aria-label': '笔记正文', role: 'textbox', 'aria-multiline': 'true', spellcheck: 'false' }),
        EditorView.theme({ '&': { height: '100%', color: 'var(--text)', backgroundColor: 'transparent' },
          '.cm-scroller': { fontFamily: 'Consolas, "Microsoft YaHei", monospace', lineHeight: '1.7', overflow: 'auto' },
          '.cm-content': { padding: '16px 12px 80px', caretColor: 'var(--paper-text, var(--text))' },
          '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--muted)', border: 'none' },
          '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--paper-text, var(--text))' },
          '&.cm-focused': { outline: 'none' }, '.cm-activeLine': { backgroundColor: 'var(--paper-line, var(--hover))' },
          '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'var(--paper-selection, #6879c544)' },
        }),
        EditorView.updateListener.of(update => {
          if (update.selectionSet) update.view.dom.dispatchEvent(new Event('markdown-outline-selection'));
          if (update.docChanged || !update.startState.selection.eq(update.state.selection) || update.startState.readOnly !== update.state.readOnly) {
            update.view.dom.dispatchEvent(new CustomEvent(selectionChangedEvent, { bubbles: true, detail: update }));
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
    const protectCompositionKey = (event: KeyboardEvent) => {
      if (event.altKey && /^[1-4]$/.test(event.key) && event.getModifierState('AltGraph')) { event.stopPropagation(); return; }
      if (!(event.isComposing || event.keyCode === 229)) return;
      const { writingShortcutsEnabled, writingShortcuts } = settings.getState().value;
      const chord = writingShortcutChord(event);
      if (writingShortcutsEnabled && chord && (chord.startsWith('Alt-') || chord === writingShortcuts.linkTemplate || chord === writingShortcuts.insertResources))
        event.stopPropagation();
      if (isBuiltinWordEditKey(event) || event.key === 'F3' || event.code === 'F3' || ((event.ctrlKey || event.metaKey) &&
          !event.altKey && (event.code === 'KeyG' || event.key.toLowerCase() === 'g'))) event.stopPropagation();
    };
    instance.dom.addEventListener('keydown', protectCompositionKey, true);
    const compositionPanel = instance.dom.closest<HTMLElement>('.cherry-markdown-panel') ?? instance.dom;
    compositionGuard = protectInsertComposition(instance, compositionPanel, {
      windowsWebView: isTauri() && /Windows/u.test(navigator.userAgent),
      active: () => store.getState().session === session,
      setComposing(value) {
        composing.current = value;
        compositionPanel.toggleAttribute('data-w06-composing', value && sourceFoldView(modeRef.current));
        store.getState().setComposition(value);
      },
      publish: adapter.publish,
      restore(state) {
        restoreInsertComposition(instance, state);
        setDepth({ undo: undoDepth(state), redo: redoDepth(state) });
      },
    });
    view.current = instance;
    setDepth({ undo: undoDepth(instance.state), redo: redoDepth(instance.state) });
    const preview = pane.current;
    const applyPatch: HostMarkdownPatch = (patches, input) => !pendingDocumentComposition(session) && adapter.patch(patches, input);
    tablePatch.current = applyPatch;
    pastePatch.current = adapter.paste;
    const detachExternal = attachMarkdownEditor(store, { patch: patches => {
      const applied = applyPatch(patches);
      if (applied) setNotice('外部客户端已局部修改正文；可在当前编辑器撤销。');
      return applied;
    } });
    appliedInput.current = compatibleInput;
    const unguardInput = settings.getState().guardInputMode(next => {
      if (!needsNativeMarkdownInput(next, isTauri(), navigator.userAgent)) return null;
      const state = store.getState();
      if (state.session === session && instance.state.selection.ranges.length > 1) return '请返回正文，按 Esc 收起多光标后再切换输入方式。';
      return null;
    });
    store.getState().documentExport.getState().setGuard(() => !composing.current && !instance.compositionStarted && store.getState().session === session);
    const resourceEditor = { noteId: session.noteId, sessionId: session.sessionId, insert: adapter.insertResources, replaceImage: adapter.replaceImage };
    store.getState().resourceTasks.getState().setEditor(resourceEditor);
    const stopScroll = pane.current ? connectMarkdownScroll(instance, pane.current, () => {
      const session = store.getState().session;
      return { result: analysisRef.current, noteId: session?.noteId ?? '', version: session?.localVersion ?? -1, enabled: !scrollSyncHeld.current && settings.getState().value.sync && modeRef.current === 'split' };
    }) : () => undefined;
    const readingReturn = () => ({ writingScroll: writingScroll.current, writingMode: writingMode.current, writingAnchor: scrollAnchor.current });
    return () => {
      instance.dom.removeEventListener('keydown', protectCompositionKey, true);
      closeSourceGoToLine(instance);
      unguardInput();
      compositionGuard?.destroy();
      compositionPanel.removeAttribute('data-w06-composing');
      if (store.getState().documentTabs.some(tab => tab.session === session) && !session.composing && !instance.compositionStarted) {
        const scroll = captureWritingScroll(instance, preview);
        const cmScroll = instance.scrollSnapshot();
        closeSearchPanel(instance);
        parkMarkdownView(session, { state: instance.state, fields: adapter.sourceFields, config: adapter.config, scroll, cmScroll, ...readingReturn() });
      }
      detachExternal(); stopScroll(); store.getState().documentExport.getState().setGuard(null); if (store.getState().resourceTasks.getState().editor === resourceEditor) store.getState().resourceTasks.getState().setEditor(null); analysisRef.current = null; view.current = null; tablePatch.current = null; pastePatch.current = null; adapter.destroy(); };
    // Each EditorHost is keyed by session ID. Save receipts never recreate or replace this state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);
}
