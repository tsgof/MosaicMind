import { useId, useLayoutEffect, useRef } from 'react';
import type { EditorState } from '@codemirror/state';
import type { EditorView, ViewUpdate } from '@codemirror/view';
import { focusMarkdownInput, nativeInputOffset, nativeMarkdownElement } from '../markdownInputFocus';
import { sourceOffsetMapper } from '../sourceChanges';
import type { DocumentSession } from '../documentSession';
import { selectionChangedEvent } from './markdownSelectionTarget';
import { createWritingAssistDom, renderWritingOptions } from './writingAssistDom';
import { emptyWritingLine, fenceWritingLine, nextWritingFence, writingFenceOptions } from './writingAssistTarget';
import { candidateOptions, committedWritingCandidate, nextWritingCandidate, writingPunctuationCommit, type WritingCandidate, type WritingOption } from './writingAssistCandidates';
import { placeWritingAssist } from './writingAssistPosition';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import { useWritingAssistColors } from './useWritingAssistColors';
import './markdownWritingAssist.css';

type Context = Pick<CherryEditorPanelModel, 'view' | 'store' | 'composing' | 'canEdit' | 'run' | 'tablePatch' | 'setNotice' | 'appearance'>;
type CompositionStart = { editor: EditorView; session: DocumentSession; state: EditorState; from: number };
type Target = { editor: EditorView; session: DocumentSession; version: number; state: EditorState; from: number };
const modal = 'dialog[open],[role="dialog"][aria-modal="true"]';
const pickerLayer = '.cherry-table-size-layer';

export function MarkdownWritingAssist({ openTableSize, ...model }: Context & { openTableSize(anchor: HTMLElement): void }) {
  const host = useRef<HTMLDivElement>(null);
  useWritingAssistColors(host, model.appearance);
  const listId = useId();
  const actions = useRef({ run: model.run, openTableSize });
  const { view, store, composing, canEdit, tablePatch, setNotice } = model;
  useLayoutEffect(() => { actions.current = { run: model.run, openTableSize }; }, [model.run, openTableSize]);

  useLayoutEffect(() => {
    const layer = host.current, source = layer?.parentElement;
    if (!layer || !source) return;
    const doc = source.ownerDocument, win = doc.defaultView!;
    const listeners = new AbortController(), { signal } = listeners;
    let frame = 0, armed: number | null = null, tableTaken = false;
    let barTarget: Target | null = null, listTarget: Target | null = null;
    let dismissed: { doc: EditorState['doc']; from: number } | null = null;
    let options: WritingOption[] = [], query: string | null = null, selected = -1;
    let candidate: WritingCandidate | null = null;
    let composingAt: CompositionStart | null = null;
    let pendingCommit: { start: CompositionStart; token: string; expires: number } | null = null;
    const resetCandidates = () => { armed = null; candidate = null; pendingCommit = null; };
    let described: { field: HTMLElement; controls: string | null; descendant: string | null } | null = null;

    const body = (editor: EditorView) => nativeMarkdownElement(editor) ?? editor.contentDOM;
    const isBody = (editor: EditorView, target: EventTarget | null) => target instanceof Node && body(editor).contains(target);
    const inGrid = (target: EventTarget | null) => target instanceof Element && !!target.closest(pickerLayer);
    const live = () => {
      const editor = view.current, { session, closing } = store.getState();
      if (!editor || !source.contains(editor.dom) || !session || session.draft.content.format !== 'markdown' ||
          closing || !canEdit.current || composing.current || session.composing || editor.compositionStarted ||
          editor.state.readOnly || editor.dom.querySelector('.cm-search') || doc.querySelector(modal)) return null;
      const native = nativeMarkdownElement(editor), { main } = editor.state.selection;
      if (native && (nativeInputOffset(native) + native.selectionStart !== main.from || nativeInputOffset(native) + native.selectionEnd !== main.to)) return null;
      return { editor, session, version: session.localVersion, state: editor.state };
    };
    const valid = (item: Target | null) => {
      const now = item && live();
      return now && item.editor === now.editor && item.session === now.session && item.version === now.version && item.state.doc === now.state.doc && item.state.selection.eq(now.state.selection) ? item : null;
    };
    const schedule = () => {
      if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; refresh(); });
    };
    const clearAria = () => {
      if (!described) return;
      const { field, controls, descendant } = described;
      for (const [name, value] of [['aria-controls', controls], ['aria-activedescendant', descendant]] as const) {
        if (value === null) field.removeAttribute(name); else field.setAttribute(name, value);
      }
      described = null;
    };
    const describe = (editor: EditorView) => {
      const field = body(editor);
      if (described?.field === field) return;
      clearAria();
      described = { field, controls: field.getAttribute('aria-controls'), descendant: field.getAttribute('aria-activedescendant') };
      field.setAttribute('aria-controls', listId);
    };
    const clearList = () => {
      listTarget = null;
      list.hidden = true;
      query = null;
      selected = -1;
      clearAria();
    };
    const clearBar = (refocus = false) => {
      const editor = barTarget?.editor ?? view.current;
      barTarget = null;
      bar.hidden = true;
      buttons.forEach(button => { button.tabIndex = -1; });
      if (refocus && editor && view.current === editor) focusMarkdownInput(editor);
    };
    const { bar, list, buttons } = createWritingAssistDom(layer, listId, (action, button) => {
      const target = valid(barTarget);
      if (!target || !emptyWritingLine(target.state) || bar.hidden) return;
      if (action.kind === 'table-size') {
        tableTaken = true;
        actions.current.openTableSize(button);
      } else {
        clearBar();
        actions.current.run(action);
      }
    }, signal);
    const choose = (index: number) => {
      const target = valid(listTarget), item = options[index];
      const content = target?.session.draft.content;
      if (!target || !item || list.hidden || content?.format !== 'markdown') return;
      const { from } = target, to = target.state.selection.main.head;
      resetCandidates();
      clearList();
      try {
        const offset = sourceOffsetMapper(content.source, target.state.doc);
        const eol = content.textFormat.eol === 'crlf' ? '\r\n' : '\n';
        const insert = item.insert.replaceAll('\n', eol);
        const lo = offset(from), hi = offset(to);
        if (!tablePatch.current?.([{ from: lo, to: hi, expected: content.source.slice(lo, hi), insert }], {
          caretFromInsertion: item.caret ?? item.insert.length,
          ...(item.selectTo === undefined ? {} : { selectionEndFromInsertion: item.selectTo }),
        })) setNotice('正文或光标已变化，未应用候选。');
        else setNotice('');
      } catch (error) {
        setNotice(error instanceof Error ? error.message : String(error));
      }
      focusMarkdownInput(target.editor);
    };
    const select = (index: number) => {
      const previous = list.children.item(selected);
      previous?.classList.remove('cherry-suggester-panel__item--selected');
      previous?.setAttribute('aria-selected', 'false');
      selected = index;
      const option = list.children.item(index) as HTMLElement | null;
      if (!option) return;
      option.classList.add('cherry-suggester-panel__item--selected');
      option.setAttribute('aria-selected', 'true');
      described?.field.setAttribute('aria-activedescendant', option.id);
      if (option.offsetTop < list.scrollTop || option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = option.offsetTop - list.clientHeight / 2 + option.offsetHeight / 2;
    };
    const refresh = (forceBar = false) => {
      const now = live(), focus = doc.activeElement;
      const bodyFocused = !!now && isBody(now.editor, focus);
      const toolbarFocused = bar.contains(focus);
      const gridFocused = tableTaken && inGrid(focus);
      if (!gridFocused && !doc.querySelector(pickerLayer)) tableTaken = false;
      if (pendingCommit) {
        const { start, token, expires } = pendingCommit;
        if (performance.now() >= expires || view.current !== start.editor || store.getState().session !== start.session ||
            !isBody(start.editor, focus)) pendingCommit = null;
        else if (now && bodyFocused) {
          const committed = committedWritingCandidate(start.state, start.from, token, now.state);
          if (committed) { candidate = committed; pendingCommit = null; }
        }
        if (pendingCommit) { clearList(); clearBar(); schedule(); return; }
      }
      if (!now || !bodyFocused && !toolbarFocused && !gridFocused) {
        resetCandidates();
        clearList(); clearBar();
        return;
      }
      const { editor, state } = now;
      const fence = armed !== null && bodyFocused ? fenceWritingLine(state) : null;
      const extra = candidate && bodyFocused ? candidateOptions(state, candidate) : null;
      const panel = fence && fence.line.from === armed ? {
        from: fence.line.from, label: '代码围栏语言候选', input: fence.query,
        options: writingFenceOptions(fence.query).map(language => ({ label: language, insert: `\`\`\`${language}\n\n\`\`\`\n`, caret: 4 + language.length })),
      } : extra && candidate ? { ...extra, from: candidate.from } : null;
      if (panel?.options.length) {
        const key = `${panel.label}:${panel.input}`;
        if (query !== key) {
          query = key;
          options = panel.options;
          selected = -1;
          clearAria();
          list.setAttribute('aria-label', panel.label);
          renderWritingOptions(list, options);
        }
        if (placeWritingAssist(editor, layer, list, panel.from, false)) {
          listTarget = { ...now, from: panel.from };
          describe(editor);
          clearBar();
          return;
        }
      }
      clearList();
      const line = emptyWritingLine(state);
      if (!line || !forceBar && dismissed?.doc === state.doc && dismissed.from === line.from ||
          !placeWritingAssist(editor, layer, bar, line.from, true)) {
        clearBar(toolbarFocused);
        return;
      }
      if (forceBar) dismissed = null;
      barTarget = { ...now, from: line.from };
    };

    layer.addEventListener('pointerdown', event => {
      if (event.button === 0 && (event.target instanceof Element && event.target.closest('button,[role="option"]'))) event.preventDefault();
    }, { signal });
    list.addEventListener('click', event => {
      const option = event.target instanceof Element ? event.target.closest<HTMLElement>('[role="option"]') : null;
      if (option?.dataset.optionIndex !== undefined) choose(Number(option.dataset.optionIndex));
    }, { signal });
    const focusButton = (index: number) => {
      buttons.forEach((button, i) => { button.tabIndex = i === index ? 0 : -1; });
      buttons[index]?.focus({ preventScroll: true });
    };
    const dismissBar = (target: Target, focus: boolean) => {
      dismissed = { doc: target.state.doc, from: target.from };
      clearBar(focus);
    };
    bar.addEventListener('keydown', event => {
      const item = valid(barTarget);
      if (!item || event.isComposing || event.keyCode === 229) return;
      const index = buttons.indexOf(event.target as HTMLButtonElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : event.key === 'ArrowLeft' ?
        (index + buttons.length - 1) % buttons.length : event.key === 'ArrowRight' ? (index + 1) % buttons.length : -1;
      if (event.key === 'Escape') dismissBar(item, true);
      else if (next >= 0) focusButton(next);
      else return;
      event.preventDefault(); event.stopPropagation();
    }, { signal });
    source.addEventListener('keydown', event => {
      const editor = view.current;
      if (!editor || !isBody(editor, event.target) || event.defaultPrevented || event.isComposing || event.keyCode === 229 || composing.current || editor.compositionStarted) return;
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key === 'F10') {
        refresh(true);
        if (!valid(barTarget)) return;
        focusButton(0);
      } else if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && valid(listTarget)) {
        if (event.key === 'ArrowDown') select((selected + 1) % options.length);
        else if (event.key === 'ArrowUp') select(selected <= 0 ? options.length - 1 : selected - 1);
        else if (event.key === 'Enter' && selected >= 0) choose(selected);
        else if (event.key === 'Escape') { resetCandidates(); clearList(); }
        else {
          if (event.key === 'Tab' || event.key === 'Enter') { resetCandidates(); clearList(); }
          return;
        }
      } else if (event.key === 'Escape' && valid(barTarget)) dismissBar(barTarget!, false);
      else return;
      event.preventDefault(); event.stopPropagation();
    }, { capture: true, signal });
    source.addEventListener(selectionChangedEvent, event => {
      const update = (event as CustomEvent<ViewUpdate>).detail;
      if (!update || update.view !== view.current) return;
      const focus = doc.activeElement;
      if (isBody(update.view, focus) && !composing.current && !update.view.compositionStarted && !store.getState().session?.composing) {
        armed = nextWritingFence(armed, update.transactions);
        candidate = nextWritingCandidate(candidate, update.transactions);
        if (pendingCommit && update.transactions.some(tx => tx.docChanged && !tx.isUserEvent('input.type.compose'))) {
          // A platform may deliver the final part as a normal insertion after compositionend.
          const { start, token } = pendingCommit;
          if (!committedWritingCandidate(start.state, start.from, token, update.state)) pendingCommit = null;
        }
      } else { armed = null; candidate = null; }
      if (update.docChanged || !update.startState.selection.eq(update.state.selection)) dismissed = null;
      schedule();
    }, { signal });
    source.addEventListener('markdown-reading-layout', schedule, { signal });
    source.addEventListener('compositionstart', event => {
      resetCandidates(); clearList(); clearBar();
      const editor = view.current, { session } = store.getState();
      const selection = editor?.state.selection;
      composingAt = editor && session && isBody(editor, event.target) && selection?.ranges.length === 1 && selection.main.empty
        ? { editor, session, state: editor.state, from: selection.main.head } : null;
    }, { capture: true, signal });
    source.addEventListener('compositionend', event => {
      const token = event.data;
      if (composingAt && writingPunctuationCommit(token)) pendingCommit = { start: composingAt, token, expires: performance.now() + 350 };
      composingAt = null;
      schedule();
    }, { signal });
    for (const event of ['focusin', 'focusout']) doc.addEventListener(event, schedule, { signal });
    doc.addEventListener('pointerdown', event => {
      if (layer.contains(event.target as Node) || tableTaken && inGrid(event.target)) return;
      resetCandidates();
      clearList();
      schedule();
    }, { capture: true, signal });
    doc.addEventListener('scroll', event => {
      const target = event.target;
      if (target === doc || target instanceof Node && (source.contains(target) && !list.contains(target) || target.contains(source))) schedule();
    }, { capture: true, passive: true, signal });
    win.addEventListener('resize', schedule, { signal });
    win.addEventListener('blur', () => { resetCandidates(); clearList(); clearBar(); }, { signal });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(layer);
    const unsubscribe = store.subscribe((next, previous) => {
      if (next.session !== previous.session) { resetCandidates(); composingAt = null; dismissed = null; clearList(); clearBar(); }
      if (next.closing !== previous.closing || next.session !== previous.session || next.session?.composing) schedule();
    });
    schedule();
    return () => {
      listeners.abort(); observer?.disconnect(); unsubscribe(); win.cancelAnimationFrame(frame);
      clearAria(); bar.remove(); list.remove();
    };
  }, [view, store, composing, canEdit, tablePatch, setNotice, listId]);
  return <div className="cherry-writing-assist" ref={host} />;
}
