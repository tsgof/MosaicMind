import { AssetTray,ConfirmDelete } from './AppDialogs';
import { AppInspector } from './AppInspector';
import { AppTopbar } from './AppTopbar';
import { EditorHost } from './editor/EditorHost';
import { SettingsDialog } from './workbench/SettingsDialog';
import { ConnectionsPanel } from './application/ConnectionsPanel';
import { TaskStatus } from './workbench/TaskStatus';
import { PowerMonitor } from './workbench/PowerMonitor';
import { DocumentContext } from './workbench/DocumentContext';
import { WorkspaceDialog } from './workbench/WorkspaceDialog';
import { FilePlus2,FolderOpen,MessageSquareWarning,Paperclip,Plus,Search,Trash2,X } from 'lucide-react';
import { NoteLibrary } from './NoteLibrary';
import { MarkdownImportControl } from './MarkdownImportDialog';
import { DocumentResourceControl } from './DocumentResourceDialog';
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
const { searchOpen, fileInputRef, importFiles, mapVisible, collapsed, store, projects, mindmaps, whiteboards, flushCanvasBeforeLeaving, setActiveTab, setNavItem, boardVisible, noteVisible, navItem, showDocument, importRef, exportRef, setBackupOpen, historyRef, setConfirmDelete, filesRef, backups, library, busy, projectId, setProjectFormOpen, core, activeTab, explorer, viewStore, ai, connections, setConnectionsOpen, setSettingsOpen, theme, toggleTheme, inspectorOpen, view, projectFormOpen, projectComposing, submitProject, projectName, setProjectName, projectDescription, setProjectDescription, projectError, setProjectError, projectCreating, searchRef, query, importing, assetTask, cancelAssetImport, assets, selectedAssets, setSelectedAssets, refreshAssets, active, error, editorInvalid, offline, selectEntity, selectRelation, openNoteFromView, selectAsset, selectEvent, statusText, tabMovesFocus, toggleTabFocus, working, settingsOpen, connectionsOpen, confirmDelete, backupOpen }=model;
return (
    <div className="app-shell" data-search-open={searchOpen}>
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
      <AppTopbar {...model}/>
      <MarkdownImportControl hidden controlRef={importRef} store={store} projects={projects} onOpened={showDocument}/>
      <DocumentExportControl hidden controlRef={exportRef} store={store}/>
      {library && <NoteHistoryControl hidden controlRef={historyRef} store={store} backend={library}/>}
      {projectFormOpen && <WorkspaceDialog title="新建项目" close={() => setProjectFormOpen(false)}>
        <form onCompositionStart={() => { projectComposing.current = true; }} onCompositionEnd={() => { projectComposing.current = false; }} onKeyDown={event => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229 || projectComposing.current)) event.preventDefault(); }} onSubmit={event => void submitProject(event)}>
          <label>项目名称<input autoFocus required maxLength={200} value={projectName} onChange={event => setProjectName(event.target.value)} /></label>
          <label>说明（可选）<textarea maxLength={2000} value={projectDescription} onChange={event => setProjectDescription(event.target.value)} /></label>
          {projectError && <p role="alert">{projectError}</p>}
          <div className="dialog-actions"><button type="button" onClick={() => { setProjectFormOpen(false); setProjectError(null); }}>取消</button><button className="primary-button" type="submit" disabled={projectCreating}>{projectCreating ? '正在创建…' : '创建项目'}</button></div>
        </form>
      </WorkspaceDialog>}
      <div className="workspace-grid" data-collapsed={collapsed} data-inspector={inspectorOpen} data-mindmap={mapVisible || boardVisible}>
        <aside id="workspace-navigation" className="sidebar" aria-label="主导航" hidden={collapsed || mapVisible || boardVisible}>
          <div className="sidebar-heading"><span>文档库</span><button type="button" className="icon-button" aria-label="新建笔记" title="新建文档 Ctrl+N" disabled={busy} onClick={() => void filesRef.current?.create()}><Plus size={18}/></button></div>
          <label className="search-field"><Search size={15}/><span className="sr-only">搜索笔记</span><input ref={searchRef} value={query} onChange={e => store.getState().setQuery(e.target.value)} placeholder="搜索已保存笔记…" aria-keyshortcuts="Control+K"/></label>
          <nav className="nav-list" aria-label="内容范围">
            <button type="button" className={navItem === 'notes' && view === 'notes' ? 'active' : ''} onClick={() => { void showDocument(); }}><FilePlus2 size={16}/><span>全部文档</span></button>
            {library && <button type="button" className={navItem === 'assets' ? 'active' : ''} onClick={async () => { if (await flushCanvasBeforeLeaving()) setNavItem('assets'); }}><Paperclip size={16}/><span>素材库</span></button>}
            {core && <button type="button" onClick={() => setProjectFormOpen(true)}><FolderOpen size={16}/><span>新建项目</span></button>}
            {ai && <button type="button" className={navItem === 'review' ? 'active' : ''} onClick={async () => { if (await flushCanvasBeforeLeaving()) setNavItem('review'); }}><MessageSquareWarning size={16}/><span>AI 审核</span></button>}
          </nav>
          <NoteLibrary store={store} onOpen={showDocument} onRename={() => filesRef.current?.rename()}/>
          <div className="sidebar-lower"><button className="trash-link" type="button" onClick={async () => { if (await flushCanvasBeforeLeaving()) { setActiveTab('notes'); setNavItem('notes'); void store.getState().setView('trash'); } }}><Trash2 size={15}/>回收站</button></div>
        </aside>
        <main className="main-panel">
          {whiteboards && <div className="map-host" hidden={!boardVisible}><WhiteboardWorkbench workspace={whiteboards} projectId={projectId ?? null} visible={boardVisible}/></div>}
          {mindmaps && <div className="map-host" hidden={!mapVisible}><MindmapWorkbench workspace={mindmaps} noteStore={store} projectId={projectId ?? null} projectName={projects.find(p => p.id === projectId)?.name ?? '未归属内容'} visible={mapVisible}/></div>}
          {navItem === 'assets' && <section className="asset-dropzone" aria-label="素材库" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); void importFiles(e.dataTransfer.files); }}><header><h2>素材库</h2><p>素材属于当前项目；导入素材不会自动插入后台文档。</p><button type="button" disabled={importing} onClick={() => fileInputRef.current?.click()}>导入素材…</button></header>{assetTask && <section className="asset-import-status" aria-label="素材导入任务"><p role="status">目标：{projects.find(p => p.id === assetTask.projectId)?.name ?? '未归属内容'} · 已处理 {assetTask.done} / {assetTask.total}{importing ? ` · ${assetTask.file}（${assetTask.bytes.toLocaleString()} / ${assetTask.size.toLocaleString()} 字节）` : assetTask.done < assetTask.total ? ' · 后续文件已取消' : ' · 处理完成'}</p>{importing && <button type="button" onClick={() => { cancelAssetImport.current = true; }}>完成当前文件后停止</button>}<details><summary>逐文件结果（失败项可重新选择重试）</summary><ul>{assetTask.results.map((item, i) => <li key={i}>{item.name}：{item.result}</li>)}</ul></details></section>}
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
          {!assets.length && <p className="muted-copy">暂无素材，可从文件菜单导入，或拖放文件到此处。</p>}</section>}
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              {!editorInvalid && (
                <button type="button" onClick={() => void store.getState().retry()}>
                  重试
                </button>
              )}
              <button type="button" aria-label="关闭错误提示" onClick={() => store.setState({ error: null })}>
                <X size={16} />
              </button>
            </div>
          )}
          {active && <div className="editor-host-frame" hidden={!noteVisible}><EditorHost key={active.id} store={store} disabled={busy || !!active.deletedAt} context={<DocumentContext store={store} menu={anchor => filesRef.current?.menu(anchor)} rename={() => filesRef.current?.rename()}/>} /><div className="document-attachments"><DocumentResourceControl store={store}/></div></div>}
          {navItem === 'review' && ai ? (
            <AnalysisReviewPanel repository={ai} assets={assets} mode="review" query={query} offline={offline} />
          ) : navItem === 'assets' || mapVisible || boardVisible ? null : activeTab !== 'notes' && activeTab !== 'standalone' && activeTab !== 'whiteboard' && explorer && viewStore ? (
            <KnowledgeViews view={activeTab} projectId={projectId} repository={explorer} store={viewStore} onEntitySelect={selectEntity} onRelationSelect={selectRelation} onOpenNote={openNoteFromView} onSelectAsset={selectAsset} onEventSelect={selectEvent} onCreateNote={async () => { const id = await filesRef.current?.create(); return id ? { id } : null; }} />
          ) : activeTab === 'graph' && ai ? (
            <AnalysisReviewPanel repository={ai} assets={assets} mode="graph" query={query} offline={offline} />
          ) : activeTab === 'notes' && active ? (
            null
          ) : activeTab === 'notes' && !active ? (
            <div className="view-empty"><div className="empty-icon"><Plus size={20}/></div><h2>从一则笔记开始</h2><p>{projectId === undefined ? '先选择项目或未归属范围，再创建笔记。' : '把想法写下来，内容会自动保存在本机。'}</p><button className="primary-button" type="button" disabled={busy} onClick={() => void filesRef.current?.create()}><Plus size={16}/>新建笔记</button></div>
          ) : (
            <div className="view-empty"><h2>当前视图不可用</h2><p>请返回文档或选择已连接的知识视图。</p></div>
          )}
        </main>
        {inspectorOpen && !mapVisible && !boardVisible && (
          <AppInspector {...model}/>
        )}

      </div>
      <footer className="statusbar">
        <span aria-live="polite">
          {boardVisible ? '图示白板 · 保存与恢复状态见白板底栏' : mapVisible ? '独立思维导图 · 保存与布局状态见导图底栏' : noteVisible && active ? active.deletedAt ? '回收站 · 正文只读' : '正文 · ' + statusText : navItem === 'assets' ? '素材库 · 本机存储' : navItem === 'review' ? 'AI 审核 · 上传需确认' : activeTab === 'canvas' ? '知识画布 · 整理项目来源与关系；布局独立保存' : activeTab === 'mindmap' ? '实体导图 · 知识对象关系投影' : activeTab === 'graph' ? '知识图谱 · 项目实体与关系' : activeTab === 'timeline' ? '知识时间线 · 项目事件' : '未打开文档'}
        </span>
        <button type="button" className="statusbar-state" aria-pressed={tabMovesFocus} title="Tab 键焦点模式（Ctrl+M）：开启后 Tab 只移动焦点" onClick={toggleTabFocus}>{tabMovesFocus ? 'Tab · 焦点模式' : 'Tab · 编辑'}</button>
        <TaskStatus store={store} importer={() => importRef.current?.open()} exporter={() => exportRef.current?.open()}/>
        <PowerMonitor />
        <DraftRecoveryControl store={store} />

        <span className="workspace-status-hint">{working ? '任务进行中…' : 'AI：手动触发'}</span>
        <span className="workspace-status-hint">本地优先 · 隐私保护</span>
      </footer>
      {settingsOpen && <SettingsDialog close={() => setSettingsOpen(false)} theme={theme} toggleTheme={toggleTheme}/>}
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
    </div>
  );
}
