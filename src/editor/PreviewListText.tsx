import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { MarkdownListTextTarget } from '../application/markdownListText';
import { VectorButton } from '../ui/VectorButton';
import { listTextOutdated, type ListTextEditing } from './useListTextEditing';
import './previewListText.css';

const ListTextContext = createContext<ListTextEditing | null>(null);
export function PreviewListTextScope({ value, children }: { value: ListTextEditing; children: ReactNode }) {
  return <ListTextContext.Provider value={value}>{children}</ListTextContext.Provider>;
}

function EditableListText({
  model,
  id,
  value,
  caret,
}: {
  model: ListTextEditing;
  id: number;
  value: string;
  caret: number;
}) {
  const editor = useRef<HTMLSpanElement>(null);
  const [initial] = useState(value);
  useLayoutEffect(() => {
    const node = editor.current!;
    node.textContent = initial;
    node.focus({ preventScroll: true });
    if (node.firstChild) window.getSelection()?.collapse(node.firstChild, Math.min(caret, initial.length));
    const singleLine = (event: InputEvent) => {
      if (!event.isComposing && ['insertParagraph', 'insertLineBreak'].includes(event.inputType))
        event.preventDefault();
    };
    node.addEventListener('beforeinput', singleLine);
    return () => node.removeEventListener('beforeinput', singleLine);
  }, [caret, id, initial]);
  return (
    <span
      ref={editor}
      className="preview-list-text-editor"
      role="textbox"
      aria-label="列表项文字"
      aria-multiline={false}
      aria-keyshortcuts="Control+Enter Escape"
      contentEditable="plaintext-only"
      onInput={(event) => model.update(id, { value: event.currentTarget.textContent ?? '' })}
      onCompositionStart={() => model.update(id, { composing: true })}
      onCompositionEnd={(event) => model.update(id, { composing: false, value: event.currentTarget.textContent ?? '' })}
      onPaste={(event) => {
        if (/[\r\n\p{Zl}\p{Zp}]/u.test(event.clipboardData.getData('text/plain'))) {
          event.preventDefault();
          model.report('列表项只接受单行文字，多行粘贴未插入。');
        }
      }}
      onDrop={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229 || model.store.getState().edit?.composing) return;
        if (event.key === 'Enter' || event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (event.key === 'Escape') model.finish(false);
          else if (event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) model.finish(true);
        }
      }}
    />
  );
}

export function PreviewListText({ target, text }: { target: MarkdownListTextTarget; text: string }) {
  const model = useContext(ListTextContext);
  return model ? <ListTextSlot model={model} target={target} text={text} /> : text;
}

function ListTextSlot({
  model,
  target,
  text,
}: {
  model: ListTextEditing;
  target: MarkdownListTextTarget;
  text: string;
}) {
  const edit = useStore(model.store, (s) => (s.edit?.itemFrom === target.itemFrom ? s.edit : null));
  const active = edit && edit.version === model.version && edit.revision === model.revision && model.enabled;
  if (!model.enabled && !active) return text;
  const padding = target.from - target.textOffset;
  return (
    <span
      className="preview-list-text"
      data-list-item-from={target.itemFrom}
      tabIndex={active ? undefined : 0}
      aria-keyshortcuts={active ? undefined : 'Enter F2'}
      onClick={(event) => {
        if (
          active ||
          event.defaultPrevented ||
          event.ctrlKey ||
          event.altKey ||
          event.metaKey ||
          window.getSelection()?.isCollapsed === false
        )
          return;
        const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
        const caret =
          range?.startContainer === event.currentTarget.firstChild
            ? range!.startOffset - padding
            : target.expected.length;
        model.begin(target, event.currentTarget, Math.min(target.expected.length, Math.max(0, caret)));
      }}
      onKeyDown={(event) => {
        if (active || event.target !== event.currentTarget || event.nativeEvent.isComposing || event.keyCode === 229)
          return;
        if (event.key !== 'F2' && event.key !== 'Enter') return;
        event.preventDefault();
        event.stopPropagation();
        model.begin(target, event.currentTarget, target.expected.length);
      }}
    >
      {active ? (
        <>
          {text.slice(0, padding)}
          <EditableListText key={edit.id} model={model} id={edit.id} value={edit.value} caret={edit.caret} />
        </>
      ) : (
        text
      )}
    </span>
  );
}

export function PreviewListTextStatus({ model }: { model: ListTextEditing }) {
  const edit = useStore(model.store, (s) => s.edit);
  const message = useStore(model.store, (s) => s.message);
  if (!edit) return message ? <p role="alert">{message}</p> : null;
  // During same-version React commits a focus anchor may briefly be absent.
  const stale = !model.enabled || edit.version !== model.version || edit.revision !== model.revision;
  return (
    <div className="preview-list-text-controls">
      {stale ? (
        <>
          <p role="alert">{listTextOutdated}</p>
          <textarea aria-label="未应用的列表文字" value={edit.value} readOnly />
        </>
      ) : (
        <>
          <VectorButton type="button" title="Ctrl+Enter" disabled={edit.composing} onClick={() => model.finish(true)}>
            应用列表修改
          </VectorButton>
        </>
      )}
      <VectorButton type="button" title="Esc" disabled={edit.composing && !stale} onClick={() => model.finish(false)}>
        取消列表编辑
      </VectorButton>
      {message && !stale && <span role="alert">{message}</span>}
    </div>
  );
}
