import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { EditorView } from '@codemirror/view';
import type { Root } from 'mdast';
import { analyzeMarkdown } from '../../services/markdownPipeline';
import { createMarkdownAnalyzer, type MarkdownAnalyzer } from '../../services/markdownPreviewClient';
import type { DocumentSession } from '../documentSession';
import { focusMarkdownInput, nativeMarkdownElement } from '../markdownInputFocus';
import { pendingDocumentComposition } from '../pendingDocumentEdits';
import { sourceOffsetMapper } from '../sourceChanges';
import {
  paragraphActionAvailable,
  paragraphAt,
  paragraphBlocks,
  paragraphMoveAvailable,
  prepareParagraphAction,
  type ParagraphAction,
} from '../markdownParagraphActions';
import {
  paragraphHandlePosition,
  paragraphDropLine,
  paragraphMenuGap,
  paragraphMenuWidth,
  paragraphPointerPosition,
} from './paragraphHandlePosition';
import { installParagraphDrag } from './paragraphDrag';
import { selectionChangedEvent } from './markdownSelectionTarget';
import type { useCherryController } from './useCherryController';
import './markdownParagraphHandle.css';

type Context = Pick<
  ReturnType<typeof useCherryController>,
  'analysisRef' | 'view' | 'store' | 'canEdit' | 'composing' | 'tablePatch' | 'setNotice'
>;
type Snapshot = {
  editor: EditorView;
  doc: EditorView['state']['doc'];
  session: DocumentSession;
  source: string;
  version: number;
  eol: '\n' | '\r\n';
};
type Blocks = NonNullable<ReturnType<typeof paragraphBlocks>>;
type Target = Snapshot & {
  blocks: Blocks;
  index: number;
  position: NonNullable<ReturnType<typeof paragraphHandlePosition>>;
};
const commands = [
  ['to-paragraph', '转为段落'],
  ['to-quote', '转为引用'],
  ['up', '上移段落'],
  ['down', '下移段落'],
  ['duplicate', '复制段落'],
  ['delete', '删除段落'],
] as const;
const modal = 'dialog[open],[role="dialog"][aria-modal="true"]';

export function MarkdownParagraphHandle({
  analysisRef,
  view,
  store,
  canEdit,
  composing,
  tablePatch,
  setNotice,
}: Context) {
  const layer = useRef<HTMLDivElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const [shown, setShown] = useState<{ target: Target; open: boolean } | null>(null);
  const [dropLine, setDropLine] = useState<ReturnType<typeof paragraphDropLine>>(null);
  const control = useRef<{ open(): void; apply(action: ParagraphAction): void; close(focus: boolean): void } | null>(
    null,
  );

  useEffect(() => {
    const overlay = layer.current,
      host = overlay?.parentElement;
    if (!overlay || !host) return;
    const document = host.ownerDocument,
      win = document.defaultView!;
    const abort = new AbortController(),
      { signal } = abort;
    let active: Target | null = null,
      frozen = false,
      frame = 0,
      evidence: PointerEvent | null = null;
    let validator: MarkdownAnalyzer | null = null,
      validating = false;
    let cache: {
      doc: Snapshot['doc'];
      source: string;
      ast: Root;
      blocks: Blocks;
      offset: ReturnType<typeof sourceOffsetMapper>;
    } | null = null;

    function eligible(): Snapshot | null {
      const editor = view.current,
        { session, closing } = store.getState();
      const content = session?.draft.content;
      if (
        !editor ||
        !session ||
        content?.format !== 'markdown' ||
        closing ||
        !canEdit.current ||
        composing.current ||
        session.composing ||
        editor.compositionStarted ||
        editor.state.readOnly ||
        pendingDocumentComposition(session)
      )
        return null;
      const mode = editor.dom.closest('.markdown-panes')?.getAttribute('data-mode');
      if (
        (mode !== 'source' && mode !== 'split') ||
        editor.dom.querySelector('.cm-search') ||
        document.querySelector(modal)
      )
        return null;
      return {
        editor,
        session,
        doc: editor.state.doc,
        version: session.localVersion,
        source: content.source,
        eol: content.textFormat.eol === 'crlf' ? '\r\n' : '\n',
      };
    }
    function same(a: Snapshot, b: Snapshot | null) {
      return (
        !!b &&
        a.session === b.session &&
        a.version === b.version &&
        a.editor === b.editor &&
        a.doc === b.doc &&
        a.source === b.source
      );
    }
    function resolve(snapshot: Snapshot, at: number, keyboard = false): Target | null {
      const { editor, doc, source } = snapshot,
        result = analysisRef.current;
      if (!result || result.noteId !== snapshot.session.noteId || result.localVersion !== snapshot.version) return null;
      const { ast } = result.analysis;
      if (!cache || cache.doc !== doc || cache.source !== source || cache.ast !== ast) {
        const blocks = paragraphBlocks(source, ast);
        if (!blocks) return null;
        try {
          cache = { doc, source, ast, blocks, offset: sourceOffsetMapper(source, doc) };
        } catch {
          return null;
        }
      }
      const { blocks, offset } = cache;
      const index = paragraphAt(blocks, offset(at)),
        block = blocks[index];
      if (!block || block.line > doc.lines) return null;
      if (!keyboard && active?.index === index && same(active, snapshot)) return active;
      const position =
        paragraphHandlePosition(editor, host!, doc.line(block.line).from) ??
        (keyboard ? paragraphHandlePosition(editor, host!, at) : null);
      return position ? { ...snapshot, blocks, index, position } : null;
    }
    function close(focus: boolean) {
      const editor = active?.editor;
      stopDrag();
      setDropLine(null);
      active = null;
      frozen = false;
      evidence = null;
      if (frame) {
        win.cancelAnimationFrame(frame);
        frame = 0;
      }
      setShown(null);
      if (focus && editor === view.current && editor?.dom.isConnected) focusMarkdownInput(editor);
    }
    function open() {
      if (validating || !active || !same(active, eligible())) {
        close(false);
        return;
      }
      if (active.position.width < 88 || active.position.height < 48) {
        close(false);
        setNotice('源码窗格太小，无法打开段落操作。');
        return;
      }
      frozen = true;
      setShown({ target: active, open: true });
    }
    async function apply(action: ParagraphAction | { destination: number }) {
      const target = active;
      if (!frozen || !target || validating) return;
      close(false);
      if (view.current === target.editor) focusMarkdownInput(target.editor);
      const current = () => !signal.aborted && same(target, eligible());
      const changed = '段落已改变或当前不可编辑，请重新打开段落操作。';
      if (!current()) {
        setNotice(changed);
        return;
      }
      validating = true;
      try {
        const plan = prepareParagraphAction(target.source, target.blocks, target.index, action, target.eol);
        if (!plan) throw new Error('paragraph_range_rejected');
        let ast: Root;
        // No whole-document parse on hover or typing. Move large explicit checks off the UI thread.
        if (plan.next.length > 65536) {
          setNotice('正在核对段落原文…');
          validator ??= createMarkdownAnalyzer({ latest: true });
          const { analysis } = await validator.analyze(
            { source: plan.next, noteId: target.session.noteId, localVersion: target.version, purpose: 'references' },
            current,
          );
          ast = analysis.ast;
        } else ast = analyzeMarkdown(plan.next, 'references').ast;
        if (!current()) {
          if (!signal.aborted) setNotice(changed);
          return;
        }
        if (
          !plan.preservesBlocks(ast) ||
          !tablePatch.current?.([plan.patch], { caretFromInsertion: plan.caretFromInsertion })
        ) {
          throw new Error('paragraph_context_rejected');
        }
        const label = typeof action === 'object' ? '拖动段落' : commands.find(([name]) => name === action)![1];
        setNotice(`${label}完成，可撤销。`);
      } catch {
        validator?.dispose();
        validator = null;
        if (!signal.aborted) setNotice(current() ? '无法安全修改此段落，原文未改变。' : changed);
      } finally {
        validating = false;
      }
    }
    control.current = {
      open,
      close,
      apply: (action) => {
        void apply(action);
      },
    };

    function invalidate() {
      if (!active || same(active, eligible())) return;
      const editor = active.editor,
        focused = overlay!.contains(document.activeElement);
      close(false);
      if (focused)
        queueMicrotask(() => {
          if (view.current === editor && editor.dom.isConnected && document.activeElement === document.body)
            focusMarkdownInput(editor);
        });
    }
    const unsub = store.subscribe(invalidate);
    host.addEventListener(selectionChangedEvent, invalidate, { signal });
    host.addEventListener('compositionstart', () => close(false), { capture: true, signal });
    host.addEventListener(
      'keydown',
      (event) => {
        if (
          !(event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey && event.key === 'F10') ||
          event.isComposing ||
          event.keyCode === 229
        )
          return;
        const snapshot = eligible(),
          target = event.target;
        if (
          validating ||
          !snapshot ||
          !(target instanceof HTMLElement) ||
          !(snapshot.editor.contentDOM.contains(target) || target === nativeMarkdownElement(snapshot.editor))
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        const { main, ranges } = snapshot.editor.state.selection;
        const input = nativeMarkdownElement(snapshot.editor);
        active =
          ranges.length === 1 && main.empty && (!input || input.selectionStart === input.selectionEnd)
            ? resolve(snapshot, main.head, true)
            : null;
        if (!active) {
          close(false);
          setNotice('请将光标放在顶层段落或单段引用内，等待正文分析完成后重试。');
          return;
        }
        open();
      },
      { capture: true, signal },
    );
    function dropTarget(event: PointerEvent) {
      if (!active || !same(active, eligible()) || !cache) return null;
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const pointer = paragraphPointerPosition(active.editor, { target, clientX: event.clientX, clientY: event.clientY });
      if (pointer === null) return null;
      const index = paragraphAt(active.blocks, cache.offset(pointer));
      if (!paragraphMoveAvailable(active.blocks, active.index, index)) return null;
      const block = active.blocks[index]!;
      // Drop after the hovered block when moving down, before it when moving up.
      const after = index > active.index;
      const position = after ? active.doc.lineAt(active.doc.line(block.line).from +
        active.source.slice(block.from, block.to).replace(/\r\n/gu, '\n').length).to : active.doc.line(block.line).from;
      const line = paragraphDropLine(active.editor, host!, position, after);
      return line ? { index, line } : null;
    }
    const stopDrag = installParagraphDrag(overlay, signal, {
      begin() {
        if (frozen || !active || validating || !same(active, eligible()) || active.blocks[active.index]?.type !== 'paragraph') return false;
        frozen = true;
        return true;
      },
      click() { frozen = false; },
      update(event) { setDropLine(dropTarget(event)?.line ?? null); },
      drop(event) {
        const drop = dropTarget(event);
        if (drop) void apply({ destination: drop.index });
        else close(false);
      },
      cancel: close,
    });
    host.addEventListener(
      'pointermove',
      (event) => {
        if (
          validating ||
          frozen ||
          event.buttons ||
          event.pointerType === 'touch' ||
          overlay.contains(event.target as Node)
        )
          return;
        evidence = event;
        if (frame) return;
        frame = win.requestAnimationFrame(() => {
          frame = 0;
          const pointer = evidence,
            snapshot = eligible();
          if (!pointer || frozen) return;
          if (!snapshot) {
            if (active) close(false);
            return;
          }
          const position = paragraphPointerPosition(snapshot.editor, pointer);
          const target = position === null ? null : resolve(snapshot, position);
          if (target === active) return;
          active = target;
          setShown(target ? { target, open: false } : null);
        });
      },
      { passive: true, signal },
    );
    host.addEventListener(
      'pointerleave',
      () => {
        if (!frozen && active) close(false);
      },
      { signal },
    );
    host.addEventListener(
      'scroll',
      (event) => {
        if (active && !overlay.contains(event.target as Node)) close(overlay.contains(document.activeElement));
      },
      { capture: true, signal },
    );
    document.addEventListener(
      'pointerdown',
      (event) => {
        if (active && !overlay.contains(event.target as Node)) close(false);
      },
      { capture: true, signal },
    );
    document.addEventListener(
      'focusin',
      (event) => {
        if (frozen && !overlay.contains(event.target as Node)) close(false);
      },
      { signal },
    );
    const resized = () => {
      if (active) close(overlay.contains(document.activeElement));
    };
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resized);
    resize?.observe(host);
    win.addEventListener('resize', resized, { signal });
    return () => {
      abort.abort();
      stopDrag();
      validator?.dispose();
      unsub();
      resize?.disconnect();
      win.cancelAnimationFrame(frame);
      control.current = null;
    };
  }, [analysisRef, canEdit, composing, setNotice, store, tablePatch, view]);

  const open = shown?.open;
  useLayoutEffect(() => {
    if (open) menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [open]);
  const { x, y, width, height } = shown?.target.position ?? { x: 0, y: 0, width: 0, height: 0 };
  const menuWidth = Math.min(paragraphMenuWidth, width),
    menuHeight = Math.min(222, height);
  return (
    <div ref={layer} className="markdown-paragraph-layer">
      {dropLine && <span className="markdown-paragraph-drop-line" aria-hidden="true"
        style={{ left: dropLine.x, top: dropLine.y, width: dropLine.width }} />}
      {shown && (
        <button
          type="button"
          className="markdown-paragraph-handle"
          tabIndex={-1}
          aria-label="段落操作"
          title={shown.target.blocks[shown.target.index]?.type === 'paragraph'
            ? '段落操作（Ctrl+Shift+F10），按住拖动' : '段落操作（Ctrl+Shift+F10）'}
          aria-keyshortcuts="Control+Shift+F10"
          aria-haspopup="menu"
          aria-expanded={!!open}
          aria-controls={open ? id : undefined}
          style={{ left: x, top: y }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => (open ? control.current?.close(true) : control.current?.open())}
        >
          <span className="markdown-paragraph-dots" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i} />
            ))}
          </span>
        </button>
      )}
      {shown?.open && (
        <div
          ref={menu}
          id={id}
          className="markdown-paragraph-menu"
          role="menu"
          aria-label="段落操作"
          style={{
            left: Math.min(width - menuWidth, x + 28 + paragraphMenuGap),
            top: Math.min(y, height - menuHeight),
            width: menuWidth,
            maxHeight: menuHeight,
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' || event.key === 'Tab') {
              if (event.key === 'Escape') event.preventDefault();
              event.stopPropagation();
              control.current?.close(true);
              return;
            }
            if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            const choices = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
            const current = choices.indexOf(event.target as HTMLButtonElement);
            const next =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? choices.length - 1
                  : (current + (event.key === 'ArrowUp' ? -1 : 1) + choices.length) % choices.length;
            choices[next]?.focus();
          }}
        >
          {commands.map(([action, label]) => (
            <button
              key={action}
              type="button"
              role="menuitem"
              tabIndex={-1}
              data-danger={action === 'delete' || undefined}
              disabled={!paragraphActionAvailable(shown.target.source, shown.target.blocks, shown.target.index, action)}
              onClick={() => control.current?.apply(action)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
