import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { Compartment, EditorState, Transaction, type StateEffect } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, drawSelection, highlightActiveLine, type KeyBinding } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, undo, redo, undoDepth, redoDepth, insertNewlineAndIndent, isolateHistory } from '@codemirror/commands';
import { markdown, markdownLanguage, insertNewlineContinueMarkupCommand, deleteMarkupBackward } from '@codemirror/lang-markdown';
import { syntaxHighlighting, HighlightStyle, indentUnit } from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { tags } from '@lezer/highlight';
import { Undo2, Redo2 } from 'lucide-react';
import type { WorkspaceStore } from '../state/workspace';
import { sourceHistory } from './sourceHistory';
import { focusMarkdownInput, nativeMarkdownInput, needsNativeMarkdownInput } from './nativeMarkdownInput';
import { MarkdownPreview } from './MarkdownPreview';
import { formatActions, markdownCommand, markdownTab, type MarkdownCommand } from './markdownCommands';
import { markdownSearch, showMarkdownSearch } from './markdownSearch';
import { markdownSettings, editorFonts, indentString } from './markdownSettings';
import { sourceStats, validMapping, type OutlineEntry } from './markdownDerived';
import { blockPosition, connectMarkdownScroll, previewBlock, previewLocations } from './markdownScroll';
import type { MarkdownParseResult } from '../services/markdownPipeline';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { resourceReference } from '../domain/resourceReferences';
import type { SelectedResource } from '../services/documentResources';
import { liveMarkdown } from './markdownLive';
import { markdownPlainRuns } from './markdownPlainRuns';
import { attachMarkdownEditor } from '../application/editorPort';
import { validateSourcePatches } from '../application/markdownPatch';

type DisplayMode = 'source' | 'split' | 'live' | 'preview';

export function MarkdownSourceEditor({ store, disabled, settings = markdownSettings, context }: { store: WorkspaceStore; disabled: boolean; settings?: typeof markdownSettings; context?: ReactNode }) {
  const parent = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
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
  const canEdit = useRef(!disabled);
  const modeRef = useRef<DisplayMode>('split');
  const analysisRef = useRef<MarkdownParseResult | null>(null);
  const [analysis, setAnalysis] = useState<MarkdownParseResult | null>(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [selectionStats, setSelectionStats] = useState<ReturnType<typeof sourceStats> | null>(null);
  const appearance = useStore(settings, state => state.value);
  const [displayAppearance, setDisplayAppearance] = useState(appearance);
  const compatibleInput = needsNativeMarkdownInput(appearance.inputMode, isTauri(), navigator.userAgent);
  const settingsStatus = useStore(settings, state => state.status);
  const settingsError = useStore(settings, state => state.error);
  const [depth, setDepth] = useState({ undo: 0, redo: 0 });
  const [mode, setMode] = useState<DisplayMode>('split');
  const title = useStore(store, state => state.draft?.title ?? '');
  canEdit.current = !disabled && mode !== 'preview';
  modeRef.current = mode;
  const receiveAnalysis = useCallback((result: MarkdownParseResult | null) => { analysisRef.current = result; setAnalysis(result); }, []);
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
  const run = (id: MarkdownCommand) => {
    const instance = view.current;
    if (!instance || instance.compositionStarted || composing.current) return;
    if (!canEdit.current) { setNotice(disabled ? '当前文档已冻结或只读，可查找，不能修改。' : '预览模式不可编辑，请切换到源码或分栏。'); return; }
    if (!markdownCommand(id)(instance)) setNotice('此处为代码或 HTML 原文，未添加块结构。'); else setNotice('');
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
    if (composing.current || instance?.compositionStarted) return;
    if (!instance || !session || !validMapping(analysisRef.current, session.noteId, session.localVersion) || pane.current?.querySelector('[role="alert"]')) { setNotice('目录正在更新，请稍后定位。'); return; }
    const offset = blockPosition(instance, entry);
    if (offset === null) return;
    instance.dispatch({ selection: { anchor: offset }, effects: EditorView.scrollIntoView(offset, { y: 'start' }) });
    const element = pane.current && previewBlock(pane.current, entry);
    if (element && pane.current) pane.current.scrollTop += element.getBoundingClientRect().top - pane.current.getBoundingClientRect().top;
    if (modeRef.current !== 'preview') focusMarkdownInput(instance);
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
  useEffect(() => {
    const session = store.getState().session;
    if (!parent.current || !session || session.draft.content.format !== 'markdown') return;
    const source = sourceHistory(session.draft.content);
    liveExtension.current = liveMarkdown({ noteId: session.noteId,
      current: () => store.getState().session === session && modeRef.current === 'live' && !store.getState().closing,
      composing: () => composing.current || session.composing,
      nativeInput: () => needsNativeMarkdownInput(settings.getState().value.inputMode, isTauri(), navigator.userAgent),
      notice: setNotice,
    });
    const instance = new EditorView({
      parent: parent.current,
      state: EditorState.create({ doc: session.draft.content.source, extensions: [
        history(), source.extensions, drawSelection(), highlightActiveLine(), EditorState.allowMultipleSelections.of(true),
        displayConfig.current.of(lineNumbers()),
        markdown({ base: markdownLanguage, extensions: markdownPlainRuns, addKeymap: false, pasteURLAsLink: false }), closeBrackets(), indentConfig.current.of(indentUnit.of(indentString(settings.getState().value))), syntaxHighlighting(HighlightStyle.define([
          { tag: tags.heading, color: 'var(--accent)', fontWeight: 'bold' },
          { tag: [tags.emphasis, tags.strong], color: 'var(--warning)' },
          { tag: [tags.link, tags.url], color: 'var(--ai)' },
          { tag: [tags.monospace, tags.processingInstruction], color: 'var(--accent)' },
          { tag: tags.meta, color: 'var(--muted)' },
        ])),
        markdownSearch(() => canEdit.current, () => undefined),
        keymap.of(([
          { key: 'Mod-b', run: target => { if (target.composing || !canEdit.current) return false; return markdownCommand('bold')(target); } },
          { key: 'Mod-i', run: target => { if (target.composing || !canEdit.current) return false; return markdownCommand('italic')(target); } },
          { key: 'Enter', run: target => !target.composing && canEdit.current && (insertNewlineContinueMarkupCommand({ nonTightLists: false })(target) || insertNewlineAndIndent(target)) },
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
          if (update.docChanged && store.getState().session === session) {
            const current = store.getState().draft;
            if (current?.content.format !== 'markdown') return;
            try {
              store.getState().acceptEditorUpdate({ ...current, content: { ...current.content, source: update.state.field(source.source) } });
            } catch { store.getState().reportEditorError(); }
          }
          const nextDepth = { undo: undoDepth(update.state), redo: redoDepth(update.state) };
          setDepth(previous => previous.undo === nextDepth.undo && previous.redo === nextDepth.redo ? previous : nextDepth);
          if (update.selectionSet || update.docChanged) {
            const selected = update.state.selection.ranges.filter(range => !range.empty).map(range => update.state.sliceDoc(range.from, range.to));
            setSelectionStats(selected.length ? selected.map(sourceStats).reduce((a, b) => ({ characters: a.characters + b.characters, han: a.han + b.han, english: a.english + b.english })) : null);
          }
        }),
      ] }),
    });
    view.current = instance;
    const detachExternal = attachMarkdownEditor(store, { patch: patches => {
      if (!canEdit.current || instance.state.readOnly || composing.current || instance.compositionStarted ||
        store.getState().session !== session || session.composing || session.draft.content.format !== 'markdown') return false;
      const original = instance.state.field(source.source);
      if (original !== session.draft.content.source) return false;
      validateSourcePatches(original, patches);
      const eol = session.draft.content.textFormat.eol;
      if (patches.some(p => eol === 'crlf' ? /(?<!\r)\n/u.test(p.insert) : p.insert.includes('\r'))) return false;
      const offset = (n: number) => n - (original.slice(0, n).match(/\r\n/g)?.length ?? 0);
      const changes = instance.state.changes(patches.map(p => ({ from: offset(p.from), to: offset(p.to), insert: p.insert.replace(/\r\n/g, '\n') })));
      instance.dispatch({ changes, selection: instance.state.selection.map(changes),
        annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.external')] });
      setNotice('外部客户端已局部修改正文；可在当前编辑器撤销。');
      return true;
    } });
    appliedInput.current = compatibleInput;
    store.getState().documentExport.getState().setGuard(() => !composing.current && !instance.compositionStarted && store.getState().session === session);
    const resourceEditor = { noteId: session.noteId, insert: (resources: Parameters<typeof resourceReference>[0][]) => {
      if (!canEdit.current || instance.state.readOnly || composing.current || instance.compositionStarted || store.getState().session !== session) return false;
      const from = instance.state.selection.main.head;
      const insert = resources.map(resourceReference).join('\n');
      const changes = instance.state.changes({ from, insert });
      instance.dispatch({ changes, selection: instance.state.selection.map(changes), annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.resource')] });
      return true;
    } };
    store.getState().resourceTasks.getState().setEditor(resourceEditor);
    const stopScroll = pane.current ? connectMarkdownScroll(instance, pane.current, () => {
      const session = store.getState().session;
      return { result: analysisRef.current, noteId: session?.noteId ?? '', version: session?.localVersion ?? -1, enabled: settings.getState().value.sync && modeRef.current === 'split' };
    }) : () => undefined;
    return () => { detachExternal(); stopScroll(); store.getState().documentExport.getState().setGuard(null); if (store.getState().resourceTasks.getState().editor === resourceEditor) store.getState().resourceTasks.getState().setEditor(null); analysisRef.current = null; view.current = null; instance.destroy(); };
    // Each EditorHost is keyed by note ID. Save receipts never recreate or replace this state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);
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
        ...(appearance.wrap ? [EditorView.lineWrapping] : []),
        EditorView.theme({ '.cm-scroller': { fontFamily: editorFonts[appearance.font], fontSize: `${appearance.fontSize}px` },
          '.cm-content': { maxWidth: `${appearance.width}px`, margin: '0 auto', width: '100%' } }),
      ]));
      effects.push(indentConfig.current.reconfigure(indentUnit.of(indentString(appearance))));
      if (scrollAnchor.current && mode !== 'preview') { effects.push(scrollAnchor.current); scrollAnchor.current = null; }
      instance.dispatch({ effects });
      appliedInput.current = compatibleInput;
      setDisplayAppearance(appearance);
    };
    configure();
    return () => clearTimeout(pending);
  }, [compatibleInput, settings, appearance, mode]);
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
  return <section ref={panel} className="editor-panel markdown-panel" aria-label="Markdown 源码编辑器"
    style={{ '--markdown-width': `${displayAppearance.width}px`, '--markdown-font': editorFonts[displayAppearance.font], '--markdown-size': `${displayAppearance.fontSize}px`, '--markdown-split': `${displayAppearance.split}%` } as CSSProperties}
    onMouseDownCapture={event => {
      if ((composing.current || view.current?.compositionStarted) && (event.target as HTMLElement).closest('.editor-toolbar,.markdown-format-toolbar,.markdown-settings,.markdown-outline,.markdown-statistics')) event.preventDefault();
    }}
    onClickCapture={event => {
      if ((composing.current || view.current?.compositionStarted) && (event.target as HTMLElement).closest('.editor-toolbar,.markdown-format-toolbar,.markdown-settings,.markdown-outline,.markdown-statistics')) { event.preventDefault(); event.stopPropagation(); }
    }}
    onKeyDownCapture={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229 || composing.current || view.current?.compositionStarted || (event.target as HTMLElement).closest('dialog,[role="dialog"]')) return;
      const target = event.target as HTMLElement;
      const key = event.key.toLowerCase(), mod = event.ctrlKey || event.metaKey;
      if (key === 'escape' && (settingsOpen || outlineOpen || helpOpen)) { event.preventDefault(); event.stopPropagation(); setSettingsOpen(false); setOutlineOpen(false); setHelpOpen(false); if (view.current) focusMarkdownInput(view.current); return; }
      if (mod && !event.altKey && ['f', 'h'].includes(key)) { event.preventDefault(); event.stopPropagation(); find(key === 'h'); }
      else if (mod && event.shiftKey && (key === '?' || key === '/')) { event.preventDefault(); event.stopPropagation(); setHelpOpen(value => !value); }
      else if (mod && ['b', 'i', 'z', 'y'].includes(key) && !canEdit.current && !target.matches('input,textarea,select')) {
        event.preventDefault(); event.stopPropagation(); setNotice(disabled ? '当前文档已冻结或只读，不能修改。' : '预览模式不可编辑，请切换到源码或分栏。');
      }
    }}
    onDragOverCapture={event => { if (Array.from(event.dataTransfer.types ?? []).includes('Files')) { event.preventDefault(); event.stopPropagation(); } }}
    onDropCapture={event => {
      if (!event.dataTransfer) { event.preventDefault(); event.stopPropagation(); return; }
      if (event.dataTransfer.files.length) { event.preventDefault(); event.stopPropagation(); if ((event.target as HTMLElement).closest('.markdown-source')) receiveFiles(event.dataTransfer.files); }
      else { event.stopPropagation(); }
    }}
    onPasteCapture={event => { if (event.clipboardData.files.length && (event.target as HTMLElement).closest('.markdown-source')) { event.preventDefault(); event.stopPropagation(); receiveFiles(event.clipboardData.files); } }}>
    <div className="editor-toolbar" role="toolbar" aria-label="源码编辑">
      {context}
      <span className="source-label">Markdown{compatibleInput ? ' · 兼容输入' : ''}</span>
      <button type="button" aria-label="撤销编辑" title="撤销 Ctrl+Z" disabled={disabled || mode === 'preview' || !depth.undo} onMouseDown={event => event.preventDefault()} onClick={() => { if (view.current && !view.current.compositionStarted && !composing.current) { undo(view.current); focusMarkdownInput(view.current); } }}><Undo2 size={16} /></button>
      <button type="button" aria-label="重做编辑" title="重做 Ctrl+Shift+Z / Ctrl+Y" disabled={disabled || mode === 'preview' || !depth.redo} onMouseDown={event => event.preventDefault()} onClick={() => { if (view.current && !view.current.compositionStarted && !composing.current) { redo(view.current); focusMarkdownInput(view.current); } }}><Redo2 size={16} /></button>
      <button type="button" aria-label="查找替换" title="当前文档 Ctrl+F / Ctrl+H" onClick={() => find()}>查找</button>
      <button type="button" aria-label="文档目录" aria-expanded={outlineOpen} onClick={() => { setOutlineOpen(value => !value); setSettingsOpen(false); setHelpOpen(false); }}>目录</button>
      <button type="button" aria-label="编辑外观" aria-expanded={settingsOpen} onClick={() => { setSettingsOpen(value => !value); setOutlineOpen(false); setHelpOpen(false); }}>外观</button>
      <button type="button" aria-label="快捷键帮助" aria-expanded={helpOpen} onClick={() => { setHelpOpen(value => !value); setSettingsOpen(false); setOutlineOpen(false); }}>?</button>
      <div className="markdown-display-modes" role="group" aria-label="Markdown 显示方式">
        <button type="button" aria-pressed={mode === 'source'} onMouseDown={event => event.preventDefault()} onClick={() => changeMode('source')}>源码</button>
        <button type="button" className="markdown-split-button" aria-pressed={mode === 'split'} onMouseDown={event => event.preventDefault()} onClick={() => changeMode('split')}>分栏</button>
        <button type="button" aria-pressed={mode === 'live'} onMouseDown={event => event.preventDefault()} onClick={() => changeMode('live')}>即时编辑</button>
      </div>
    </div>
    <div className="markdown-format-toolbar" role="toolbar" aria-label="Markdown 格式">
      {formatActions.map(action => <button key={action.id} type="button" aria-label={action.label} title={action.label + (action.shortcut ? ` ${action.shortcut}` : '')}
        disabled={disabled || mode === 'preview'} onMouseDown={event => event.preventDefault()} onClick={() => run(action.id)}>{action.text}</button>)}
    </div>
    {helpOpen && <div className="markdown-help">N/K/S：新建／工作区搜索／保存（Ctrl 或 ⌘）；F/H：当前文档查找／替换；B/I：加粗／斜体；Z、Shift+Z 或 Ctrl+Y：撤销／重做；Tab/Shift+Tab：缩进；Ctrl+Shift+?：帮助。查找框 Enter：下一项，Shift+Enter：换行，Escape：返回正文。即时编辑链接 Ctrl+单击或 Ctrl+Enter 打开；图片按钮进入源码。表格在未编辑时显示排版，光标进入后可编辑原始源码。<button type="button" onClick={() => { setHelpOpen(false); if (view.current) focusMarkdownInput(view.current); }}>关闭帮助</button></div>}
    {settingsOpen && <div className="markdown-settings" role="group" aria-label="Markdown 外观设置">
      <label>输入方式<select aria-label="正文输入方式" value={appearance.inputMode} onChange={event => { void settings.getState().change({ inputMode: event.target.value as typeof appearance.inputMode }); }}><option value="auto">自动</option><option value="standard">标准</option><option value="compatible">中文兼容</option></select></label>
      {compatibleInput && <span>中文兼容输入：即时编辑中当前段落使用原生输入，其余内容即时排版；支持格式命令和公共撤销。</span>}
      <label>字体<select aria-label="编辑字体" value={appearance.font} onChange={event => { void settings.getState().change({ font: event.target.value as typeof appearance.font }); }}><option value="mono">等宽</option><option value="sans">无衬线</option><option value="serif">衬线</option></select></label>
      <label>字号<select aria-label="编辑字号" value={appearance.fontSize} onChange={event => { void settings.getState().change({ fontSize: Number(event.target.value) }); }}>{Array.from({ length: 17 }, (_, i) => i + 12).map(size => <option key={size} value={size}>{size}px</option>)}</select></label>
      <label><input type="checkbox" checked={appearance.wrap} onChange={event => { void settings.getState().change({ wrap: event.target.checked }); }} />自动换行</label>
      <label>编辑宽度<input aria-label="编辑宽度" type="range" min="480" max="1200" step="10" value={appearance.width} onChange={event => { void settings.getState().change({ width: Number(event.target.value) }); }} />{appearance.width}px</label>
      <label>源码比例<input aria-label="分栏比例" type="range" min="30" max="70" value={appearance.split} onChange={event => { void settings.getState().change({ split: Number(event.target.value) }); }} />{appearance.split}%</label>
      <label><input type="checkbox" checked={appearance.sync} onChange={event => { void settings.getState().change({ sync: event.target.checked }); }} />双向滚动同步（仅分栏）</label>
      <span role="status">{settingsStatus === 'saved' ? '外观已保存' : settingsStatus === 'saving' ? '外观保存中…' : settingsStatus === 'loading' ? '正在读取外观…' : ''}</span>
    </div>}
    {settingsError && <div className="markdown-setting-error" role="alert">{settingsError}<button type="button" onClick={() => { void settings.getState().retry(); }}>重试保存外观</button></div>}
    {notice && <div className="markdown-notice" role="status">{notice}<button type="button" aria-label="关闭编辑提示" onClick={() => setNotice('')}>×</button></div>}
    <input className="title-input" aria-label="笔记标题" placeholder="未命名文档" maxLength={200} value={title} readOnly={disabled} onChange={event => { const draft = store.getState().draft; if (draft) store.getState().edit({ ...draft, title: event.target.value }); }} />
    {outlineOpen && <nav className="markdown-outline" aria-label="当前文档目录">
      {!analysis ? <span>目录正在更新或预览不可用，暂不能定位。</span> : !analysis.analysis.derived?.outline.length ? <span>正文没有标题。</span> : analysis.analysis.derived.outline.map(entry =>
        <button type="button" key={entry.key} data-outline-key={entry.key} style={{ paddingInlineStart: `${(entry.depth - 1) * 12 + 8}px` }} onClick={() => jump(entry)}>{entry.text}</button>)}
    </nav>}
    <div className="markdown-panes" data-mode={mode}>
      <div ref={parent} className="markdown-source" />
      <div ref={pane} className="markdown-preview-pane" tabIndex={0}><MarkdownPreview store={store} onAnalysis={receiveAnalysis} renderContent={mode !== 'live'} /></div>
    </div>
    <div className="markdown-statistics" title="源码统计：包含 Markdown 标记和空白；CRLF/CR 按一个 LF 计；字符为 Unicode 码点（Emoji 序列可能多个）；中文为 Han 字符；英文为连续 A–Z 词，可含内部撇号或连字符。多选区合计，不含选区间的分隔。">
      <button type="button" className="markdown-reading" aria-pressed={mode === 'preview'} onMouseDown={event => event.preventDefault()} onClick={() => changeMode(mode === 'preview' ? 'live' : 'preview')}>阅读预览</button>
      <span>{analysis?.analysis.derived ? `源码 ${analysis.analysis.derived.stats.characters} 字符 · 中文 ${analysis.analysis.derived.stats.han} · 英文 ${analysis.analysis.derived.stats.english} 词` : '源码统计更新中…'}</span>
      {selectionStats && <span>选区 {selectionStats.characters} 字符 · 中文 {selectionStats.han} · 英文 {selectionStats.english} 词</span>}
      <details><summary>统计规则</summary>统计源码，含语法与空白；换行算一个字符，字符按 Unicode 码点；中文计 Han 字符，英文计 A–Z 连续词（可含内部撇号/连字符）。多选区分别统计后相加；不等于渲染后的字数。</details>
    </div>
  </section>;
}
