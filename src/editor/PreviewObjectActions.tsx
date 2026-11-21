import { PreviewCodeLanguage } from './PreviewCodeLanguage';
import { PreviewCopyAction } from './PreviewCopyAction';
import { PreviewCodeBodyButton } from './PreviewCodeBodyButton';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Ellipsis } from 'lucide-react';
import { VectorButton } from '../ui/VectorButton';
import type { MarkdownLinkAction } from '../application/markdownLinkActions';
import './previewObjectActions.css';

export type LinkEditor = (action: MarkdownLinkAction) => void;
export type ResolveLinkEditor = (offset: number) => LinkEditor | null;
export type ResolveVersionedLinkEditor = (offset: number, version: number) => LinkEditor | null;

export function PreviewCodeActions({
  value,
  language,
  allowed,
  beforeCopy,
  blockFrom,
}: {
  value: string;
  language: unknown;
  allowed?: (() => boolean) | undefined;
  beforeCopy?: ReactNode;
  blockFrom?: number | undefined;
}) {
  const copy = <PreviewCopyAction value={value} label="复制代码" allowed={allowed} />;
  return (
    <div className="preview-code-actions" data-reading-search-ignore>
      <PreviewCodeLanguage blockFrom={blockFrom} language={language} />
      <span className="preview-code-controls">{beforeCopy}{copy}<PreviewCodeBodyButton blockFrom={blockFrom} /></span>
    </div>
  );
}

export function PreviewLinkActions({
  url,
  resolve,
  allowed,
}: {
  url: string;
  resolve?: (() => LinkEditor | null) | undefined;
  allowed?: (() => boolean) | undefined;
}) {
  const trigger = useRef<HTMLButtonElement>(null),
    field = useRef<HTMLInputElement>(null),
    composing = useRef(false);
  const [menu, setMenu] = useState<{ editor: LinkEditor | null } | null>(null);
  const [editing, setEditing] = useState(false),
    [error, setError] = useState('');
  useLayoutEffect(() => {
    if (editing) {
      field.current?.focus({ preventScroll: true });
      field.current?.select();
    }
  }, [editing]);
  const close = () => {
    setMenu(null);
    setEditing(false);
    setError('');
    trigger.current?.focus({ preventScroll: true });
  };
  const apply = (action: MarkdownLinkAction) => {
    if (!menu?.editor || composing.current) return;
    try {
      const pane = trigger.current?.closest<HTMLElement>('.markdown-preview-pane');
      menu.editor(action);
      close();
      pane?.focus({ preventScroll: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  return (
    <span
      className="preview-link-actions"
      data-reading-search-ignore
      onKeyDown={(event) => {
        if (
          event.key === 'Escape' &&
          menu &&
          !event.nativeEvent.isComposing &&
          event.keyCode !== 229 &&
          !composing.current
        ) {
          event.stopPropagation();
          event.preventDefault();
          close();
        }
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) && !editing) setMenu(null);
      }}
    >
      <VectorButton
        ref={trigger}
        type="button"
        aria-label="链接操作"
        title="链接操作"
        aria-expanded={!!menu}
        onClick={() => {
          if (menu) {
            close();
            return;
          }
          if (!allowed || allowed()) setMenu({ editor: resolve?.() ?? null });
        }}
      >
        <Ellipsis size={14} aria-hidden="true" />
      </VectorButton>
      {menu && (
        <span className="preview-link-menu" role="group" aria-label="链接操作">
          <PreviewCopyAction key={url} value={url} label="复制链接" allowed={allowed} />
          {menu.editor && (
            <>
              {!editing && (
                <VectorButton
                  type="button"
                  onClick={() => {
                    setEditing(true);
                    setError('');
                  }}
                >
                  编辑链接
                </VectorButton>
              )}
              <VectorButton type="button" onClick={() => apply({ kind: 'unlink' })}>
                取消链接
              </VectorButton>
            </>
          )}
          {editing && (
            <span className="preview-link-edit">
              <input
                ref={field}
                type="text"
                inputMode="url"
                aria-label="链接地址"
                defaultValue={url}
                maxLength={4096}
                onChange={() => error && setError('')}
                onCompositionStart={() => {
                  composing.current = true;
                }}
                onCompositionEnd={() => {
                  composing.current = false;
                }}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    !event.nativeEvent.isComposing &&
                    event.keyCode !== 229 &&
                    !composing.current
                  ) {
                    event.preventDefault();
                    apply({ kind: 'set', url: event.currentTarget.value });
                  }
                }}
              />
              <VectorButton type="button" onClick={() => apply({ kind: 'set', url: field.current?.value ?? '' })}>
                应用地址
              </VectorButton>
              <VectorButton type="button" onClick={close}>
                关闭链接编辑
              </VectorButton>
            </span>
          )}
          {error && <span role="alert">{error}</span>}
        </span>
      )}
    </span>
  );
}
