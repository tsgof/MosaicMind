import { VectorField } from '../ui/VectorField';
import { VectorToggle } from '../ui/VectorToggle';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { WorkspaceStore } from '../state/workspace';
import type { NoteSummary } from '../domain/notes';
import type { NoteCursor } from '../domain/organization';
import type { Project } from '../domain/core';
import { displayTitle } from '../domain/notes';
import { WorkspaceDialog } from './WorkspaceDialog';

export function DocumentPicker({
  store,
  projects,
  close,
  imported,
  opened,
}: {
  store: WorkspaceStore;
  projects: Project[];
  close(): void;
  imported(): void;
  opened(): void;
}) {
  const scope = useStore(store, (s) => s.projectId);
  const [query, setQuery] = useState(''),
    [all, setAll] = useState(false);
  const [rows, setRows] = useState<NoteSummary[]>([]),
    [cursor, setCursor] = useState<NoteCursor | null>(null);
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(''),
    [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const load = async (more: boolean, request: number) => {
    setLoading(true);
    setError('');
    try {
      const page = await store
        .getState()
        .listDocuments(
          { query, view: 'notes', ...(!all && scope !== undefined ? { projectId: scope } : {}) },
          more ? cursor : null,
        );
      if (request === generation.current) {
        setRows((prior) =>
          more ? [...prior, ...page.items.filter((item) => !prior.some((row) => row.id === item.id))] : page.items,
        );
        setCursor(page.nextCursor);
      }
    } catch {
      if (request === generation.current) setError('读取文档失败，请重试。当前编辑保持打开。');
    } finally {
      if (request === generation.current) setLoading(false);
    }
  };
  useEffect(() => {
    const request = ++generation.current;
    setRows([]);
    setCursor(null);
    const timer = setTimeout(() => void load(false, request), 150);
    return () => {
      clearTimeout(timer);
      if (generation.current === request) generation.current = request + 1;
    };
    // Query requests own their page and generation; a late response cannot replace newer results.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, all, scope, attempt]);
  const open = async (note: NoteSummary) => {
    if (loading) return;
    setLoading(true);
    setError('');
    await store.getState().openNote(note.id);
    if (store.getState().active?.id !== note.id) {
      setError(store.getState().error ?? '当前草稿未能保存，原文档保持打开。');
      setLoading(false);
      return;
    }
    if ((note.projectId ?? null) !== scope) await store.getState().setProjectId(note.projectId ?? null);
    opened();
    close();
  };
  return (
    <WorkspaceDialog
      title="打开工作区文档"
      description="选择已存在的工作区文档。切换前会保护当前草稿；不会复制文档。"
      close={close}
    >
      <VectorCopy as="label">
        搜索文档
        <VectorField
          aria-label="选择器搜索文档"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="标题或已保存正文…"
        />
      </VectorCopy>
      <VectorCopy as="label" className="inline-label">
        <VectorToggle type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
        搜索全部项目（打开后切换项目范围）
      </VectorCopy>
      <VectorCopy as="div" className="picker-results" aria-busy={loading}>
        {rows.map((note) => (
          <VectorButton type="button" disabled={loading} key={note.id} onClick={() => void open(note)}>
            <strong>{displayTitle(note.title)}</strong>
            <small>
              {note.format === 'markdown' ? 'Markdown' : note.format === 'tiptap' ? '旧富文本' : '未知格式'} ·{' '}
              {projects.find((p) => p.id === note.projectId)?.name ?? '未归属内容'} /{' '}
              {note.folderId
                ? '文件夹 ' +
                  (note.folderName ??
                    store.getState().folders.find((f) => f.id === note.folderId)?.name ??
                    note.folderId.slice(0, 8))
                : '未分类'}
            </small>
            <small>修改于 {new Date(note.updatedAt).toLocaleString('zh-CN')}</small>
          </VectorButton>
        ))}
      </VectorCopy>
      {loading && (
        <VectorCopy as="p" role="status">
          正在读取…
        </VectorCopy>
      )}
      {!loading && !error && !rows.length && (
        <VectorCopy as="p" role="status">
          {query ? '没有符合条件的文档。' : '此范围暂无文档。'}
        </VectorCopy>
      )}
      {error && (
        <VectorCopy as="p" role="alert">
          {error}
          <VectorButton type="button" onClick={() => setAttempt((value) => value + 1)}>
            重试读取
          </VectorButton>
        </VectorCopy>
      )}
      {cursor && (
        <VectorButton type="button" disabled={loading} onClick={() => void load(true, generation.current)}>
          加载更多文档
        </VectorButton>
      )}
      <div className="dialog-actions">
        <VectorButton type="button" onClick={close}>
          取消
        </VectorButton>
        <VectorButton
          type="button"
          onClick={() => {
            close();
            imported();
          }}
        >
          从磁盘导入…
        </VectorButton>
      </div>
    </WorkspaceDialog>
  );
}
