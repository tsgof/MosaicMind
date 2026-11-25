import { LocateFixed } from 'lucide-react';
import { displayTitle } from '../domain/notes';
import type { WorkspaceState, WorkspaceStore } from '../state/workspace';
import { VectorBox } from '../ui/VectorBox';
import { VectorButton } from '../ui/VectorButton';
import { VectorCopy } from '../ui/VectorCopy';
import { LibrarySearchDetails } from './LibrarySearchDetails';

type List = Pick<WorkspaceState, 'notes' | 'loading' | 'loadingMore' | 'nextCursor' | 'listError'>;

export function LibraryNoteList({ state, store, searching = false, hidden, onOpen, onRename, onLocate, locating, more }: {
  state: List;
  store: WorkspaceStore;
  searching?: boolean;
  hidden?: boolean;
  onOpen: (() => void) | undefined;
  onRename: (() => void) | undefined;
  onLocate?(id: string): void;
  locating?: boolean;
  more(retry: boolean): void;
}) {
  const { view, projectId, active, saveStatus, folders, rowErrors } = store.getState();
  return (
    <section className="note-list" aria-label="笔记列表" data-library-browse={!searching || undefined} hidden={hidden} aria-busy={state.loading || state.loadingMore}>
      <VectorCopy as="p" className="search-source">
        {view === 'trash' ? '回收站' : searching ? '项目文档搜索' : '笔记'} · 搜索已保存的标题与正文，忽略首尾空白；不含未保存草稿。
      </VectorCopy>
      {active &&
        (saveStatus !== 'saved' || !state.notes.some((note) => note.id === active?.id)) && (
          <VectorCopy as="p" className="current-note-notice">
            当前文档保持打开；
            {saveStatus !== 'saved' ? '草稿尚未全部保存，结果可能与编辑区不同。' : '可能不在本页或筛选中。'}
          </VectorCopy>
        )}
      {state.notes.map((note) => (
        <VectorCopy as="div" key={note.id} className="note-result">
          <VectorButton
            type="button"
            className={`note-list-item${active?.id === note.id ? ' selected' : ''}`}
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
                if (onRename) onRename();
                else onOpen?.();
              }
            }}
            aria-label={displayTitle(note.title)}
            aria-describedby={searching ? `library-hit-${note.id}` : undefined}
          >
            <strong>
              {note.favorite ? '★ ' : ''}
              {displayTitle(note.title)}
            </strong>
            {searching ? (
              <LibrarySearchDetails note={note} folders={folders} />
            ) : (
              <span>{note.issue ? '无法读取，请查看记录提示' : note.excerpt || '空白笔记'}</span>
            )}
            {!searching && (
              <>
                <small>
                  {note.format === 'markdown' ? 'Markdown' : note.format === 'tiptap' ? '富文本' : '未知格式'} ·
                  已保存 r{note.revision || '?'}
                  {active?.id === note.id && active.revision !== note.revision
                    ? ` · 编辑区基线 r${active.revision}`
                    : ''}
                  {active?.id === note.id && saveStatus !== 'saved' ? ' · 含未保存草稿' : ''}
                </small>
                <small>
                  {Number.isFinite(Date.parse(note.updatedAt))
                    ? new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(
                        new Date(note.updatedAt),
                      )
                    : '日期不可读'}
                </small>
              </>
            )}
          </VectorButton>
          {searching && view === 'notes' && projectId !== undefined && !note.issue && onLocate && (
            <VectorButton
              type="button"
              className="icon-button library-locate-button"
              title="定位到所在目录"
              aria-label={`定位 ${displayTitle(note.title)}`}
              aria-describedby={`library-hit-${note.id}`}
              disabled={locating}
              onClick={() => {
                if (projectId !== undefined)
                  onLocate(note.id);
              }}
            >
              <LocateFixed size={15} aria-hidden="true" />
            </VectorButton>
          )}
          {(note.issue || rowErrors[note.id]) && (
            <VectorBox copy as="div" className="note-record-error" role="status">
              {note.issue || rowErrors[note.id]}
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
            onClick={() => void more(true)}
          >
            重试列表
          </VectorButton>
        </VectorCopy>
      )}
      {!state.loading && !state.listError && !state.notes.length && (
        <VectorCopy as="p" className="list-empty" role="status">
          {searching && projectId === undefined ? '项目范围尚未就绪。' : '没有符合条件的笔记。'}
        </VectorCopy>
      )}
      {state.nextCursor && (
        <VectorButton
          className="load-more"
          type="button"
          disabled={state.loadingMore || state.loading}
          onClick={() => void more(false)}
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
  );
}
