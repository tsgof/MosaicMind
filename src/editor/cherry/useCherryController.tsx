import { revealPreviewDetail } from '../previewDetailTarget';
import { sourceFoldView, sourceLineDisplay, workbenchNativeInput } from './sourceHeadingFold';
import { pendingDocumentEdit } from '../pendingDocumentEdits';
import { useRestoreParkedMarkdownView } from './useRestoreParkedMarkdownView';
import { parkedMarkdownView } from './parkedMarkdownView';
import { useCallback,useEffect,useLayoutEffect,useRef,useState,type ReactNode } from 'react';
import type { RichPastePatch } from './richPasteEvent';
import { useCherryEditorLifecycle } from './useCherryEditorLifecycle';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { Compartment,EditorState,type StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { indentUnit } from '@codemirror/language';
import type { WorkspaceStore } from '../../state/workspace';
import { focusMarkdownInput,needsNativeMarkdownInput } from '../nativeMarkdownInput';
import { markdownTab } from '../markdownCommands';
import { formatMarkdown,type MarkdownFormatAction } from '../markdownFormatting';
import { closeSearchPanel } from '@codemirror/search';
import { showMarkdownSearch } from '../markdownSearch';
import { editorFonts,indentString,markdownSettings } from '../markdownSettings';
import type { sourceStats} from '../markdownDerived';
import {validMapping,type OutlineEntry } from '../markdownDerived';
import { blockPosition,previewBlock } from '../markdownScroll';
import type { MarkdownParseResult } from '../../services/markdownPipeline';
import { isTauri } from '@tauri-apps/api/core';
import { useMobilePreview } from './useMobilePreview';
import { useNativeMarkdownDrops } from './useNativeMarkdownDrops';
import type { liveMarkdown } from '../markdownLive';
import type { HostMarkdownPatch } from './cherryAdapter';
import type { LocateMermaidSource } from '../mermaidSourceNavigation';
import { useMarkdownObjectActions } from './useMarkdownObjectActions';

import type { DisplayMode } from './markdownDisplayModeOptions';
import { captureEditorModeScroll, capturePreviewModeScroll, restoreEditorModeScroll, restorePreviewModeScroll, type EditorModeAnchor } from './editorModeScroll';
import { captureWritingScroll, holdWritingScrollSync, restoreWritingScroll, type WritingScroll } from './writingReaderScroll';
export function useCherryController({ store, disabled, settings = markdownSettings, context, writingPrototype = false }: { store: WorkspaceStore; disabled: boolean; settings?: typeof markdownSettings; context?: ReactNode; writingPrototype?: boolean }) {

  const parent = useRef<HTMLDivElement>(null);

  const view = useRef<EditorView | null>(null);

  const pastePatch = useRef<RichPastePatch | null>(null);
  const tablePatch = useRef<HostMarkdownPatch | null>(null);

  const editable = useRef(new Compartment());

  const appearanceConfig = useRef(new Compartment());

  const inputConfig = useRef(new Compartment());

  const displayConfig = useRef(new Compartment());

  const indentConfig = useRef(new Compartment());

  const liveExtension = useRef<ReturnType<typeof liveMarkdown>>([]);

  const resumed = useRef(parkedMarkdownView(store.getState().session));
  const scrollAnchor = useRef<StateEffect<unknown> | null>(resumed.current?.writingAnchor ?? null);

  const focusSource = useRef<EditorView | null>(null);

  const readingAnchor = useRef<EditorModeAnchor | null>(null);
  const modeAnchor = useRef<EditorModeAnchor | null>(null);
  const splitPreviewActive = useRef(false);

  const appliedInput = useRef<boolean | null>(null);

  const pane = useRef<HTMLDivElement>(null);

  const panel = useRef<HTMLElement>(null);

  const composing = useRef(false);

  const plainPaste = useRef(false);

  const canEdit = useRef(!disabled);

  const modeRef = useRef<DisplayMode>('split');

  const analysisRef = useRef<MarkdownParseResult | null>(null);

  const [analysis, setAnalysis] = useState<MarkdownParseResult | null>(null);

  const [outlineOpen, setOutlineOpen] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);

  const [readingFind, setReadingFind] = useState(0);
  const closeReadingFind = () => setReadingFind(0);

  const [helpOpen, setHelpOpen] = useState(false);

  const [notice, setNotice] = useState('');

  const [selectionStats, setSelectionStats] = useState<ReturnType<typeof sourceStats> | null>(null);

  const appearance = useStore(settings, state => state.value);

  const editorAppearance = useStore(settings, useShallow(({ value }) => ({ font: value.font, fontSize: value.fontSize,
    width: value.width, split: value.split, wrap: value.wrap, indentSize: value.indentSize, indentSpaces: value.indentSpaces })));

  const [displayAppearance, setDisplayAppearance] = useState(editorAppearance);

  const compatibleInput = needsNativeMarkdownInput(appearance.inputMode, isTauri(), navigator.userAgent);

  const settingsStatus = useStore(settings, state => state.status);

  const settingsError = useStore(settings, state => state.error);

  const [depth, setDepth] = useState({ undo: 0, redo: 0 });

  const paintBlurLayout = useRef<(() => void) | null>(null);
  const [mode, setMode] = useState<DisplayMode>(() => store.getState().editorMode);


  canEdit.current = !disabled && mode !== 'preview';

  modeRef.current = mode;

  const receiveAnalysis = useCallback((result: MarkdownParseResult | null) => { analysisRef.current = result; setAnalysis(result); }, []);

  const objects = useMarkdownObjectActions({ store, view, composing, canEdit, mode: modeRef, patch: tablePatch, report: setNotice });

  const resumingWriting = useRef(false);
  const scrollSyncHeld = useRef(false);
  const writingScroll = useRef<WritingScroll | null>(resumed.current?.writingScroll ?? null);
  const writingMode = useRef<Exclude<DisplayMode, 'preview'>>(resumed.current?.writingMode ?? 'split');
  const changeMode = useCallback((next: DisplayMode, resume = false) => {
    const instance = view.current;
    if (!instance || modeRef.current === next) return;
    if (composing.current || instance.compositionStarted) { setNotice('请完成当前候选输入后切换显示方式。'); return; }
    const pending = pendingDocumentEdit(store.getState().session, 'mode');
    if (pending) { setNotice(pending); return; }
    const previous = modeRef.current;
    const session = store.getState().session;
    const blocks = session && validMapping(analysisRef.current, session.noteId, session.localVersion)
      ? analysisRef.current?.analysis.derived?.blocks : undefined;
    const fromPreview = previous === 'preview' || (previous === 'split' && splitPreviewActive.current);
    const source = previous === 'preview' ? null : captureEditorModeScroll(instance, previous === 'live');
    const anchor = (fromPreview && pane.current && blocks ? capturePreviewModeScroll(instance, pane.current, blocks) : null) ?? source;
    const writingAnchor = scrollAnchor.current;
    if (source && previous !== 'preview' && next === 'preview') {
      scrollAnchor.current = instance.scrollSnapshot();
      writingMode.current = previous;
      writingScroll.current = captureWritingScroll(instance, previous === 'split' ? pane.current : null);
      closeSearchPanel(instance);
    } else if (next !== 'preview') {
      scrollAnchor.current = resume ? writingAnchor : null;
      setReadingFind(0);
    }
    if (resume) { resumingWriting.current = true; focusSource.current = instance; }
    modeAnchor.current = next === 'preview' || resume ? null : anchor;
    readingAnchor.current = !resume && (next === 'preview' || next === 'split') ? anchor : null;
    splitPreviewActive.current = false;
    const state = store.getState();
    if (state.session) state.setEditorMode(state.session.sessionId, next);
    setMode(next); setNotice('');
  }, [store]);

  const run = (action: MarkdownFormatAction) => {
    const instance = view.current;
    if (!instance || instance.compositionStarted || composing.current) return;
    if ((action.kind === 'color' || action.kind === 'customColor') && instance.state.selection.ranges.every(range => range.empty)) {
      const colors: Record<string, string> = { red: '#ff0000', orange: '#ffa500', green: '#008000', blue: '#0000ff', purple: '#800080', gray: '#808080' };
      void settings.getState().change({ textColor: action.color === 'default' ? null : colors[action.color] ?? action.color });
      setNotice('默认正文颜色已应用于所有 Markdown 文档；选中文字可单独设置颜色。');
      return;
    }
    if (!canEdit.current) { setNotice(disabled ? '当前文档已冻结或只读，可查找，不能修改。' : '预览模式不可编辑，请切换到源码或分栏。'); return; }
    if (action.kind === 'indent') action = { ...action, unit: indentString(settings.getState().value) };
    if (!formatMarkdown(action)(instance)) setNotice('当前位置或选区不支持此格式。行内格式请选择同一行，块格式请选择单一选区；代码与 HTML 保持原样。'); else setNotice('');
    focusMarkdownInput(instance);
  };

  const find = (replace = false, toggle = false) => {
    if (!view.current || composing.current || view.current.compositionStarted) return;
    setSettingsOpen(false); setOutlineOpen(false); setHelpOpen(false);
    if (modeRef.current === 'preview') {
      setReadingFind(value => value + 1);
      if (replace) setNotice('阅读模式只查找，不替换。切换到编辑模式后可替换。');
      return;
    }
    showMarkdownSearch(view.current, replace, toggle);
  };

  const jump = (entry: OutlineEntry) => {
    const instance = view.current, session = store.getState().session;
    if (composing.current || instance?.compositionStarted || session?.composing || store.getState().closing || document.querySelector('dialog[open]')) return;
    if (!instance || !session || !validMapping(analysisRef.current, session.noteId, session.localVersion) || pane.current?.querySelector('[role="alert"]')) { setNotice('目录正在更新，请稍后定位。'); return; }
    const offset = blockPosition(instance, entry);
    if (offset === null) return;
    revealPreviewDetail(element);
    instance.dispatch({ selection: { anchor: offset }, effects: EditorView.scrollIntoView(offset, { y: 'start' }) });
    const element = pane.current && previewBlock(pane.current, entry);
    if (element && pane.current) pane.current.scrollTop += element.getBoundingClientRect().top - pane.current.getBoundingClientRect().top;
    if (modeRef.current !== 'preview') focusMarkdownInput(instance);
    else if (element) { element.tabIndex = -1; element.focus({ preventScroll: true }); }
  };

  const locateMermaidSource = useCallback<LocateMermaidSource>(({ line, column }) => {
    const instance = view.current, state = store.getState();
    if (!instance || !state.session || state.closing || state.session.composing || composing.current ||
      instance.compositionStarted || document.querySelector('dialog[open]') || line < 1 || line > instance.state.doc.lines) return;
    const row = instance.state.doc.line(line);
    // AST positions refer to the original line/column; CodeMirror normalizes CRLF.
    const offset = row.from + column - 1;
    if (offset < row.from || offset >= row.to || !/^(?:`{3,}|~{3,})/.test(instance.state.sliceDoc(offset, row.to))) return;
    const scroll = EditorView.scrollIntoView(offset, { y: 'center' });
    if (modeRef.current === 'preview') {
      changeMode('source');
      modeAnchor.current = null;
      scrollAnchor.current = scroll;
      focusSource.current = instance;
      instance.dispatch({ selection: { anchor: offset } });
    } else {
      instance.dispatch({ selection: { anchor: offset }, effects: scroll, scrollIntoView: true });
      focusMarkdownInput(instance);
    }
  }, [changeMode, store]);

  const receiveFiles = (files: FileList | File[]) => {
    if (!canEdit.current || composing.current || view.current?.compositionStarted || document.querySelector('dialog[open]')) { setNotice('当前为只读、预览、弹窗或组合输入，未接收资源。'); return; }
    const identities = new Map<File, string>();
    store.getState().resourceTasks.getState().receive(Array.from(files).map(file => {
      const token = identities.get(file) ?? crypto.randomUUID(); identities.set(file, token);
      return { token, name: file.name, size: file.size, file };
    }));
  };

  useNativeMarkdownDrops(store, parent, view, canEdit, composing, setNotice);

  useEffect(() => { void settings.getState().load(); }, [settings]);

  const tabStep = (target: EditorView, shift: boolean) => {
    const value = settings.getState().value;
    if (value.tabMovesFocus) return false;
    return markdownTab(shift, () => ({ onList: value.tabOnList, unit: indentString(value) }))(target);
  };

  useCherryEditorLifecycle({store, parent, liveExtension, modeRef, composing, settings, setNotice, canEdit, displayConfig, indentConfig, tabStep, appearanceConfig, editable, disabled, inputConfig, compatibleInput, setDepth, setSelectionStats, view, tablePatch, pastePatch, appliedInput, pane, analysisRef, scrollSyncHeld, writingScroll, writingMode, scrollAnchor});

  useEffect(() => {
    view.current?.dispatch({ effects: editable.current.reconfigure([EditorView.editable.of(!disabled), EditorState.readOnly.of(disabled)]) });
  }, [disabled]);

  // Configure the projection and native input in the same paint as pane visibility.
  useLayoutEffect(() => {
    const instance = view.current;
    if (!instance) return;
    let pending: ReturnType<typeof setTimeout> | undefined, cancelRestore: (() => void) | undefined;
    const configure = () => {
      if (composing.current || instance.compositionStarted) { pending = setTimeout(configure, 20); return; }
      const effects: StateEffect<unknown>[] = [];
      if (appliedInput.current !== compatibleInput) effects.push(inputConfig.current.reconfigure(compatibleInput ? workbenchNativeInput(() => settings.getState().value.wrap, () => modeRef.current, () => composing.current) : []));
      effects.push(displayConfig.current.reconfigure(mode === 'live' ? liveExtension.current : sourceLineDisplay(mode)));
      effects.push(appearanceConfig.current.reconfigure([
        ...(editorAppearance.wrap ? [EditorView.lineWrapping] : []),
        EditorView.theme({ '.cm-scroller': { fontFamily: editorFonts[editorAppearance.font], fontSize: `${editorAppearance.fontSize}px` },
          '.cm-content': { maxWidth: `${editorAppearance.width}px`, margin: '0 auto', width: '100%' } }),
      ]));
      effects.push(indentConfig.current.reconfigure(indentUnit.of(indentString(editorAppearance))));
      const anchor = modeAnchor.current;
      modeAnchor.current = null;
      if (anchor && mode === 'split') cancelRestore = holdWritingScrollSync(scrollSyncHeld);
      if (scrollAnchor.current && mode !== 'preview') { effects.push(scrollAnchor.current); scrollAnchor.current = null; }
      const revealSource = mode !== 'preview' && focusSource.current === instance;
      instance.dispatch({ effects, scrollIntoView: revealSource && !resumingWriting.current });
      if (anchor && mode !== 'preview') restoreEditorModeScroll(instance, mode === 'live', anchor);
      if (revealSource) {
        if (resumingWriting.current && writingScroll.current)
          cancelRestore = restoreWritingScroll(instance, mode === 'split' ? pane.current : null,
            { ...writingScroll.current, native: mode === 'live' ? null : writingScroll.current.native }, scrollSyncHeld);
        focusSource.current = null;
        resumingWriting.current = false;
        focusMarkdownInput(instance);
      }
      paintBlurLayout.current?.();
      appliedInput.current = compatibleInput;
      setDisplayAppearance(editorAppearance);
    };
    configure();
    return () => {
      clearTimeout(pending); cancelRestore?.();
    };
  }, [compatibleInput, settings, editorAppearance, mode]);

  useRestoreParkedMarkdownView(resumed, view, pane, scrollSyncHeld, analysis, mode);
  const mobilePreview = useMobilePreview({ store, mode, view, pane, analysisRef, syncHeld: scrollSyncHeld,
    composing, previewActive: splitPreviewActive, setNotice });

  useLayoutEffect(() => {
    const preview = pane.current, instance = view.current, anchor = readingAnchor.current;
    if (!anchor || !preview || !instance || (mode !== 'preview' && mode !== 'split')) return;
    const session = store.getState().session;
    if (!session || !validMapping(analysisRef.current, session.noteId, session.localVersion)) return;
    readingAnchor.current = null;
    const cancelPreview = restorePreviewModeScroll(instance, preview, analysisRef.current?.analysis.derived?.blocks ?? [], anchor);
    if (mode === 'preview' && !panel.current?.querySelector('.markdown-reading-find:focus-within')) preview.focus({ preventScroll: true });
    const releaseSync = mode === 'split' ? holdWritingScrollSync(scrollSyncHeld) : undefined;
    return () => { cancelPreview(); releaseSync?.(); };
  }, [analysis, mode, store]);

  useEffect(() => {
    const element = panel.current, session = store.getState().session;
    if (!element || !session) return;
    let pendingEnd: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      clearTimeout(pendingEnd);
      composing.current = true;
      if (sourceFoldView(modeRef.current)) element.setAttribute('data-w06-composing', '');
      store.getState().setComposition(true);
    };
    const end = () => {
      clearTimeout(pendingEnd);
      // Native IME commits and CodeMirror's DOM observer must finish before
      // saves/checkpoints resume. Capture-phase React callbacks run too early.
      pendingEnd = setTimeout(() => {
        if (store.getState().session !== session) return;
        composing.current = false;
        element.removeAttribute('data-w06-composing');
        store.getState().setComposition(false);
      }, 0);
    };
    const paneInteraction = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (pane.current?.contains(target)) splitPreviewActive.current = true;
      else if (parent.current?.contains(target)) splitPreviewActive.current = false;
      else return;
      readingAnchor.current = null;
    };
    const interaction = new AbortController();
    for (const type of ['wheel', 'pointerdown', 'keydown', 'focusin'])
      element.addEventListener(type, paneInteraction, { capture: true, passive: true, signal: interaction.signal });
    element.addEventListener('compositionstart', start, true);
    element.addEventListener('compositionend', end);
    return () => {
      clearTimeout(pendingEnd);
      element.removeAttribute('data-w06-composing');
      interaction.abort();
      element.removeEventListener('compositionstart', start, true);
      element.removeEventListener('compositionend', end);
      composing.current = false;
      session.composing = false;
    };
  }, [store]);
return { mobilePreview, paintBlurLayout, writingPrototype, resumeWriting: () => changeMode(writingMode.current, true), panel, displayAppearance, composing, view, plainPaste, settingsOpen, outlineOpen, helpOpen, setSettingsOpen, setOutlineOpen, setHelpOpen, find, readingFind, closeReadingFind, canEdit, setNotice, disabled, receiveFiles, store, editable, notice, context, compatibleInput, mode, depth, ...objects, changeMode, settings, selectionStats, run, tablePatch, pastePatch, appearance, settingsStatus, settingsError, parent, pane, receiveAnalysis, analysisRef, analysis, jump, locateMermaidSource };
}
