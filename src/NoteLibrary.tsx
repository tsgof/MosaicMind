import { VectorBox } from './ui/VectorBox';
import { VectorField } from './ui/VectorField';
import { VectorToggle } from './ui/VectorToggle';
import { VectorSelect } from './ui/VectorSelect';
import { VectorCopy } from './ui/VectorCopy';
import { VectorDialog } from './ui/VectorDialog';
import { VectorButton } from './ui/VectorButton';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { displayTitle } from './domain/notes';
import type { WorkspaceStore } from './state/workspace';
import { keepDialogFocus } from './lifecycle/dialogFocus';

export function FolderDialog({
  mode,
  name,
  onClose,
  store,
}: {
  mode: 'create' | 'rename' | 'delete';
  name: string;
  onClose(): void;
  store: WorkspaceStore;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(name);
  const targetFolder = useRef(store.getState().folderId);
  const composing = useRef(false);
  const { organizationBusy, organizationError } = useStore(
    store,
    useShallow((s) => ({ organizationBusy: s.organizationBusy, organizationError: s.organizationError })),
  );
  useEffect(() => {
    const previous = document.activeElement;
    const node = dialog.current;
    node?.showModal();
    node?.querySelector<HTMLElement>(mode === 'delete' ? 'button' : 'input,button')?.focus();
    return () => {
      if (node?.open) node.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [mode]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (composing.current) return;
    if (mode === 'create') await store.getState().createFolder(value);
    else if (targetFolder.current) {
      if (mode === 'rename') await store.getState().renameFolder(targetFolder.current, value);
      else await store.getState().deleteFolder(targetFolder.current);
    }
    if (!store.getState().organizationError) onClose();
  };
  const cancel = () => {
    if (!organizationBusy) {
      store.getState().dismissOrganizationError();
      onClose();
    }
  };
  return (
    <VectorDialog
      ref={dialog}
      className="dialog folder-dialog"
      aria-labelledby="folder-dialog-title"
      onKeyDown={keepDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      <form
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (composing.current || event.nativeEvent.isComposing || event.keyCode === 229))
            event.preventDefault();
        }}
        onSubmit={(event) => void submit(event)}
      >
        <VectorCopy as="h2" id="folder-dialog-title">
          {mode === 'create' ? '新建文件夹' : mode === 'rename' ? '重命名文件夹' : '删除文件夹？'}
        </VectorCopy>
        {mode === 'delete' ? (
          <VectorCopy as="p">
            删除“{name}
            ”后，其中的文档（含回收站）移回未分类，收藏保留。不会删除正文或历史。存在子文件夹或素材引用时拒绝删除。
          </VectorCopy>
        ) : (
          <VectorCopy as="label">
            文件夹名称
            <VectorField
              aria-label="文件夹名称"
              maxLength={200}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </VectorCopy>
        )}
        {organizationError && (
          <VectorCopy as="p" role="alert">
            {organizationError} 可再次提交重试。
          </VectorCopy>
        )}
        <div className="dialog-actions">
          <VectorButton type="button" disabled={organizationBusy} onClick={cancel}>
            取消
          </VectorButton>
          <VectorButton type="submit" disabled={organizationBusy}>
            {organizationBusy ? '正在整理…' : mode === 'delete' ? '确认删除文件夹' : '保存文件夹'}
          </VectorButton>
        </div>
      </form>
    </VectorDialog>
  );
}

export function NoteLibrary({
  store,
  onOpen,
  onRename,
}: {
  store: WorkspaceStore;
  onOpen?(): void;
  onRename?(): void;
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
      <section className="note-list" aria-label="笔记列表" aria-busy={state.loading || state.loadingMore}>
        <VectorCopy as="p" className="search-source">
          {state.view === 'trash' ? '回收站' : '笔记'} · 搜索已保存的标题与正文，忽略首尾空白；不含未保存草稿。
        </VectorCopy>
        {state.active &&
          (state.saveStatus !== 'saved' || !state.notes.some((note) => note.id === state.active?.id)) && (
            <VectorCopy as="p" className="current-note-notice">
              当前文档保持打开；
              {state.saveStatus !== 'saved' ? '草稿尚未全部保存，结果可能与编辑区不同。' : '可能不在本页或筛选中。'}
            </VectorCopy>
          )}
        {state.notes.map((note) => (
          <VectorCopy as="div" key={note.id} className="note-result">
            <VectorButton
              type="button"
              className={`note-list-item${state.active?.id === note.id ? ' selected' : ''}`}
              onClick={async () => {
                await store.getState().openNote(note.id);
                if (store.getState().active?.id === note.id) onOpen?.();
              }}
              onKeyDown={async (event) => {
                if (
                  event.key !== 'F2' ||
                  event.nativeEvent.isComposing ||
                  event.keyCode === 229 ||
                  store.getState().session?.composing
                )
                  return;
                event.preventDefault();
                await store.getState().openNote(note.id);
                if (store.getState().active?.id === note.id) {
                  onOpen?.();
                  onRename?.();
                }
              }}
              aria-label={displayTitle(note.title)}
            >
              <strong>
                {note.favorite ? '★ ' : ''}
                {displayTitle(note.title)}
              </strong>
              <span>{note.issue ? '无法读取，请查看记录提示' : note.excerpt || '空白笔记'}</span>
              <small>
                {note.format === 'markdown' ? 'Markdown' : note.format === 'tiptap' ? '富文本' : '未知格式'} · 已保存 r
                {note.revision || '?'}
                {state.active?.id === note.id && state.active.revision !== note.revision
                  ? ` · 编辑区基线 r${state.active.revision}`
                  : ''}
                {state.active?.id === note.id && state.saveStatus !== 'saved' ? ' · 含未保存草稿' : ''}
              </small>
              <small>
                {Number.isFinite(Date.parse(note.updatedAt))
                  ? new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(
                      new Date(note.updatedAt),
                    )
                  : '日期不可读'}
              </small>
            </VectorButton>
            {(note.issue || state.rowErrors[note.id]) && (
              <VectorBox copy as="div" className="note-record-error" role="status">
                {note.issue || state.rowErrors[note.id]}
                <VectorCopy as="small">记录 ID：{note.id}</VectorCopy>
                <VectorButton type="button" onClick={() => void store.getState().openNote(note.id)}>
                  重试打开记录
                </VectorButton>
              </VectorBox>
            )}
          </VectorCopy>
        ))}
        {state.loading && (
          <VectorCopy as="p" role="status">
            正在加载笔记…
          </VectorCopy>
        )}
        {state.listError && (
          <VectorCopy as="div" role="alert">
            {state.listError}
            <VectorButton
              type="button"
              onClick={() => void (state.nextCursor ? store.getState().loadMore() : store.getState().refresh())}
            >
              重试列表
            </VectorButton>
          </VectorCopy>
        )}
        {!state.loading && !state.listError && !state.notes.length && (
          <VectorCopy as="p" className="list-empty" role="status">
            没有符合条件的笔记。
          </VectorCopy>
        )}
        {state.nextCursor && (
          <VectorButton
            className="load-more"
            type="button"
            disabled={state.loadingMore || state.loading}
            onClick={() => void store.getState().loadMore()}
          >
            {state.loadingMore ? '正在加载更多…' : '加载更多笔记'}
          </VectorButton>
        )}
        {!state.loading && !state.listError && state.notes.length > 0 && !state.nextCursor && (
          <VectorCopy as="p" role="status" className="list-end">
            已到末页 · 本次已加载 {state.notes.length} 条
          </VectorCopy>
        )}
      </section>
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
