import { useCallback,useEffect,useRef,useState,type ReactNode } from 'react';
import { useCherryEditorLifecycle } from './useCherryEditorLifecycle';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { Compartment,EditorState,type StateEffect } from '@codemirror/state';
import { EditorView,lineNumbers } from '@codemirror/view';
import { indentUnit } from '@codemirror/language';
import type { WorkspaceStore } from '../../state/workspace';
import { focusMarkdownInput,nativeMarkdownInput,needsNativeMarkdownInput } from '../nativeMarkdownInput';
import { markdownTab } from '../markdownCommands';
import { formatMarkdown,type MarkdownFormatAction } from '../markdownFormatting';
import { showMarkdownSearch } from '../markdownSearch';
import { editorFonts,indentString,markdownSettings } from '../markdownSettings';
import type { sourceStats} from '../markdownDerived';
import {validMapping,type OutlineEntry } from '../markdownDerived';
import { blockPosition,previewBlock,previewLocations } from '../markdownScroll';
import type { MarkdownParseResult } from '../../services/markdownPipeline';
import { invoke,isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { SelectedResource } from '../../services/documentResources';
import type { liveMarkdown } from '../markdownLive';
import { queryMarkdownTables } from '../markdownTables';
import type { SourcePatch } from '../../application/markdownPatch';
import { queryMarkdownImages } from '../markdownImages';
import './markdownToc.css';
import { useMarkdownOutline } from './useMarkdownOutline';

type DisplayMode = 'source' | 'split' | 'live' | 'preview';
export function useCherryController({ store, disabled, settings = markdownSettings, context }: { store: WorkspaceStore; disabled: boolean; settings?: typeof markdownSettings; context?: ReactNode }) {

  const parent = useRef<HTMLDivElement>(null);

  const view = useRef<EditorView | null>(null);

  const tablePatch = useRef<((patches: readonly SourcePatch[]) => boolean) | null>(null);

  const editable = useRef(new Compartment());

  const appearanceConfig = useRef(new Compartment());

  const inputConfig = useRef(new Compartment());

  const displayConfig = useRef(new Compartment());

  const indentConfig = useRef(new Compartment());

  const liveExtension = useRef<ReturnType<typeof liveMarkdown>>([]);

  const scrollAnchor = useRef<StateEffect<unknown> | null>(null);

  const readingAnchor = useRef<number | null>(null);

  const appliedInput = useRef<boolean | null>(null);

  const pane = useRef<HTMLDivElement>(null);

  const panel = useRef<HTMLElement>(null);

  const composing = useRef(false);

  const plainPaste = useRef(false);

  const canEdit = useRef(!disabled);

  const modeRef = useRef<DisplayMode>('split');

  const analysisRef = useRef<MarkdownParseResult | null>(null);

  const [analysis, setAnalysis] = useState<MarkdownParseResult | null>(null);

  const [outlineOpen, setOutlineOpen] = useState(true);

  const [settingsOpen, setSettingsOpen] = useState(false);

  const [helpOpen, setHelpOpen] = useState(false);

  const [tableOpen, setTableOpen] = useState<number | null>(null);

  const [imageOpen, setImageOpen] = useState<number | null>(null);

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

  const [mode, setMode] = useState<DisplayMode>('split');

  const outline = useMarkdownOutline({ analysis, mode, view, pane, store, compatibleInput });

  const title = useStore(store, state => state.draft?.title ?? '');

  canEdit.current = !disabled && mode !== 'preview';

  modeRef.current = mode;

  const receiveAnalysis = useCallback((result: MarkdownParseResult | null) => { analysisRef.current = result; setAnalysis(result); }, []);

  const openTable = (offset?: number, version?: number) => {
    if (tableOpen !== null || composing.current || view.current?.compositionStarted) return;
    const session = store.getState().session, instance = view.current;
    if (!session || session.draft.content.format !== 'markdown' || !instance) return;
    if (version !== undefined && session.localVersion !== version) { setNotice('表格预览已过期，请等待预览更新。'); return; }
    try {
      const source = session.draft.content.source;
      queryMarkdownTables(source);
      const position = instance.state.selection.main.head;
      setTableOpen(offset ?? (source.includes('\r\n') ? position + instance.state.doc.lineAt(position).number - 1 : position));
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); }
  };

  const openImage = (offset?: number, version?: number) => {
    if (imageOpen !== null || composing.current || view.current?.compositionStarted || store.getState().session?.composing) return;
    const session = store.getState().session, instance = view.current;
    if (!session || session.draft.content.format !== 'markdown' || !instance) return;
    if (version !== undefined && session.localVersion !== version) { setNotice('图片预览已过期，请等待预览更新。'); return; }
    try {
      const source = session.draft.content.source;
      queryMarkdownImages(source);
      const position = instance.state.selection.main.head;
      setImageOpen(offset ?? (source.includes('\r\n') ? position + instance.state.doc.lineAt(position).number - 1 : position));
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); }
  };

  const changeMode = (next: DisplayMode) => {
    const instance = view.current;
    if (!instance || modeRef.current === next) return;
    if (composing.current || instance.compositionStarted) { setNotice('请完成当前候选输入后切换显示方式。'); return; }
    if (modeRef.current !== 'preview') scrollAnchor.current = instance.scrollSnapshot();
    if (next === 'preview') readingAnchor.current = instance.lineBlockAtHeight(instance.scrollDOM.scrollTop).from;
    if (modeRef.current === 'preview' && pane.current) {
      const top = pane.current.getBoundingClientRect().top;
      const blocks = analysisRef.current?.analysis.derived?.blocks;
      const session = store.getState().session;
      if (session && validMapping(analysisRef.current, session.noteId, session.localVersion)) {
        const locations = previewLocations(pane.current);
        const located = (blocks ?? []).flatMap(block => { const element = locations.get(block.start); return element ? [{ block, element }] : []; });
        let low = 0, high = located.length;
        while (low < high) { const middle = (low + high) >>> 1; if (located[middle]!.element.getBoundingClientRect().top <= top + 24) low = middle + 1; else high = middle; }
        const block = located[Math.max(0, low - 1)]?.block;
        const position = block ? blockPosition(instance, block) : null;
        if (position !== null) scrollAnchor.current = EditorView.scrollIntoView(position, { y: 'start' });
      }
    }
    setMode(next); setNotice('');
  };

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

  const find = (replace = false) => {
    if (!view.current || composing.current || view.current.compositionStarted) return;
    if (modeRef.current === 'preview') changeMode('source');
    setSettingsOpen(false); setOutlineOpen(false); setHelpOpen(false);
    showMarkdownSearch(view.current, replace);
  };

  const jump = (entry: OutlineEntry) => {
    const instance = view.current, session = store.getState().session;
    if (composing.current || instance?.compositionStarted || session?.composing || store.getState().closing || document.querySelector('dialog[open]')) return;
    if (!instance || !session || !validMapping(analysisRef.current, session.noteId, session.localVersion) || pane.current?.querySelector('[role="alert"]')) { setNotice('目录正在更新，请稍后定位。'); return; }
    const offset = blockPosition(instance, entry);
    if (offset === null) return;
    instance.dispatch({ selection: { anchor: offset }, effects: EditorView.scrollIntoView(offset, { y: 'start' }) });
    const element = pane.current && previewBlock(pane.current, entry);
    if (element && pane.current) pane.current.scrollTop += element.getBoundingClientRect().top - pane.current.getBoundingClientRect().top;
    if (modeRef.current !== 'preview') focusMarkdownInput(instance);
    else if (element) { element.tabIndex = -1; element.focus({ preventScroll: true }); }
  };

  const receiveFiles = (files: FileList | File[]) => {
    if (!canEdit.current || composing.current || view.current?.compositionStarted || document.querySelector('dialog[open]')) { setNotice('当前为只读、预览、弹窗或组合输入，未接收资源。'); return; }
    const identities = new Map<File, string>();
    store.getState().resourceTasks.getState().receive(Array.from(files).map(file => {
      const token = identities.get(file) ?? crypto.randomUUID(); identities.set(file, token);
      return { token, name: file.name, size: file.size, file };
    }));
  };

  useEffect(() => {
    if (!isTauri()) return;
    let stopped = false; let unlisten: (() => void) | undefined;
    void listen<{ items?: SelectedResource[]; error?: string; position: { x: number; y: number } }>('document-resources-dropped', event => {
      const rect = parent.current?.getBoundingClientRect(); const { x, y } = event.payload.position;
      const px = x / window.devicePixelRatio, py = y / window.devicePixelRatio;
      if (stopped || !rect || px < rect.left || px > rect.right || py < rect.top || py > rect.bottom) { void invoke('release_document_resources', { ids: [], tokens: (event.payload.items ?? []).map(item => item.token) }).catch(() => undefined); return; }
      if (event.payload.error) setNotice(event.payload.error);
      else if (canEdit.current && !composing.current && !view.current?.compositionStarted && !document.querySelector('dialog[open]')) store.getState().resourceTasks.getState().receive(event.payload.items ?? []);
      else { void invoke('release_document_resources', {ids:[],tokens:(event.payload.items??[]).map(item=>item.token)}).catch(()=>undefined); setNotice('当前不可插入资源，请返回源码并结束组合输入后再拖入。'); }
    }).then(stop => { if (stopped) stop(); else unlisten = stop; });
    return () => { stopped = true; unlisten?.(); };
  }, [store]);

  useEffect(() => { void settings.getState().load(); }, [settings]);

  const tabStep = (target: EditorView, shift: boolean) => {
    const value = settings.getState().value;
    if (value.tabMovesFocus) return false;
    return markdownTab(shift, () => ({ onList: value.tabOnList, unit: indentString(value) }))(target);
  };

  useCherryEditorLifecycle({store, parent, liveExtension, modeRef, composing, settings, setNotice, canEdit, displayConfig, indentConfig, tabStep, appearanceConfig, editable, disabled, inputConfig, compatibleInput, setDepth, setSelectionStats, view, tablePatch, appliedInput, pane, analysisRef});

  useEffect(() => {
    view.current?.dispatch({ effects: editable.current.reconfigure([EditorView.editable.of(!disabled), EditorState.readOnly.of(disabled)]) });
  }, [disabled]);

  useEffect(() => {
    const instance = view.current;
    if (!instance) return;
    let pending: ReturnType<typeof setTimeout> | undefined;
    const configure = () => {
      if (composing.current || instance.compositionStarted) { pending = setTimeout(configure, 20); return; }
      const effects: StateEffect<unknown>[] = [];
      if (appliedInput.current !== compatibleInput) effects.push(inputConfig.current.reconfigure(compatibleInput ? nativeMarkdownInput(() => settings.getState().value.wrap, () => modeRef.current === 'live', () => composing.current) : []));
      effects.push(displayConfig.current.reconfigure(mode === 'live' ? liveExtension.current : lineNumbers()));
      effects.push(appearanceConfig.current.reconfigure([
        ...(editorAppearance.wrap ? [EditorView.lineWrapping] : []),
        EditorView.theme({ '.cm-scroller': { fontFamily: editorFonts[editorAppearance.font], fontSize: `${editorAppearance.fontSize}px` },
          '.cm-content': { maxWidth: `${editorAppearance.width}px`, margin: '0 auto', width: '100%' } }),
      ]));
      effects.push(indentConfig.current.reconfigure(indentUnit.of(indentString(editorAppearance))));
      if (scrollAnchor.current && mode !== 'preview') { effects.push(scrollAnchor.current); scrollAnchor.current = null; }
      instance.dispatch({ effects });
      appliedInput.current = compatibleInput;
      setDisplayAppearance(editorAppearance);
    };
    configure();
    return () => clearTimeout(pending);
  }, [compatibleInput, settings, editorAppearance, mode]);

  useEffect(() => {
    if (mode !== 'preview' || readingAnchor.current === null || !pane.current || !view.current) return;
    const session = store.getState().session;
    if (!session || !validMapping(analysisRef.current, session.noteId, session.localVersion)) return;
    const anchor = readingAnchor.current, instance = view.current;
    const blocks = analysisRef.current?.analysis.derived?.blocks ?? [];
    const line = instance.state.doc.lineAt(anchor), column = anchor - line.from + 1;
    let low = 0, high = blocks.length;
    while (low < high) { const middle = (low + high) >>> 1, block = blocks[middle]!; if (block.line < line.number || block.line === line.number && block.column <= column) low = middle + 1; else high = middle; }
    const block = blocks[Math.max(0, low - 1)];
    const element = block && previewBlock(pane.current, block);
    if (element) pane.current.scrollTop += element.getBoundingClientRect().top - pane.current.getBoundingClientRect().top;
    readingAnchor.current = null;
    pane.current.focus({ preventScroll: true });
  }, [analysis, mode, store]);

  useEffect(() => {
    const element = panel.current, session = store.getState().session;
    if (!element || !session) return;
    let pendingEnd: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      clearTimeout(pendingEnd);
      composing.current = true;
      store.getState().setComposition(true);
    };
    const end = () => {
      clearTimeout(pendingEnd);
      // Native IME commits and CodeMirror's DOM observer must finish before
      // saves/checkpoints resume. Capture-phase React callbacks run too early.
      pendingEnd = setTimeout(() => {
        if (store.getState().session !== session) return;
        composing.current = false;
        store.getState().setComposition(false);
      }, 0);
    };
    element.addEventListener('compositionstart', start, true);
    element.addEventListener('compositionend', end);
    return () => {
      clearTimeout(pendingEnd);
      element.removeEventListener('compositionstart', start, true);
      element.removeEventListener('compositionend', end);
      composing.current = false;
      session.composing = false;
    };
  }, [store]);
return { panel, displayAppearance, composing, view, plainPaste, settingsOpen, outlineOpen, helpOpen, setSettingsOpen, setOutlineOpen, setHelpOpen, find, canEdit, setNotice, disabled, receiveFiles, store, editable, notice, context, compatibleInput, title, mode, depth, tableOpen, openTable, imageOpen, openImage, changeMode, settings, selectionStats, run, tablePatch, setTableOpen, setImageOpen, appearance, settingsStatus, settingsError, parent, pane, receiveAnalysis, analysisRef, analysis, outline, jump };
}
