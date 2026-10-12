import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { Bold, FilePlus2, Italic, List, ListOrdered, Moon, RotateCcw, Search, Sun, Trash2, Undo2, Redo2, X } from 'lucide-react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { documentSchema, displayTitle, toEditorContent, type Note, type NoteDraft } from './domain/notes';
import type { WorkspaceStore } from './state/workspace';
import './styles.css';
import { BackupPanel, type BackupService } from './BackupPanel';
import { keepDialogFocus } from './lifecycle/dialogFocus';

type Theme = 'dark' | 'light';

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => localStorage.getItem('mosaicmind-theme') === 'light' ? 'light' : 'dark');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('mosaicmind-theme', theme);
  }, [theme]);
  return [theme, () => setTheme(value => value === 'dark' ? 'light' : 'dark')];
}

function formatDate(date: string): string {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));
}

function NoteEditor({ store, note, draft, disabled }: { store: WorkspaceStore; note: Note; draft: NoteDraft; disabled: boolean }) {
  const [, setToolbarVersion] = useState(0);
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: false })],
    content: toEditorContent(note.document),
    editable: !disabled,
    editorProps: { attributes: { 'aria-label': '笔记正文', class: 'prose-editor' } },
    onUpdate: ({ editor: instance }) => {
      if (store.getState().active?.id !== note.id) return;
      const parsed = documentSchema.safeParse(instance.getJSON());
      if (!parsed.success) { store.getState().reportEditorError(); return; }
      const current = store.getState().draft;
      if (!current) return;
      store.getState().acceptEditorUpdate({ ...current, document: parsed.data, plainText: instance.getText({ blockSeparator: '\n' }) });
    },
  }, [note.id]);

  useEffect(() => { editor?.setEditable(!disabled, false); }, [editor, disabled]);
  useEffect(() => {
    if (!editor) return;
    const update = () => setToolbarVersion(value => value + 1);
    editor.on('selectionUpdate', update);
    editor.on('transaction', update);
    return () => { editor.off('selectionUpdate', update); editor.off('transaction', update); };
  }, [editor]);

  return (
    <section className="editor-panel" aria-label="笔记编辑器">
      <div className="editor-toolbar" role="toolbar" aria-label="文字格式">
        <button type="button" title="粗体 Ctrl+B" aria-label="粗体" aria-pressed={editor?.isActive('bold') ?? false} disabled={disabled || !editor} onClick={() => editor?.chain().focus().toggleBold().run()}><Bold size={16} /></button>
        <button type="button" title="斜体 Ctrl+I" aria-label="斜体" aria-pressed={editor?.isActive('italic') ?? false} disabled={disabled || !editor} onClick={() => editor?.chain().focus().toggleItalic().run()}><Italic size={16} /></button>
        <span className="toolbar-separator" aria-hidden="true" />
        <button type="button" title="项目符号列表" aria-label="项目符号列表" aria-pressed={editor?.isActive('bulletList') ?? false} disabled={disabled || !editor} onClick={() => editor?.chain().focus().toggleBulletList().run()}><List size={16} /></button>
        <button type="button" title="编号列表" aria-label="编号列表" aria-pressed={editor?.isActive('orderedList') ?? false} disabled={disabled || !editor} onClick={() => editor?.chain().focus().toggleOrderedList().run()}><ListOrdered size={16} /></button>
        <span className="toolbar-separator" aria-hidden="true" />
        <button type="button" title="撤销 Ctrl+Z" aria-label="撤销编辑" disabled={disabled || !editor?.can().undo()} onClick={() => editor?.chain().focus().undo().run()}><Undo2 size={16} /></button>
        <button type="button" title="重做 Ctrl+Shift+Z" aria-label="重做编辑" disabled={disabled || !editor?.can().redo()} onClick={() => editor?.chain().focus().redo().run()}><Redo2 size={16} /></button>
      </div>
      <div className="editor-scroll">
        <input className="title-input" aria-label="笔记标题" placeholder="未命名笔记" maxLength={200}
          value={draft.title} readOnly={disabled}
          onChange={event => store.getState().edit({ ...draft, title: event.target.value })} />
        <EditorContent editor={editor} />
      </div>
    </section>
  );
}

function ConfirmDelete({ title, onCancel, onConfirm }: { title: string; onCancel: () => void; onConfirm: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    cancelRef.current?.focus();
    return () => { if (dialog?.open) dialog.close(); if (previousFocus instanceof HTMLElement) previousFocus.focus(); };
  }, []);
  return (
    <dialog ref={dialogRef} className="dialog" aria-labelledby="delete-title" aria-describedby="delete-description" onKeyDown={keepDialogFocus} onCancel={event => { event.preventDefault(); onCancel(); }}>
      <h2 id="delete-title">移到回收站？</h2>
      <p id="delete-description">将“{title}”移到回收站。笔记仍保存在本机，可随时恢复。</p>
      <div className="dialog-actions"><button ref={cancelRef} type="button" onClick={onCancel}>取消</button><button className="danger" type="button" onClick={onConfirm}>移到回收站</button></div>
    </dialog>
  );
}

export function App({ store, backups }: { store: WorkspaceStore; backups?: BackupService | undefined }) {
  const { notes, active, draft, query, view, busy: working, closing, loading, saveStatus, editorInvalid, error } = useStore(store);
  const busy = working || closing;
  const [theme, toggleTheme] = useTheme();
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; revision: number; title: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [backupOpen, setBackupOpen] = useState(false);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (event.altKey || event.shiftKey || event.isComposing) return;
      if ((confirmDelete || backupOpen) && ['k', 'n', 's'].includes(key)) { event.preventDefault(); return; }
      if (key === 'k') { event.preventDefault(); searchRef.current?.focus(); }
      if (key === 'n') { event.preventDefault(); void store.getState().createNote(); }
      if (key === 's') { event.preventDefault(); void store.getState().save(); }
    };
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      const current = store.getState();
      if (current.saveStatus !== 'saved' || current.busy) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => { window.removeEventListener('keydown', handleKey); window.removeEventListener('beforeunload', handleBeforeUnload); };
  }, [store, confirmDelete, backupOpen]);

  const count = Array.from(draft?.plainText ?? '').length;
  const statusText = saveStatus === 'saved' ? '已保存在本机' : saveStatus === 'dirty' ? '等待自动保存' : saveStatus === 'saving' ? '正在保存' : '保存失败';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span><span>MosaicMind</span></div>
        <label className="search-field"><Search size={16} aria-hidden="true" /><span className="sr-only">搜索笔记</span><input ref={searchRef} value={query} onChange={event => store.getState().setQuery(event.target.value)} placeholder="搜索标题与正文" aria-keyshortcuts="Control+K Meta+K" /><kbd aria-hidden="true">Ctrl K</kbd></label>
        <button className="icon-button theme-button" type="button" onClick={toggleTheme} title={theme === 'dark' ? '切换浅色主题' : '切换深色主题'} aria-label={theme === 'dark' ? '切换浅色主题' : '切换深色主题'}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
      </header>
      <div className="workspace-grid">
        <aside className="sidebar" aria-label="笔记导航">
          <div className="sidebar-heading"><span>工作区</span><button className="icon-button" type="button" title="新建笔记 Ctrl+N" aria-label="新建笔记" disabled={busy} onClick={() => void store.getState().createNote()}><FilePlus2 size={18} /></button></div>
          <nav className="nav-list" aria-label="笔记分类">
            <button type="button" className={view === 'notes' ? 'active' : ''} aria-current={view === 'notes' ? 'page' : undefined} disabled={busy} onClick={() => void store.getState().setView('notes')}>我的笔记</button>
            <button type="button" className={view === 'trash' ? 'active' : ''} aria-current={view === 'trash' ? 'page' : undefined} disabled={busy} onClick={() => void store.getState().setView('trash')}>回收站</button>
          </nav>
          <div className="list-heading"><span>{view === 'notes' ? '笔记' : '已删除'}{query ? ' · 搜索结果' : ''}</span><span>{loading ? '…' : notes.length}</span></div>
          <div className="note-list" role="list" aria-label="笔记列表">
            {notes.map(note => <div role="listitem" key={note.id}><button type="button" className={`note-list-item ${active?.id === note.id ? 'selected' : ''}`} aria-current={active?.id === note.id ? 'true' : undefined} disabled={busy} onClick={() => void store.getState().openNote(note.id)}><strong>{displayTitle(note.title)}</strong><span>{note.excerpt || '暂无正文'}</span><small>{formatDate(note.updatedAt)}</small></button></div>)}
            {!loading && notes.length === 0 && <p className="list-empty">{query ? '没有找到匹配的笔记。' : view === 'trash' ? '回收站为空。' : '尚无笔记。点击右上角新建。'}</p>}
          </div>
          {backups && <button className="backup-button" type="button" disabled={busy} onClick={() => setBackupOpen(true)}>本地备份与恢复</button>}
        </aside>
        <main className="main-panel">
          {error && <div className="error-banner" role="alert"><span>{error}</span>{!editorInvalid && <button type="button" onClick={() => void store.getState().retry()}>重试</button>}<button type="button" aria-label="关闭错误提示" onClick={() => store.setState({ error: null })}><X size={16} /></button></div>}
          {active && draft ? <NoteEditor key={active.id} store={store} note={active} draft={draft} disabled={busy || !!active.deletedAt} /> : <div className="welcome"><span className="welcome-mark" aria-hidden="true"><i /><i /><i /><i /></span><h1>{view === 'trash' ? '从回收站选择笔记' : '从一则笔记开始'}</h1><p>{view === 'trash' ? '已删除的笔记仍保留在本机，选择后可以恢复。' : '写下想法，正文会自动保存到本机数据库。'}</p>{view === 'notes' && <button className="primary-button" type="button" disabled={busy} onClick={() => void store.getState().createNote()}><FilePlus2 size={17} />新建笔记</button>}</div>}
        </main>
        <aside className="inspector" aria-label="笔记信息">
          <div className="inspector-title">笔记信息</div>
          {active && draft ? <>
            <dl className="metadata"><div><dt>状态</dt><dd aria-live="polite">{active.deletedAt ? '在回收站' : statusText}</dd></div><div><dt>字符数</dt><dd>{count.toLocaleString('zh-CN')}</dd></div><div><dt>创建于</dt><dd>{formatDate(active.createdAt)}</dd></div><div><dt>更新于</dt><dd>{formatDate(active.updatedAt)}</dd></div><div><dt>本地版本</dt><dd>{active.revision}</dd></div></dl>
            <div className="inspector-actions">
              {saveStatus === 'error' && !editorInvalid && <><button type="button" onClick={() => void store.getState().save()}>重试保存</button><button type="button" onClick={() => void store.getState().saveAsNew()}>另存为新笔记</button></>}
              {active.deletedAt ? <button type="button" disabled={busy} onClick={() => void store.getState().setDeleted(false)}><RotateCcw size={16} />恢复笔记</button> : <button type="button" disabled={busy} onClick={() => setConfirmDelete({ id: active.id, revision: active.revision, title: displayTitle(draft.title) })}><Trash2 size={16} />移到回收站</button>}
            </div>
          </> : <p className="inspector-empty">选择一则笔记，查看保存状态与修改时间。</p>}
        </aside>
      </div>
      <footer className="statusbar"><span aria-live="polite">{active && !active.deletedAt ? statusText : '本地工作区'}</span><span>本地优先 · 笔记内容不会自动上传</span></footer>
      {confirmDelete && <ConfirmDelete title={confirmDelete.title} onCancel={() => setConfirmDelete(null)} onConfirm={() => { const target = confirmDelete; setConfirmDelete(null); void store.getState().setDeleted(true, target); }} />}
      {backupOpen && backups && <BackupPanel store={store} service={backups} onClose={() => setBackupOpen(false)} />}
    </div>
  );
}
