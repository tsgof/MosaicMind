import { VectorBox } from '../ui/VectorBox';
import { VectorField } from '../ui/VectorField';
import { VectorDocument } from '../ui/VectorDocument';
import { VectorButton } from '../ui/VectorButton';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Italic, List, ListOrdered, Undo2, Redo2 } from 'lucide-react';
import { documentSchema, toEditorContent, type Note, type NoteDraft } from '../domain/notes';
import type { NoteContent } from '../domain/noteContent';
import type { WorkspaceStore } from '../state/workspace';
import { markdownSettings } from './markdownSettings';

export function RichTextEditor({
  store,
  note,
  draft,
  disabled,
  context,
}: {
  store: WorkspaceStore;
  note: Note;
  draft: NoteDraft & { content: Extract<NoteContent, { format: 'tiptap' }> };
  disabled: boolean;
  context?: ReactNode;
}) {
  const [, setToolbarVersion] = useState(0);
  const panel = useRef<HTMLElement>(null);
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);
  const editor = useEditor(
    {
      extensions: [StarterKit.configure({ link: false })],
      content: toEditorContent(draft.content.document),
      editable: !disabled,
      editorProps: {
        attributes: { 'aria-label': '笔记正文', class: 'prose-editor' },
        handleKeyDown: (_view, event) => {
          if (event.key !== 'Tab' || event.isComposing) return false;
          const instance = editorRef.current;
          if (!instance || instance.isDestroyed || markdownSettings.getState().value.tabMovesFocus) return false;
          if (event.shiftKey) {
            if (!instance.can().liftListItem('listItem')) return false;
            instance.chain().focus().liftListItem('listItem').run();
            return true;
          }
          if (!instance.can().sinkListItem('listItem')) return false;
          instance.chain().focus().sinkListItem('listItem').run();
          return true;
        },
      },
      onUpdate: ({ editor: instance }) => {
        if (store.getState().active?.id !== note.id) return;
        const parsed = documentSchema.safeParse(instance.getJSON());
        if (!parsed.success) {
          store.getState().reportEditorError();
          return;
        }
        const current = store.getState().draft;
        if (!current) return;
        store.getState().acceptEditorUpdate({
          ...current,
          content: { format: 'tiptap', schemaVersion: 1, document: parsed.data },
        });
      },
    },
    [note.id],
  );
  editorRef.current = editor;

  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);
  useEffect(() => {
    const element = panel.current,
      session = store.getState().session;
    if (!element || !session) return;
    let pendingEnd: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      clearTimeout(pendingEnd);
      store.getState().setComposition(true);
    };
    const end = () => {
      clearTimeout(pendingEnd);
      // Let ProseMirror's DOM observer capture the final native commit before
      // resuming autosave/checkpoints or permitting navigation and closing.
      pendingEnd = setTimeout(() => {
        if (store.getState().session === session) store.getState().setComposition(false);
      }, 0);
    };
    element.addEventListener('compositionstart', start, true);
    element.addEventListener('compositionend', end);
    return () => {
      clearTimeout(pendingEnd);
      element.removeEventListener('compositionstart', start, true);
      element.removeEventListener('compositionend', end);
      session.composing = false;
    };
  }, [store]);
  useEffect(() => {
    if (!editor) return;
    const update = () => setToolbarVersion((value) => value + 1);
    editor.on('selectionUpdate', update);
    editor.on('transaction', update);
    return () => {
      editor.off('selectionUpdate', update);
      editor.off('transaction', update);
    };
  }, [editor]);

  return (
    <section ref={panel} className="editor-panel" aria-label="笔记编辑器">
      <VectorBox copy as="div" className="editor-toolbar" role="toolbar" aria-label="文字格式">
        {context}
        <VectorButton
          type="button"
          title="粗体 Ctrl+B"
          aria-label="粗体"
          aria-pressed={editor?.isActive('bold') ?? false}
          disabled={disabled || !editor}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold size={16} />
        </VectorButton>
        <VectorButton
          type="button"
          title="斜体 Ctrl+I"
          aria-label="斜体"
          aria-pressed={editor?.isActive('italic') ?? false}
          disabled={disabled || !editor}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic size={16} />
        </VectorButton>
        <VectorBox as="span" className="toolbar-separator" aria-hidden="true" />
        <VectorButton
          type="button"
          title="项目符号列表"
          aria-label="项目符号列表"
          aria-pressed={editor?.isActive('bulletList') ?? false}
          disabled={disabled || !editor}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List size={16} />
        </VectorButton>
        <VectorButton
          type="button"
          title="编号列表"
          aria-label="编号列表"
          aria-pressed={editor?.isActive('orderedList') ?? false}
          disabled={disabled || !editor}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered size={16} />
        </VectorButton>
        <VectorBox as="span" className="toolbar-separator" aria-hidden="true" />
        <VectorButton
          type="button"
          title="撤销 Ctrl+Z"
          aria-label="撤销编辑"
          disabled={disabled || !editor?.can().undo()}
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo2 size={16} />
        </VectorButton>
        <VectorButton
          type="button"
          title="重做 Ctrl+Shift+Z"
          aria-label="重做编辑"
          disabled={disabled || !editor?.can().redo()}
          onClick={() => editor?.chain().focus().redo().run()}
        >
          <Redo2 size={16} />
        </VectorButton>
      </VectorBox>
      <div className="editor-scroll">
        <VectorField
          className="title-input"
          aria-label="笔记标题"
          placeholder="未命名文档"
          maxLength={200}
          value={draft.title}
          readOnly={disabled}
          onChange={(event) => store.getState().edit({ ...draft, title: event.target.value })}
        />
        <VectorDocument as="div" editing><EditorContent editor={editor} /></VectorDocument>
      </div>
    </section>
  );
}
