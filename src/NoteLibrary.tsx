import { VectorBox } from './ui/VectorBox';
import { VectorToggle } from './ui/VectorToggle';
import { VectorSelect } from './ui/VectorSelect';
import { VectorCopy } from './ui/VectorCopy';
import { VectorButton } from './ui/VectorButton';
import { useState } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { WorkspaceStore } from './state/workspace';
import { LibraryNoteList } from './workbench/LibraryNoteList';
import { useLibrarySearchPage } from './workbench/useLibrarySearchPage';
import { LibraryLocationPanel } from './workbench/LibraryLocationPanel';
import { LibraryCreateAtLocation } from './workbench/LibraryCreateAtLocation';
import { useLibraryLocation } from './workbench/useLibraryLocation';
import { LibraryProjectTree } from './workbench/LibraryProjectTree';
import { useLibraryViewPreference } from './workbench/useLibraryViewPreference';
import { isTauri } from '@tauri-apps/api/core';
import { LibraryLocalFolders } from './workbench/LibraryLocalFolders';
import type { LibraryFileAction } from './services/libraryFolderHandoff';

import { FolderDialog } from './workbench/FolderDialog';
export { FolderDialog } from './workbench/FolderDialog';

export function NoteLibrary({
  store,
  projectName = '未归属内容',
  searchQuery,
  searchComposing,
  exitSearchForLocation,
  onOpen,
  onRename,
  onLocalFile,
}: {
  store: WorkspaceStore;
  projectName?: string;
  searchQuery: string;
  searchComposing: boolean;
  exitSearchForLocation(): void;
  onOpen?(): void;
  onRename?(): void;
  onLocalFile?: LibraryFileAction;
}) {
  const state = useStore(
    store,
    useShallow((s) => ({
      notes: s.notes,
      active: s.active,
      saveStatus: s.saveStatus,
      projectId: s.projectId,
      folderId: s.folderId,
      favoritesOnly: s.favoritesOnly,
      view: s.view,
      folders: s.folders,
      foldersLoading: s.foldersLoading,
      foldersError: s.foldersError,
      loading: s.loading,
      loadingMore: s.loadingMore,
      nextCursor: s.nextCursor,
      listError: s.listError,
      rowErrors: s.rowErrors,
      organizationBusy: s.organizationBusy,
      organizationError: s.organizationError,
      closing: s.closing,
    })),
  );
  const [dialog, setDialog] = useState<'create' | 'rename' | 'delete' | null>(null);
  const searching = !!searchQuery;
  const results = useLibrarySearchPage(store, {
    query: searchQuery, ...(state.projectId !== undefined ? { projectId: state.projectId } : {}),
    view: state.view, favoritesOnly: state.favoritesOnly,
  }, searchComposing || state.closing);
  const { treeMode, setTreeMode } = useLibraryViewPreference(state.projectId);
  const location = useLibraryLocation(store, treeMode, searchQuery, exitSearchForLocation);
  const showTree = treeMode && !searching && (!state.favoritesOnly || !!location.location) && state.view === 'notes';
  const openLocatedNote = async (id: string) => {
    await store.getState().openNote(id);
    if (!store.getState().session?.composing && store.getState().active?.id === id) onOpen?.();
  };
  const selected = state.folders.find((folder) => folder.id === state.folderId);
  const disabled = state.organizationBusy || state.closing;
  return (
    <VectorCopy as="div" className="note-library">
      <VectorBox as="section" className="organization-filters" aria-label="整理筛选">
        <VectorCopy as="label">
          文件夹
          <VectorSelect
            aria-label="文件夹筛选"
            value={state.folderId === undefined ? '__all' : (state.folderId ?? '__none')}
            onChange={(event) =>
              void store
                .getState()
                .setFolder(
                  event.target.value === '__all'
                    ? undefined
                    : event.target.value === '__none'
                      ? null
                      : event.target.value,
                )
            }
          >
            <option value="__all">全部文件夹</option>
            <option value="__none">未分类</option>
            {state.folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.parentId ? '子文件夹 · ' : ''}
                {folder.name}
              </option>
            ))}
          </VectorSelect>
        </VectorCopy>
        <VectorCopy as="label" className="favorite-filter">
          <VectorToggle
            type="checkbox"
            checked={state.favoritesOnly}
            onChange={(event) => void store.getState().setFavoritesOnly(event.target.checked)}
          />
          仅收藏
        </VectorCopy>
        <div className="folder-actions">
          {state.projectId !== undefined && state.view === 'notes' && (
            <VectorButton
              type="button"
              aria-pressed={treeMode}
              onClick={() => {
                const projectId = store.getState().projectId;
                if (projectId === undefined || projectId !== state.projectId || store.getState().session?.composing) return;
                location.clear();
                setTreeMode(projectId, !treeMode);
              }}
            >
              目录视图
            </VectorButton>
          )}
          <VectorButton
            type="button"
            disabled={disabled || state.projectId === undefined}
            onClick={() => setDialog('create')}
          >
            新建文件夹
          </VectorButton>
          <VectorButton type="button" disabled={disabled || !selected} onClick={() => setDialog('rename')}>
            重命名
          </VectorButton>
          <VectorButton type="button" disabled={disabled || !selected} onClick={() => setDialog('delete')}>
            删除文件夹
          </VectorButton>
        </div>
        <VectorCopy as="small">
          {state.foldersLoading
            ? '正在读取文件夹…'
            : state.projectId === undefined
              ? '选择项目后可整理文件夹'
              : !state.folders.length
                ? '暂无文件夹，可新建'
                : '文件夹属于当前项目范围'}
        </VectorCopy>
        {state.foldersError && (
          <VectorCopy as="div" role="alert">
            {state.foldersError}
            <VectorButton type="button" onClick={() => void store.getState().refreshFolders()}>
              重试文件夹列表
            </VectorButton>
          </VectorCopy>
        )}
        {state.organizationError && !dialog && (
          <VectorCopy as="div" role="alert">
            {state.organizationError}
            <VectorButton type="button" disabled={disabled} onClick={() => void store.getState().retryOrganization()}>
              重试整理
            </VectorButton>
            <VectorButton type="button" disabled={disabled} onClick={() => store.getState().dismissOrganizationError()}>
              放弃失败整理
            </VectorButton>
          </VectorCopy>
        )}
      </VectorBox>
      {(!treeMode || !location.location) && <LibraryLocationPanel model={location} hidden={searching} openNote={openLocatedNote} />}
      {treeMode && state.projectId !== undefined && (
        <LibraryProjectTree
          key={`project-tree:${JSON.stringify(state.projectId)}`}
          store={store}
          projectId={state.projectId}
          folders={state.folders}
          foldersLoading={state.foldersLoading}
          location={location.location}
          activeId={state.active?.id}
          hidden={!showTree}
          openNote={openLocatedNote}
        />
      )}
      <LibraryCreateAtLocation
        store={store}
        location={searching ? null : location.location}
        projectName={projectName}
        locateCreated={(projectId, noteId) => void location.locate({ projectId, noteId })}
      />
      <LibraryNoteList state={state} store={store} hidden={searching || showTree || (!!location.location && !treeMode)}
        onOpen={onOpen} onRename={onRename}
        more={retry => void (retry && !state.nextCursor ? store.getState().refresh() : store.getState().loadMore())} />
      {searching && <LibraryNoteList state={results} store={store} searching onOpen={onOpen} onRename={onRename}
        locating={location.loading} more={results.more}
        onLocate={noteId => { if (state.projectId !== undefined) void location.locate({ projectId: state.projectId, noteId }); }} />}
      {isTauri() && onLocalFile && state.projectId !== undefined && <LibraryLocalFolders key={`local-folders:${JSON.stringify(state.projectId)}`} store={store} projectId={state.projectId} onFile={onLocalFile}
        hidden={searching || state.view !== 'notes' || state.favoritesOnly} allowed={() => {
          const current = store.getState();
          return current.projectId === state.projectId && !current.closing && !current.session?.composing;
        }} />}
      {dialog && (
        <FolderDialog
          key={`${dialog}:${selected?.id ?? ''}`}
          mode={dialog}
          name={dialog === 'create' ? '' : (selected?.name ?? '')}
          store={store}
          onClose={() => setDialog(null)}
        />
      )}
    </VectorCopy>
  );
}

export function CurrentNoteOrganization({ store, targetId }: { store: WorkspaceStore; targetId?: string }) {
  const { active, organizations, folders, projectId, organizationBusy, organizationError, closing } = useStore(
    store,
    useShallow((s) => ({
      active: s.active,
      organizations: s.organizations,
      folders: s.folders,
      projectId: s.projectId,
      organizationBusy: s.organizationBusy,
      organizationError: s.organizationError,
      closing: s.closing,
    })),
  );
  if (!active) return null;
  if (targetId && active.id !== targetId)
    return (
      <VectorCopy as="p" role="alert">
        文档会话已变化，请关闭此窗口后重试。
      </VectorCopy>
    );
  const organization = organizations[active.id];
  const sameScope = projectId !== undefined && (active.projectId ?? null) === projectId;
  return (
    <VectorBox as="section" className="current-organization" aria-label="当前文档整理">
      <VectorButton
        type="button"
        disabled={organizationBusy || closing || !organization}
        aria-pressed={organization?.favorite ?? false}
        onClick={() => void store.getState().organizeNote(active.id, { favorite: !organization?.favorite })}
      >
        {organization?.favorite ? '取消收藏文档' : '收藏文档'}
      </VectorButton>
      <VectorCopy as="label">
        文档文件夹
        <VectorSelect
          aria-label="当前文档文件夹"
          disabled={organizationBusy || closing || !sameScope || !organization}
          value={organization?.folderId ?? '__none'}
          onChange={(event) =>
            void store
              .getState()
              .organizeNote(active.id, { folderId: event.target.value === '__none' ? null : event.target.value })
          }
        >
          <option value="__none">未分类</option>
          {folders.map((folder) => (
            <option key={folder.id} value={folder.id}>
              {folder.parentId ? '子文件夹 · ' : ''}
              {folder.name}
            </option>
          ))}
        </VectorSelect>
      </VectorCopy>
      {organizationBusy && (
        <VectorCopy as="small" role="status">
          正在保存整理信息…
        </VectorCopy>
      )}
      {!sameScope && <VectorCopy as="small">切回该文档所属项目可移动文件夹；当前正文保持打开。</VectorCopy>}
      {organizationError && (
        <VectorCopy as="span" role="alert">
          {organizationError}
          <VectorButton
            type="button"
            disabled={organizationBusy || closing}
            onClick={() => void store.getState().retryOrganization()}
          >
            重试当前整理
          </VectorButton>
          <VectorButton
            type="button"
            disabled={organizationBusy || closing}
            onClick={() => store.getState().dismissOrganizationError()}
          >
            放弃本次整理
          </VectorButton>
        </VectorCopy>
      )}
    </VectorBox>
  );
}
