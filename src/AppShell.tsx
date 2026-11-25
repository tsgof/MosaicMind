import { WorkbenchSettingsNavigation } from './workbench/workbenchSettingsNavigation';
import { useLayoutEffect, useRef, useState } from 'react';
import { createEditorCommandRegistry, EditorCommandRegistry } from './workbench/editorCommandRegistry';
import { useFocusWriting } from './workbench/useFocusWriting';
import { VectorBox } from './ui/VectorBox';
import { VectorTextarea } from './ui/VectorTextarea';
import { VectorField } from './ui/VectorField';
import { VectorCopy } from './ui/VectorCopy';
import { VectorText } from './ui/VectorText';
import { VectorSurface } from './ui/VectorSurface';
import { VectorButton } from './ui/VectorButton';
import { AssetTray,ConfirmDelete } from './AppDialogs';
import { AppInspector } from './AppInspector';
import { AppTopbar } from './AppTopbar';
import { DocumentTabWorkspace } from './workbench/DocumentTabWorkspace';
import { SettingsDialog } from './workbench/SettingsDialog';
import { ConnectionsPanel } from './application/ConnectionsPanel';
import { TaskStatus } from './workbench/TaskStatus';
import { PowerMonitor } from './workbench/PowerMonitor';
import { WorkspaceDialog } from './workbench/WorkspaceDialog';
import { FilePlus2,FolderOpen,MessageSquareWarning,Paperclip,Plus,Settings,Trash2,X } from 'lucide-react';
import { NoteLibrary } from './NoteLibrary';
import { LibrarySearchField } from './workbench/LibrarySearchField';
import { useLibrarySearchInput } from './workbench/useLibrarySearchInput';
import { LibraryDrawer } from './workbench/LibraryDrawer';
import { focusLibraryExit, useNarrowLibrary } from './workbench/libraryDrawerWindow';
import { MarkdownImportControl } from './MarkdownImportDialog';
import { DocumentExportControl } from './DocumentExportDialog';
import { DraftRecoveryControl } from './DraftRecoveryPanel';
import { NoteHistoryControl } from './NoteHistoryPanel';
import './styles.css';
import { BackupPanel } from './BackupPanel';
import { AnalysisReviewPanel } from './AnalysisReviewPanel';
import { KnowledgeViews } from './views/KnowledgeViews';
import { WhiteboardWorkbench } from './whiteboard/Workbench';
import { MindmapWorkbench } from './mindmap/Workbench';
import type { useAppController } from './useAppController';

export type AppShellModel = ReturnType<typeof useAppController>;
export function AppShell(model: AppShellModel) {
const { fileInputRef, importFiles, mapVisible, collapsed, store, projects, mindmaps, whiteboards, flushCanvasBeforeLeaving, setActiveTab, setNavItem, boardVisible, noteVisible, navItem, showDocument, importRef, exportRef, setBackupOpen, historyRef, setConfirmDelete, filesRef, backups, library, busy, projectId, setProjectFormOpen, core, activeTab, explorer, viewStore, ai, connections, setConnectionsOpen, setSettingsOpen, themePreference, setThemePreference, inspectorOpen, view, projectFormOpen, projectComposing, submitProject, projectName, setProjectName, projectDescription, setProjectDescription, projectError, setProjectError, projectCreating, importing, assetTask, cancelAssetImport, assets, selectedAssets, setSelectedAssets, refreshAssets, active, error, editorInvalid, offline, selectEntity, selectRelation, openNoteFromView, selectAsset, selectEvent, statusText, tabMovesFocus, toggleTabFocus, working, settingsOpen, connectionsOpen, confirmDelete, backupOpen }=model;
const openWorkbenchSettings = () => setSettingsOpen(true);
const [editorCommands] = useState(createEditorCommandRegistry);
const focusWriting = useFocusWriting(store, noteVisible && !!active);
const showInspector = inspectorOpen && !noteVisible && !mapVisible && !boardVisible;
const narrowLibrary = useNarrowLibrary();
const search = useLibrarySearchInput(store);
const [knowledgeQuery, setKnowledgeQuery] = useState('');
const pendingSearchFocus = useRef(false);
const [revealInView, setRevealInView] = useState<typeof activeTab | null>(null);
const restricted = focusWriting.active || mapVisible || boardVisible;
const revealed = restricted && revealInView === activeTab;
const libraryVisible = revealed || (!restricted && !collapsed);
const focusSearch = () => {
  if (search.composing.current || store.getState().session?.composing) return;
  if (restricted) setRevealInView(activeTab);
  else model.setCollapsed(false);
  pendingSearchFocus.current = true;
  search.input.current?.focus({ preventScroll: true });
};
useLayoutEffect(() => {
  if (libraryVisible && pendingSearchFocus.current) {
    pendingSearchFocus.current = false;
    search.input.current?.focus({ preventScroll: true });
  }
  if (!libraryVisible && search.text) search.clear(false);
});
useLayoutEffect(() => { setRevealInView(null); }, [activeTab]);
const drawerOpen = narrowLibrary && libraryVisible;
const dismissLibrary = (opened = false) => {
  if ((!drawerOpen && !revealed) || store.getState().session?.composing || store.getState().busy) return;
  if (revealed) setRevealInView(null);
  else model.setCollapsed(true);
  focusLibraryExit(opened);
};
const openLibraryDocument = async () => { if (await showDocument()) dismissLibrary(true); };
return (
    <EditorCommandRegistry.Provider value={editorCommands}><VectorCopy as="div" className="app-shell">
      <input
        ref={fileInputRef}
        className="sr-only"
        type="file"
        multiple
        accept=".md,.markdown,.txt,.pdf,image/*,audio/*"
        onChange={(event) => {
          if (event.target.files) void importFiles(event.target.files);
          event.currentTarget.value = '';
        }}
      />
      <AppTopbar {...model} focusSearch={focusSearch} focusWriting={focusWriting} editorCommands={editorCommands}/>
      <MarkdownImportControl hidden controlRef={importRef} store={store} projects={projects} onOpened={showDocument}/>
      <DocumentExportControl hidden controlRef={exportRef} store={store}/>
      {library && <NoteHistoryControl hidden controlRef={historyRef} store={store} backend={library}/>}
      {projectFormOpen && <WorkspaceDialog title="新建项目" close={() => setProjectFormOpen(false)}>
        <form onCompositionStart={() => { projectComposing.current = true; }} onCompositionEnd={() => { projectComposing.current = false; }} onKeyDown={event => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229 || projectComposing.current)) event.preventDefault(); }} onSubmit={event => void submitProject(event)}>
          <VectorCopy as="label">项目名称<VectorField autoFocus required maxLength={200} value={projectName} onChange={event => setProjectName(event.target.value)} /></VectorCopy>
          <VectorCopy as="label">说明（可选）<VectorTextarea maxLength={2000} value={projectDescription} onChange={event => setProjectDescription(event.target.value)} /></VectorCopy>
          {projectError && <VectorCopy as="p" role="alert">{projectError}</VectorCopy>}
          <div className="dialog-actions"><VectorButton type="button" onClick={() => { setProjectFormOpen(false); setProjectError(null); }}>取消</VectorButton><VectorButton className="primary-button" type="submit" disabled={projectCreating}>{projectCreating ? '正在创建…' : '创建项目'}</VectorButton></div>
        </form>
      </WorkspaceDialog>}
      <VectorCopy as="div" className="workspace-grid" data-focus-writing={focusWriting.active && !revealed} data-collapsed={!libraryVisible} data-inspector={showInspector} data-mindmap={(mapVisible || boardVisible) && !revealed}>
        <LibraryDrawer narrow={narrowLibrary} visible={libraryVisible} close={dismissLibrary} blocked={() => store.getState().busy || !!store.getState().session?.composing}>
        <aside id="workspace-navigation" className="sidebar vector-panel" aria-label="主导航" hidden={!libraryVisible} ref={search.sidebar} onFocusCapture={event => search.rememberFocus(event.target)} onKeyDown={search.keyDown}><VectorSurface edge="right" />
          <div className="sidebar-heading"><span><VectorText>文档库</VectorText></span><VectorButton type="button" className="icon-button" aria-label="新建笔记" title="新建文档 Ctrl+N" disabled={busy} onClick={async () => { if (await filesRef.current?.create()) dismissLibrary(true); }}><Plus size={18}/></VectorButton>{(narrowLibrary || revealed) && <VectorButton type="button" data-library-close className="icon-button" aria-label="关闭文档库" title="关闭文档库" disabled={busy} onClick={() => dismissLibrary()}><X size={18} aria-hidden="true" /></VectorButton>}</div>
          <LibrarySearchField search={search}/>
          <nav className="nav-list" aria-label="内容范围">
            <VectorButton type="button" className={navItem === 'notes' && view === 'notes' ? 'active' : ''} onClick={() => { void openLibraryDocument(); }}><FilePlus2 size={16}/><span>全部文档</span></VectorButton>
            {library && <VectorButton type="button" className={navItem === 'assets' ? 'active' : ''} onClick={async () => { if (await flushCanvasBeforeLeaving()) { setNavItem('assets'); dismissLibrary(); } }}><Paperclip size={16}/><span>素材库</span></VectorButton>}
            {core && <VectorButton type="button" onClick={() => setProjectFormOpen(true)}><FolderOpen size={16}/><span>新建项目</span></VectorButton>}
            {ai && <VectorButton type="button" className={navItem === 'review' ? 'active' : ''} onClick={async () => { if (await flushCanvasBeforeLeaving()) { setNavItem('review'); dismissLibrary(); } }}><MessageSquareWarning size={16}/><span>AI 审核</span></VectorButton>}
          </nav>
          {drawerOpen && error && <p className="library-drawer-error" role="alert">{error}</p>}
          <NoteLibrary store={store} searchQuery={search.query} searchComposing={search.compositionActive} exitSearchForLocation={() => search.clear(false)} projectName={projects.find(p => p.id === projectId)?.name ?? (projectId ? '当前项目' : '未归属内容')} onOpen={openLibraryDocument} onRename={async () => { if (await showDocument()) filesRef.current?.rename(); }}/>
          <VectorBox className="sidebar-lower"><VectorButton className="trash-link" type="button" onClick={async () => { if (await flushCanvasBeforeLeaving()) { setActiveTab('notes'); setNavItem('notes'); void store.getState().setView('trash'); } }}><Trash2 size={15}/>回收站</VectorButton><VectorButton className="icon-button sidebar-settings" type="button" aria-label="工作台设置：主题与纸面" title="主题与纸面" onClick={openWorkbenchSettings}><Settings size={16} aria-hidden="true" /><span className="sidebar-settings-caption" aria-hidden="true">主题与纸面</span></VectorButton></VectorBox>
        </aside>
        </LibraryDrawer>
        <main className="main-panel vector-panel"><VectorSurface tone="background" />
          {whiteboards && <div className="map-host" hidden={!boardVisible}><WhiteboardWorkbench workspace={whiteboards} projectId={projectId ?? null} visible={boardVisible}/></div>}
          {mindmaps && <div className="map-host" hidden={!mapVisible}><MindmapWorkbench workspace={mindmaps} noteStore={store} projectId={projectId ?? null} projectName={projects.find(p => p.id === projectId)?.name ?? '未归属内容'} visible={mapVisible}/></div>}
          {navItem === 'assets' && <section className="asset-dropzone" aria-label="素材库" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); void importFiles(e.dataTransfer.files); }}><header><VectorCopy as="h2">素材库</VectorCopy><VectorCopy as="p">素材属于当前项目；导入素材不会自动插入后台文档。</VectorCopy><VectorButton type="button" disabled={importing} onClick={() => fileInputRef.current?.click()}>导入素材…</VectorButton></header>{assetTask && <section className="asset-import-status" aria-label="素材导入任务"><VectorCopy as="p" role="status">目标：{projects.find(p => p.id === assetTask.projectId)?.name ?? '未归属内容'} · 已处理 {assetTask.done} / {assetTask.total}{importing ? ` · ${assetTask.file}（${assetTask.bytes.toLocaleString()} / ${assetTask.size.toLocaleString()} 字节）` : assetTask.done < assetTask.total ? ' · 后续文件已取消' : ' · 处理完成'}</VectorCopy>{importing && <VectorButton type="button" onClick={() => { cancelAssetImport.current = true; }}>完成当前文件后停止</VectorButton>}<details><VectorCopy as="summary">逐文件结果（失败项可重新选择重试）</VectorCopy><ul>{assetTask.results.map((item, i) => <VectorCopy as="li" key={i}>{item.name}：{item.result}</VectorCopy>)}</ul></details></section>}
          <AssetTray
            assets={assets}
            selected={selectedAssets}
            onToggle={(id) =>
              setSelectedAssets((value) => (value.includes(id) ? value.filter((item) => item !== id) : [...value, id]))
            }
            onDismiss={() => {
              void library?.dismissInbox(selectedAssets);
              setSelectedAssets([]);
              void refreshAssets();
            }}
            onFavorite={() => {
              void library?.bulkFavorite(selectedAssets, true);
              setSelectedAssets([]);
              void refreshAssets();
            }}
            onAttach={() => {
              if (active) void Promise.all(selectedAssets.map((id) => library?.attach(id, active.id)));
            }}
            currentNoteId={active?.id}
          />
          {!assets.length && <VectorCopy as="p" className="muted-copy">暂无素材，可从文件菜单导入，或拖放文件到此处。</VectorCopy>}</section>}
          {error && (
            <VectorBox copy as="div" className="error-banner" role="alert">
              <VectorCopy as="span">{error}</VectorCopy>
              {!editorInvalid && (
                <VectorButton type="button" onClick={() => void store.getState().retry()}>
                  重试
                </VectorButton>
              )}
              <VectorButton type="button" aria-label="关闭错误提示" onClick={() => store.setState({ error: null })}>
                <X size={16} />
              </VectorButton>
            </VectorBox>
          )}
          <WorkbenchSettingsNavigation.Provider value={openWorkbenchSettings}>
            <DocumentTabWorkspace store={store} visible={noteVisible} busy={busy} />
          </WorkbenchSettingsNavigation.Provider>
          {navItem === 'review' && ai ? (
            <AnalysisReviewPanel repository={ai} assets={assets} mode="review" query={knowledgeQuery} onQueryChange={setKnowledgeQuery} offline={offline} />
          ) : navItem === 'assets' || mapVisible || boardVisible ? null : activeTab !== 'notes' && activeTab !== 'standalone' && activeTab !== 'whiteboard' && explorer && viewStore ? (
            <KnowledgeViews view={activeTab} projectId={projectId} repository={explorer} store={viewStore} onEntitySelect={selectEntity} onRelationSelect={selectRelation} onOpenNote={openNoteFromView} onSelectAsset={selectAsset} onEventSelect={selectEvent} onCreateNote={async () => { const id = await filesRef.current?.create(); return id ? { id } : null; }} />
          ) : activeTab === 'graph' && ai ? (
            <AnalysisReviewPanel repository={ai} assets={assets} mode="graph" query={knowledgeQuery} onQueryChange={setKnowledgeQuery} offline={offline} />
          ) : activeTab === 'notes' && active ? (
            null
          ) : activeTab === 'notes' && !active ? (
            <div className="view-empty"><VectorBox className="empty-icon"><Plus size={20}/></VectorBox><VectorCopy as="h2"><VectorText>从一则笔记开始</VectorText></VectorCopy><VectorCopy as="p">{projectId === undefined ? '先选择项目或未归属范围，再创建笔记。' : '把想法写下来，内容会自动保存在本机。'}</VectorCopy><VectorButton className="primary-button" type="button" disabled={busy} onClick={() => void filesRef.current?.create()}><Plus size={16}/>新建笔记</VectorButton></div>
          ) : (
            <div className="view-empty"><VectorCopy as="h2"><VectorText>当前视图不可用</VectorText></VectorCopy><VectorCopy as="p">请返回文档或选择已连接的知识视图。</VectorCopy></div>
          )}
        </main>
        {showInspector && <AppInspector {...model} />}

      </VectorCopy>
      <footer className="statusbar vector-panel"><VectorSurface edge="top" />
        <VectorCopy as="span" aria-live="polite">
          {boardVisible ? '图示白板 · 保存与恢复状态见白板底栏' : mapVisible ? '独立思维导图 · 保存与布局状态见导图底栏' : noteVisible && active ? active.deletedAt ? '回收站 · 正文只读' : '正文 · ' + statusText : navItem === 'assets' ? '素材库 · 本机存储' : navItem === 'review' ? 'AI 审核 · 上传需确认' : activeTab === 'canvas' ? '知识画布 · 整理项目来源与关系；布局独立保存' : activeTab === 'mindmap' ? '实体导图 · 知识对象关系投影' : activeTab === 'graph' ? '知识图谱 · 项目实体与关系' : activeTab === 'timeline' ? '知识时间线 · 项目事件' : '未打开文档'}
        </VectorCopy>
        <VectorButton type="button" className="statusbar-state" aria-pressed={tabMovesFocus} title="Tab 键焦点模式（Ctrl+M）：开启后 Tab 只移动焦点" onClick={toggleTabFocus}>{tabMovesFocus ? 'Tab · 焦点模式' : 'Tab · 编辑'}</VectorButton>
        <TaskStatus store={store} importer={() => importRef.current?.open()} exporter={() => exportRef.current?.open()}/>
        <PowerMonitor />
        <DraftRecoveryControl store={store} />

        {working && <VectorCopy as="span">任务进行中…</VectorCopy>}
      </footer>
      {settingsOpen && <SettingsDialog close={() => setSettingsOpen(false)} preference={themePreference} setPreference={setThemePreference}/>}
      {connectionsOpen && connections && <ConnectionsPanel connections={connections} projectId={projectId} close={() => setConnectionsOpen(false)} />}
      {confirmDelete && (
        <ConfirmDelete
          title={confirmDelete.title}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const target = confirmDelete;
            setConfirmDelete(null);
            void store.getState().setDeleted(true, target);
          }}
        />
      )}
      {backupOpen && backups && <BackupPanel store={store} service={backups} onClose={() => setBackupOpen(false)} />}
    </VectorCopy></EditorCommandRegistry.Provider>
  );
}
