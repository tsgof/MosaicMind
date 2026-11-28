import { isTauri } from '@tauri-apps/api/core';
import { CommandPaletteControl } from './workbench/CommandPalette';
import type { createEditorCommandRegistry } from './workbench/editorCommandRegistry';
import { VectorBox } from './ui/VectorBox';
import { VectorSelect } from './ui/VectorSelect';
import { VectorCopy } from './ui/VectorCopy';
import { VectorSurface } from './ui/VectorSurface';
import { VectorButton } from './ui/VectorButton';
import { NoteKnowledgeDetails } from './editor/NoteDetails';
import { FileWorkbench } from './workbench/FileWorkbench';
import { Moon, Network, PanelLeft, PanelRightOpen, Search, Settings, Sparkles, Sun } from 'lucide-react';
import './styles.css';
import type { ViewKind } from './domain/explorer';
import { whiteboardFileCommands } from './whiteboard/commands';
import type { AppShellModel } from './AppShell';
import { DesktopWindowControls } from './workbench/DesktopWindowControls';

export function AppTopbar(model: AppShellModel & { focusSearch(): void; focusWriting: { active: boolean; toggle(): void }; editorCommands: ReturnType<typeof createEditorCommandRegistry> }) {
  const {
    mapVisible,
    collapsed,
    setCollapsed,
    store,
    projects,
    mindmaps,
    showMindmap,
    whiteboards,
    flushCanvasBeforeLeaving,
    setActiveTab,
    setNavItem,
    boardVisible,
    noteVisible,
    navItem,
    showDocument,
    importRef,
    exportRef,
    fileInputRef,
    setBackupOpen,
    historyRef,
    setConfirmDelete,
    filesRef,
    backups,
    library,
    busy,
    projectId,
    setProjectFormOpen,
    selectProject,
    core,
    tabs,
    activeTab,
    explorer,
    viewStore,
    setSelectedEntity,
    setSelectedRelation,
    setSelectedAsset,
    setSelectedEvent,
    ai,
    connections,
    setConnectionsOpen,
    setSettingsOpen,
    theme,
    toggleTheme,
    inspectorOpen,
    setInspectorOpen,
  } = model;
  return (
    <header className="topbar vector-panel">
      <VectorSurface edge="bottom" />
      <div className="global-leading">
        <CommandPaletteControl registry={model.editorCommands} store={store} showDocument={showDocument}
          prepareDocument={model.flushCanvasBeforeLeaving} openExport={() => exportRef.current?.open()}
          focusWriting={noteVisible && model.active ? {
            id: 'focus-writing',
            label: model.focusWriting.active ? '退出专注写作' : '专注写作',
            canExecute: () => store.getState().session?.composing ? '请先完成当前候选输入' : true,
            execute: model.focusWriting.toggle,
          } : undefined}
          visibleObject={noteVisible ? 'document' : mapVisible ? 'mindmap' : boardVisible ? 'whiteboard' : 'knowledge'} />
        <VectorButton
          type="button"
          className="icon-button"
          title={mapVisible ? '切换导图列表' : collapsed ? '显示导航' : '隐藏导航'}
          aria-label={mapVisible ? '切换导图导航' : collapsed ? '显示导航' : '隐藏导航'}
          disabled={model.focusWriting.active}
          aria-expanded={mapVisible ? undefined : !collapsed && !model.focusWriting.active}
          aria-controls={mapVisible ? undefined : 'workspace-navigation'}
          onClick={() =>
            mapVisible
              ? document.querySelector<HTMLButtonElement>('.map-toolbar > button:first-child')?.click()
              : setCollapsed((value) => !value)
          }
        >
          <PanelLeft size={18} />
        </VectorButton>
        <VectorBox as="span" className="toolbar-separator" />
        <FileWorkbench
          store={store}
          projects={projects}
          details={close => model.active && <NoteKnowledgeDetails key={model.active.id} noteId={model.active.id}
            projectId={model.active.projectId ?? null} explorer={explorer}
            selectEntity={entity => { close(); model.selectEntity(entity); }}
            selectRelation={relation => { close(); model.selectRelation(relation); }} />}
          mindmaps={mindmaps}
          showMindmap={showMindmap}
          registered={
            whiteboards
              ? whiteboardFileCommands(whiteboards, async () => {
                  if (!(await flushCanvasBeforeLeaving())) return false;
                  setActiveTab('whiteboard');
                  setNavItem('notes');
                  return true;
                })
              : undefined
          }
          visibleObject={
            boardVisible
              ? 'whiteboard'
              : mapVisible
                ? 'mindmap'
                : noteVisible
                  ? 'document'
                  : navItem === 'review'
                    ? 'review'
                    : navItem === 'assets'
                      ? 'assets'
                      : 'knowledge'
          }
          showDocument={showDocument}
          openImport={() => importRef.current?.open()}
          openExternal={isTauri() ? () => importRef.current?.openExternal() : undefined}
          openExport={(mode) => {
            exportRef.current?.open();
            void store.getState().documentExport.getState().start(mode);
          }}
          openFormatExport={() => exportRef.current?.open()}
          openAssets={() => fileInputRef.current?.click()}
          showAssets={library ? async () => {
            if (await flushCanvasBeforeLeaving()) setNavItem('assets');
          } : undefined}
          openBackup={() => setBackupOpen(true)}
          openHistory={() => historyRef.current?.open()}
          onDelete={setConfirmDelete}
          search={model.focusSearch}
          controlRef={filesRef}
          hasBackups={!!backups}
          hasHistory={!!library}
        />
        <div className="project-control">
          <VectorSelect
            disabled={busy}
            className="project-switch"
            aria-label="当前项目"
            value={projectId ?? '__unassigned'}
            onChange={(event) =>
              event.target.value === '__create' ? setProjectFormOpen(true) : void selectProject(event.target.value)
            }
          >
            <option value="__unassigned">未归属内容</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
            {core && <option value="__create">＋ 新建项目</option>}
          </VectorSelect>
        </div>
      </div>
      <nav className="global-views" role="tablist" aria-label="工作视图">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <VectorButton
              key={tab.id}
              type="button"
              role="tab"
              aria-label={tab.label}
              aria-selected={activeTab === tab.id && navItem === 'notes'}
              aria-current={activeTab === tab.id && navItem === 'notes' ? 'page' : undefined}
              disabled={
                tab.id !== 'notes' && tab.id !== 'standalone' && tab.id !== 'whiteboard' && !(explorer && viewStore)
              }
              title={tab.id === 'mindmap' ? '实体关系的树状投影' : tab.label}
              onClick={async () => {
                if (tab.id !== activeTab && !(await flushCanvasBeforeLeaving())) return;
                setNavItem('notes');
                setActiveTab(tab.id as typeof activeTab);
                if (tab.id !== 'standalone' && tab.id !== 'whiteboard')
                  viewStore?.getState().setView(tab.id as ViewKind);
                setSelectedEntity(null);
                setSelectedRelation(null);
                setSelectedAsset(null);
                setSelectedEvent(null);
              }}
            >
              <Icon size={16} />
              <span>{tab.label}</span>
            </VectorButton>
          );
        })}
      </nav>
      <VectorCopy as="div" className="top-actions">
        <VectorButton
          type="button"
          className="icon-button"
          title="搜索已保存笔记 Ctrl+K"
          aria-label="工作区搜索"
          data-project-library-search
          onClick={model.focusSearch}
        >
          <Search size={17} />
        </VectorButton>
        {ai && (
          <VectorButton
            type="button"
            className="icon-button"
            title="AI 审核"
            aria-label="AI 审核"
            onClick={async () => {
              if (await flushCanvasBeforeLeaving()) setNavItem('review');
            }}
          >
            <Sparkles size={17} />
          </VectorButton>
        )}
        {connections && (
          <VectorButton
            type="button"
            className="icon-button"
            title="AI 与外部连接"
            aria-label="AI 与外部连接"
            onClick={() => setConnectionsOpen(true)}
          >
            <Network size={17} />
          </VectorButton>
        )}
        <VectorButton
          type="button"
          className="icon-button"
          title="工作台设置"
          aria-label="设置"
          onClick={() => setSettingsOpen(true)}
        >
          <Settings size={17} />
        </VectorButton>
        <VectorButton
          type="button"
          className="icon-button"
          title={theme === 'dark' ? '切换浅色主题' : '切换深色主题'}
          aria-label={theme === 'dark' ? '切换浅色主题' : '切换深色主题'}
          onClick={toggleTheme}
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </VectorButton>
        {(mapVisible || (!noteVisible && !boardVisible)) && <VectorButton
          type="button"
          className="icon-button"
          title={mapVisible ? '切换导图属性栏' : inspectorOpen ? '隐藏检视器' : '显示检视器'}
          aria-label={mapVisible ? '切换导图检视器' : inspectorOpen ? '切换隐藏检视器' : '显示检视器'}
          aria-controls={mapVisible ? undefined : 'object-inspector'}
          disabled={model.focusWriting.active}
          aria-expanded={mapVisible ? undefined : inspectorOpen && !model.focusWriting.active}
          onClick={() =>
            mapVisible && mindmaps
              ? mindmaps.view({ inspector: !mindmaps.get()?.view.inspector })
              : setInspectorOpen((value) => !value)
          }
        >
          <PanelRightOpen size={17} />
        </VectorButton>}
      </VectorCopy>
      {isTauri() && /Windows/.test(navigator.userAgent) && <DesktopWindowControls />}
    </header>
  );
}
