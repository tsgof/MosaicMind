import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Check, CornerDownLeft, X } from 'lucide-react';
import { TABLE_GRID_LIMITS } from './markdownTablePaste';
import type { CellSelection } from './previewTableCellEditing';
import { useInlineCellPosition } from './useInlineCellPosition';
import './previewInlineTableCell.css';

const validInput = (text: string) => text.length <= TABLE_GRID_LIMITS.cell && !/[\r\0]/u.test(text);
const invalidInput = '单元格不能包含无效字符，且暂存上限为 8192 个字符。';

type Props = {
  cell: HTMLTableCellElement;
  pane: HTMLElement;
  value: string;
  dirty: boolean;
  stale: boolean;
  error: string;
  inComposition: boolean;
  change(value: string): void;
  composing(value: boolean): void;
  report(message: string): void;
  selection: CellSelection | undefined;
  navigate(direction: -1 | 1): boolean;
  apply(next?: boolean): void;
  cancel(focus: boolean): void;
};

export function PreviewInlineTableCell({
  cell,
  pane,
  value,
  selection,
  navigate,
  dirty,
  stale,
  error,
  inComposition,
  change,
  composing,
  report,
  apply,
  cancel,
}: Props) {
  const input = useRef<HTMLTextAreaElement>(null),
    host = useRef<HTMLDivElement>(null);
  const busy = useRef(false),
    beforeComposition = useRef(''),
    focusOnShow = useRef(true),
    initialSelection = useRef(selection);
  const { cell: box, pane: viewport } = useInlineCellPosition(cell, pane, stale && !inComposition);
  const floating = !box;
  const visible = viewport.width > 0 && viewport.height > 0 && (!!box || stale || dirty);
  useLayoutEffect(() => {
    focusOnShow.current = true;
  }, [cell]);
  const style = box ? getComputedStyle(cell) : null;
  const label = useRef(
    cell.parentElement instanceof HTMLTableRowElement && cell.parentElement.rowIndex === 0
      ? `编辑表头：第 ${cell.cellIndex + 1} 列`
      : `编辑表格单元格：第 ${cell.parentElement instanceof HTMLTableRowElement ? cell.parentElement.rowIndex : 1} 行，第 ${cell.cellIndex + 1} 列`,
  ).current;
  const panelStyle: CSSProperties = box
    ? ({
        top: box.top,
        left: box.left,
        width: box.width,
        height: box.height,
        '--cell-actions-top': box.bottom + 32 > Math.min(innerHeight, viewport.bottom) ? '-30px' : '100%',
      } as CSSProperties)
    : {
        left: Math.max(viewport.left + 6, 6),
        width: Math.max(0, Math.min(410, viewport.right - viewport.left - 12, innerWidth - viewport.left - 12)),
        bottom: Math.max(6, innerHeight - viewport.bottom + 6),
      };
  useLayoutEffect(() => {
    if (visible && !floating && focusOnShow.current) {
      focusOnShow.current = false;
      const field = input.current, initial = initialSelection.current;
      initialSelection.current = undefined;
      field?.focus({ preventScroll: true });
      if (initial === 'all') field?.select();
      else if (initial?.node.parentNode === cell && initial.node.textContent === field?.value)
        field?.setSelectionRange(initial.offset, initial.offset);
    }
  }, [visible, floating, cell]);
  useLayoutEffect(() => {
    const doc = pane.ownerDocument;
    const dismissClean = (event: PointerEvent) => {
      if (busy.current && event.target instanceof Node && !host.current?.contains(event.target)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (
        !dirty &&
        !stale &&
        event.target instanceof Node &&
        !host.current?.contains(event.target) &&
        !cell.contains(event.target)
      )
        cancel(false);
    };
    doc.addEventListener('pointerdown', dismissClean, true);
    return () => doc.removeEventListener('pointerdown', dismissClean, true);
  }, [cancel, cell, dirty, pane, stale]);
  const acceptValue = (next: string) => {
    if (!validInput(next)) {
      report(invalidInput);
      return;
    }
    change(next);
  };
  return createPortal(
    <div
      ref={host}
      className="cherry-previewer-table-content-handler preview-inline-cell"
      hidden={!visible}
      data-floating={floating || undefined}
      style={panelStyle}
      role="group"
      aria-label="单元格原位编辑"
      onKeyDown={(event) => {
        if (busy.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          cancel(true);
        }
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          event.stopPropagation();
          if (!stale) apply(event.shiftKey && !event.altKey);
        }
      }}
    >
      <div className="cherry-previewer-table-content-handler__input" hidden={floating && !stale}>
        <textarea
          ref={input}
          aria-label={label}
          aria-keyshortcuts="Control+Enter Meta+Enter Control+Shift+Enter Meta+Shift+Enter Escape"
          rows={1}
          maxLength={TABLE_GRID_LIMITS.cell}
          readOnly={stale && !inComposition}
          spellCheck={false}
          value={value}
          onKeyDown={(event) => {
            if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey || busy.current ||
                event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (navigate(event.shiftKey ? -1 : 1)) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          onChange={(event) => (busy.current ? change(event.target.value) : acceptValue(event.target.value))}
          onPaste={(event) => {
            const { selectionStart, selectionEnd } = event.currentTarget;
            const text = event.clipboardData.getData('text/plain').replace(/\r\n?/gu, '\n');
            if (!stale && !validInput(value.slice(0, selectionStart) + text + value.slice(selectionEnd))) {
              event.preventDefault();
              event.stopPropagation();
              report(invalidInput);
            }
          }}
          onDrop={(event) => event.preventDefault()}
          onCompositionStart={() => {
            busy.current = true;
            beforeComposition.current = value;
            composing(true);
          }}
          onCompositionEnd={(event) => {
            busy.current = false;
            composing(false);
            if (validInput(event.currentTarget.value)) change(event.currentTarget.value);
            else {
              change(beforeComposition.current);
              report(invalidInput);
            }
          }}
          style={
            style
              ? {
                  textAlign: style.textAlign as CSSProperties['textAlign'],
                  fontSize: style.fontSize,
                  fontFamily: style.fontFamily,
                  lineHeight: style.lineHeight,
                  padding: style.padding,
                  paddingBottom: 0,
                }
              : undefined
          }
        />
      </div>
      <div
        className="preview-inline-cell-actions"
        onMouseDown={(event) => {
          if (busy.current) event.preventDefault();
        }}
      >
        {floating && !stale ? (
          <button
            type="button"
            title="返回待应用单元格"
            aria-label="返回待应用单元格"
            onClick={() => {
              focusOnShow.current = true;
              cell.scrollIntoView({ block: 'center', inline: 'center' });
            }}
          >
            <CornerDownLeft size={13} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            title="应用（Ctrl+Enter）；应用并前往下一格（Ctrl+Shift+Enter）"
            aria-label="应用单元格修改"
            disabled={stale}
            onClick={() => {
              if (!busy.current) apply();
            }}
          >
            <Check size={13} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          title="取消（Esc）"
          aria-label="取消单元格修改"
          onClick={() => {
            if (!busy.current) cancel(true);
          }}
        >
          <X size={13} aria-hidden="true" />
        </button>
      </div>
      {(error || stale) && (
        <p role="alert" className="preview-inline-cell-error">
          {stale ? '表格已改变或不再可编辑；可选中复制暂存文字，或取消后重开。' : error}
        </p>
      )}
    </div>,
    pane.ownerDocument.body,
  );
}
