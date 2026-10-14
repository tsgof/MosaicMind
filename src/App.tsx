import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { Bold, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, CloudOff, Download, FilePlus2, FolderOpen, GitBranch, Grid2X2, Import, Italic, LayoutDashboard, List, ListOrdered, MessageSquareWarning, Moon, MoreHorizontal, Network, PanelRightClose, PanelRightOpen, Pin, Plus, RotateCcw, Search, Settings, SlidersHorizontal, Sparkles, Sun, Tags, Trash2, Undo2, Redo2, Upload, X, Paperclip, Star, Archive } from 'lucide-react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { documentSchema, displayTitle, toEditorContent, type Note, type NoteDraft } from './domain/notes';
import type { WorkspaceStore } from './state/workspace';
import './styles.css';
import { BackupPanel, type BackupService } from './BackupPanel';
import { keepDialogFocus } from './lifecycle/dialogFocus';
import type { LibraryRepository } from './repositories/libraryRepository';
import type { Asset } from './domain/library';
import { importAsset } from './services/assetImporter';
import { createAssetStorage } from './services/assetStorage';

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

function AssetTray({ assets, selected, onToggle, onDismiss, onFavorite, onAttach, currentNoteId }: { assets: Asset[]; selected: string[]; onToggle: (id: string) => void; onDismiss: () => void; onFavorite: () => void; onAttach: () => void; currentNoteId?: string | undefined }) {
  if (!assets.length) return null;
  return <section className="asset-tray" aria-label="素材收件箱"><div className="asset-tray-head"><strong>素材收件箱</strong><span>{assets.length} 项</span><button type="button" onClick={onFavorite} title="收藏所选"><Star size={14} /></button><button type="button" onClick={onDismiss} title="忽略所选"><Archive size={14} /></button>{currentNoteId && <button type="button" onClick={onAttach} title="附加到当前笔记"><Paperclip size={14} /></button>}</div>{assets.map(asset => <label key={asset.id} className="asset-row"><input type="checkbox" checked={selected.includes(asset.id)} onChange={() => onToggle(asset.id)} /><span className="asset-kind">{asset.kind}</span><strong title={asset.originalFileName}>{asset.originalFileName}</strong><small>{asset.processingStatus === 'failed' ? '失败，可重试' : asset.processingStatus}</small></label>)}</section>;
}

export function App({ store, backups, library }: { store: WorkspaceStore; backups?: BackupService | undefined; library?: LibraryRepository | undefined }) {
  const { active, draft, query, view, busy: working, closing, saveStatus, editorInvalid, error } = useStore(store);
  const busy = working || closing;
  const [theme, toggleTheme] = useTheme();
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; revision: number; title: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<'notes' | 'canvas' | 'mindmap' | 'graph' | 'timeline'>('notes');
  const [navItem, setNavItem] = useState('inbox');
  const [offline, setOffline] = useState(false);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [selectedAssets, setSelectedAssets] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [versions, setVersions] = useState<{ revision: number; title: string; createdAt: string }[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const refreshAssets = useCallback(async () => { if (library) setAssets(await library.listAssets(navItem === 'inbox' ? 'inbox' : 'all')); }, [library, navItem]);
  useEffect(() => { void refreshAssets(); }, [refreshAssets]);
  const importFiles = async (files: FileList | File[]) => { if (!library) return; setImporting(true); for (const file of Array.from(files)) { try { const storage = await createAssetStorage(); await importAsset({ name: file.name, type: file.type, size: file.size, stream: () => file.stream() as ReadableStream<Uint8Array>, storage }, library); } catch (error) { store.setState({ error: error instanceof Error ? error.message : '导入失败，请重试。' }); } } await refreshAssets(); setImporting(false); };
  void assets; void selectedAssets; void importing;
  const activeId = active?.id;
  useEffect(() => { if (library && activeId) void library.versions(activeId).then(items => setVersions(items.map(item => ({ revision: item.revision, title: item.title, createdAt: item.createdAt })))); }, [library, activeId]);
  void versions;
  useEffect(() => { const button = document.querySelector<HTMLButtonElement>('button[aria-label="导入资料"]'); if (!button) return; const open = () => fileInputRef.current?.click(); button.addEventListener('click', open); return () => button.removeEventListener('click', open); }, [library]);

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

  const nav = [{ id: 'inbox', label: '收件箱', icon: Download, count: 3 }, { id: 'knowledge', label: '知识库', icon: LayoutDashboard }, { id: 'projects', label: '项目', icon: FolderOpen }, { id: 'review', label: '待确认项', icon: MessageSquareWarning, count: 2 }, { id: 'revisit', label: '复习', icon: Tags }, { id: 'workshop', label: '成果工坊', icon: Sparkles }];
  const tabs = [{ id: 'notes', label: '笔记', icon: FilePlus2 }, { id: 'canvas', label: '画布', icon: Grid2X2 }, { id: 'mindmap', label: '思维导图', icon: GitBranch }, { id: 'graph', label: '知识图谱', icon: Network }, { id: 'timeline', label: '时间线', icon: SlidersHorizontal }];
  const EmptyView = () => <div className="view-empty"><div className="empty-icon"><Plus size={20} /></div><h2>{activeTab === 'canvas' ? '画布尚未建立' : activeTab === 'mindmap' ? '从一则笔记开始梳理' : activeTab === 'graph' ? '知识图谱等待关系' : activeTab === 'timeline' ? '时间线还没有事件' : view === 'trash' ? '从回收站选择笔记' : '从一则笔记开始'}</h2><p>{activeTab === 'notes' ? '把想法写下来，内容会自动保存在本机。' : '选择资料或创建第一个节点，开始组织你的知识。'}</p><button className="primary-button" type="button" disabled={busy} onClick={() => void store.getState().createNote()}><Plus size={16} />新建笔记</button></div>;
  return (<div className="app-shell" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); void importFiles(event.dataTransfer.files); }}>
    <input ref={fileInputRef} className="sr-only" type="file" multiple accept=".md,.markdown,.txt,.pdf,image/*,audio/*" onChange={event => { if (event.target.files) void importFiles(event.target.files); event.currentTarget.value = ''; }} />
    <AssetTray assets={assets} selected={selectedAssets} onToggle={id => setSelectedAssets(value => value.includes(id) ? value.filter(item => item !== id) : [...value, id])} onDismiss={() => { void library?.dismissInbox(selectedAssets); setSelectedAssets([]); void refreshAssets(); }} onFavorite={() => { void library?.bulkFavorite(selectedAssets, true); setSelectedAssets([]); void refreshAssets(); }} onAttach={() => { if (active) void Promise.all(selectedAssets.map(id => library?.attach(id, active.id))); }} currentNoteId={active?.id} />
    <header className="topbar"><div className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>{!collapsed && <span>MosaicMind</span>}</div><button className="project-switch" title="切换项目"><span>星港世界观</span><ChevronDown size={14} /></button><label className="search-field"><Search size={16} aria-hidden="true" /><span className="sr-only">搜索笔记</span><input ref={searchRef} value={query} onChange={event => store.getState().setQuery(event.target.value)} placeholder="搜索笔记、实体、素材…" aria-keyshortcuts="Control+K Meta+K" /><kbd aria-hidden="true">Ctrl K</kbd></label><div className="top-actions"><button className="icon-button" title="导入资料" aria-label="导入资料"><Import size={17} /></button><button className="icon-button sync-button" title={offline ? '离线模式' : '已同步'} aria-label={offline ? '离线模式' : '已同步'} onClick={() => setOffline(v => !v)}>{offline ? <CloudOff size={17} /> : <Upload size={17} />}</button><button className="icon-button" title="AI 状态：手动触发" aria-label="AI 状态"><Sparkles size={17} /></button><button className="icon-button" title="设置" aria-label="设置"><Settings size={17} /></button><button className="icon-button" title={theme === 'dark' ? '切换浅色主题' : '切换深色主题'} aria-label={theme === 'dark' ? '切换浅色主题' : '切换深色主题'} onClick={toggleTheme}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button></div></header>
    <div className="workspace-grid" data-collapsed={collapsed} data-inspector={inspectorOpen}>
      <aside className="sidebar" aria-label="主导航"><div className="sidebar-heading"><button className="icon-button" title={collapsed ? '展开导航' : '折叠导航'} aria-label={collapsed ? '展开导航' : '折叠导航'} onClick={() => setCollapsed(v => !v)}>{collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}</button>{!collapsed && <><span>工作区</span><button className="icon-button" type="button" title="新建笔记 Ctrl+N" aria-label="新建笔记" disabled={busy} onClick={() => void store.getState().createNote()}><Plus size={18} /></button></>}</div><nav className="nav-list">{nav.map(item => { const Icon = item.icon; return <button key={item.id} type="button" className={navItem === item.id ? 'active' : ''} onClick={() => setNavItem(item.id)} title={collapsed ? item.label : undefined}><Icon size={16} /><span>{!collapsed && item.label}</span>{!collapsed && item.count && <b>{item.count}</b>}</button>; })}<button type="button" className={navItem === 'notes' ? 'active' : ''} onClick={() => { setNavItem('notes'); void store.getState().setView('notes'); }} title={collapsed ? '我的笔记' : undefined}><Pin size={16} /><span>{!collapsed && '我的笔记'}</span></button></nav>{!collapsed && <div className="sidebar-lower"><button className="backup-button" type="button" disabled={busy} onClick={() => setBackupOpen(true)}><Upload size={15} />本地备份与恢复</button><button className="trash-link" type="button" onClick={() => void store.getState().setView('trash')}><Trash2 size={15} />回收站</button></div>}</aside>
      <main className="main-panel">{error && <div className="error-banner" role="alert"><span>{error}</span>{!editorInvalid && <button type="button" onClick={() => void store.getState().retry()}>重试</button>}<button type="button" aria-label="关闭错误提示" onClick={() => store.setState({ error: null })}><X size={16} /></button></div>}<div className="view-tabs" role="tablist">{tabs.map(tab => { const Icon = tab.icon; return <button key={tab.id} role="tab" aria-selected={activeTab === tab.id} className={activeTab === tab.id ? 'active' : ''} onClick={() => setActiveTab(tab.id as typeof activeTab)}><Icon size={15} />{tab.label}</button>; })}<span className="tab-spacer" /><button className="icon-button" title="更多视图" aria-label="更多视图"><MoreHorizontal size={17} /></button></div>{activeTab === 'notes' && active && draft ? <NoteEditor key={active.id} store={store} note={active} draft={draft} disabled={busy || !!active.deletedAt} /> : <EmptyView />}</main>
      {inspectorOpen && <aside className="inspector" aria-label="当前内容检视器"><div className="inspector-title"><span>检视器</span><button className="icon-button" title="隐藏检视器" aria-label="隐藏检视器" onClick={() => setInspectorOpen(false)}><PanelRightClose size={16} /></button></div>{active && draft ? <><div className="inspector-entity"><div className="entity-icon"><FilePlus2 size={16} /></div><div><strong>{displayTitle(draft.title)}</strong><span>笔记 · 本地内容</span></div></div><section className="inspector-section"><h3>属性</h3><dl className="metadata"><div><dt>状态</dt><dd aria-live="polite">{active.deletedAt ? '在回收站' : statusText}</dd></div><div><dt>字符数</dt><dd>{count.toLocaleString('zh-CN')}</dd></div><div><dt>更新于</dt><dd>{formatDate(active.updatedAt)}</dd></div><div><dt>版本</dt><dd>{active.revision}</dd></div></dl></section><section className="inspector-section"><h3>关系 <small>0</small></h3><p className="muted-copy">保存后可从这里连接相关实体。</p></section><section className="inspector-section"><h3>来源证据</h3><div className="evidence">本地笔记正文<span>置信度 100%</span></div></section><section className="inspector-section"><h3>AI 线索</h3><p className="muted-copy">手动触发分析，结果会保留来源。</p></section><div className="inspector-actions">{saveStatus === 'error' && !editorInvalid && <><button type="button" onClick={() => void store.getState().save()}>重试保存</button><button type="button" onClick={() => void store.getState().saveAsNew()}>另存为新笔记</button></>}{active.deletedAt ? <button type="button" disabled={busy} onClick={() => void store.getState().setDeleted(false)}><RotateCcw size={16} />恢复笔记</button> : <button type="button" disabled={busy} onClick={() => setConfirmDelete({ id: active.id, revision: active.revision, title: displayTitle(draft.title) })}><Trash2 size={16} />移到回收站</button>}</div></> : <div className="inspector-empty"><CircleHelp size={17} /><p>选择内容后查看属性、关系、来源证据和 AI 线索。</p><button type="button" onClick={() => void store.getState().createNote()}><Plus size={15} />创建第一则笔记</button></div>}</aside>}
      {!inspectorOpen && <button className="inspector-reveal" title="显示检视器" aria-label="显示检视器" onClick={() => setInspectorOpen(true)}><PanelRightOpen size={16} /></button>}
    </div><footer className="statusbar"><span aria-live="polite">{offline ? '离线 · 更改保存在本机' : active && !active.deletedAt ? statusText : '本地工作区'}</span><span>{working ? '任务进行中…' : 'AI：手动触发'}</span><span>本地优先 · 隐私保护</span></footer>
      {confirmDelete && <ConfirmDelete title={confirmDelete.title} onCancel={() => setConfirmDelete(null)} onConfirm={() => { const target = confirmDelete; setConfirmDelete(null); void store.getState().setDeleted(true, target); }} />}
      {backupOpen && backups && <BackupPanel store={store} service={backups} onClose={() => setBackupOpen(false)} />}
    </div>
  );
}
