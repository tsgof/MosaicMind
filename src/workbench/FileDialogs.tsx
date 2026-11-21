import { VectorDocument } from '../ui/VectorDocument';
import { VectorField } from '../ui/VectorField';
import { VectorToggle } from '../ui/VectorToggle';
import { VectorSelect } from '../ui/VectorSelect';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import type { WorkspaceStore } from '../state/workspace';
import type { Project } from '../domain/core';
import type { DocumentCopy, DocumentOrigin } from '../domain/documentFiles';
import { displayTitle } from '../domain/notes';
import { DraftCharacterCount } from '../editor/NoteDetails';
import { WorkspaceDialog } from './WorkspaceDialog';

export function CopyDialog({
  store,
  request,
  projects,
  confirmed,
  confirm,
  close,
  opened,
}: {
  store: WorkspaceStore;
  request: DocumentCopy;
  projects: Project[];
  confirmed: boolean;
  confirm(value: boolean): void;
  close(): void;
  opened(): void;
}) {
  const [fixed, setFixed] = useState(request),
    [folders, setFolders] = useState(store.getState().projectId === request.projectId ? store.getState().folders : []);
  const [error, setError] = useState(''),
    [started, setStarted] = useState(store.getState().copyTask?.request.operationId === request.operationId);
  const task = useStore(store, (s) => (s.copyTask?.request.operationId === request.operationId ? s.copyTask : null));
  useEffect(() => {
    let alive = true;
    void store
      .getState()
      .documentFolders(request.projectId)
      .then(
        (value) => {
          if (alive) setFolders(value);
        },
        () => {
          if (alive) setError('目标文件夹读取失败，返回编辑后重试。');
        },
      );
    return () => {
      alive = false;
    };
  }, [store, request.projectId]);
  return (
    <WorkspaceDialog
      title={request.conversion ? '新建 Markdown 副本' : '创建工作区副本'}
      description="已捕获开始时的可见草稿，包含尚未保存的输入。后续输入不改变此任务，原文档继续保留。"
      close={close}
    >
      <VectorCopy as="p">
        目标项目：{projects.find((p) => p.id === fixed.projectId)?.name ?? '未归属内容'}。附件和受管资源授权随副本绑定。
      </VectorCopy>
      <VectorCopy as="label">
        副本名称
        <VectorField
          aria-label="副本名称"
          maxLength={200}
          disabled={started}
          value={fixed.draft.title}
          onChange={(e) => setFixed((value) => ({ ...value, draft: { ...value.draft, title: e.target.value } }))}
        />
      </VectorCopy>
      <VectorCopy as="label">
        目标文件夹
        <VectorSelect
          aria-label="副本目标文件夹"
          disabled={started}
          value={fixed.folderId ?? ''}
          onChange={(e) => setFixed((value) => ({ ...value, folderId: e.target.value || null }))}
        >
          <option value="">未分类</option>
          {folders.map((folder) => (
            <option value={folder.id} key={folder.id}>
              {folder.name}
            </option>
          ))}
        </VectorSelect>
      </VectorCopy>
      {request.conversion && (
        <>
          <VectorCopy as="p" className="conversion-warning">
            转换可能丢失下划线、精确段落间距、列表和代码属性及富文本样式；块结构、文字与支持的强调尽量保留。请检查新副本，原富文本仍可读写。
          </VectorCopy>
          <details>
            <VectorCopy as="summary">查看转换预览</VectorCopy>
            <VectorDocument>{fixed.draft.content.format === 'markdown' ? fixed.draft.content.source.slice(0, 6000) : ''}</VectorDocument>
          </details>
          <VectorCopy as="label" className="inline-label">
            <VectorToggle type="checkbox" checked={confirmed} onChange={(e) => confirm(e.target.checked)} />
            我已了解格式损失，确认创建新副本
          </VectorCopy>
        </>
      )}
      {(task?.error || error) && (
        <VectorCopy as="p" role="alert">
          {task?.error || error}
        </VectorCopy>
      )}
      {task?.detail && (
        <details>
          <VectorCopy as="summary">技术详情</VectorCopy>
          <VectorDocument>{task.detail}</VectorDocument>
        </details>
      )}
      {task?.busy && (
        <VectorCopy as="p" role="status">
          正在核实资源并提交固定快照…
        </VectorCopy>
      )}
      {task?.note && (
        <VectorCopy as="p" role="status">
          副本已保存在本机。原文档和草稿仍保持打开。
        </VectorCopy>
      )}
      <VectorCopy as="div" className="dialog-actions">
        <VectorButton type="button" onClick={close}>
          返回编辑
        </VectorButton>
        {!task?.note && (
          <VectorButton
            type="button"
            disabled={!confirmed || !!error || task?.busy}
            onClick={() => {
              setStarted(true);
              void store.getState().copyDocument(fixed);
            }}
          >
            {task?.error ? '核实并重试原副本' : '确认创建副本'}
          </VectorButton>
        )}
        {task?.note && (
          <VectorButton
            type="button"
            onClick={async () => {
              await store.getState().openNote(task.note!.id);
              if (store.getState().active?.id === task.note!.id) {
                opened();
                close();
              }
            }}
          >
            打开副本
          </VectorButton>
        )}
      </VectorCopy>
    </WorkspaceDialog>
  );
}

export function DocumentInformation({ store, projects }: { store: WorkspaceStore; projects: Project[] }) {
  const [origin, setOrigin] = useState<DocumentOrigin | null>(null),
    [originError, setOriginError] = useState('');
  const active = useStore(store, (s) => s.active),
    title = useStore(store, (s) => s.draft?.title),
    status = useStore(store, (s) => s.saveStatus),
    hold = useStore(store, (s) => s.recoveryHold);
  const id = active?.id;
  useEffect(() => {
    let alive = true;
    setOrigin(null);
    setOriginError('');
    if (id)
      void store
        .getState()
        .documentOrigin(id)
        .then(
          (value) => {
            if (alive) setOrigin(value);
          },
          () => {
            if (alive) setOriginError('来源记录读取失败，请重新打开此信息窗口。');
          },
        );
    return () => {
      alive = false;
    };
  }, [store, id]);
  if (!active) return null;
  const folder = store.getState().organizations[active.id]?.folderId;
  return (
    <dl className="document-information">
      <VectorCopy as="dt">名称</VectorCopy>
      <VectorCopy as="dd">{displayTitle(title ?? active.title)}</VectorCopy>
      <VectorCopy as="dt">格式</VectorCopy>
      <VectorCopy as="dd">{active.content.format === 'markdown' ? 'Markdown · UTF-8' : '旧富文本 · TipTap'}</VectorCopy>
      <VectorCopy as="dt">工作区位置</VectorCopy>
      <VectorCopy as="dd">
        {projects.find((p) => p.id === active.projectId)?.name ?? '未归属内容'} /{' '}
        {folder ? (store.getState().folders.find((f) => f.id === folder)?.name ?? '原项目文件夹') : '未分类'}
      </VectorCopy>
      <VectorCopy as="dt">创建时间</VectorCopy>
      <VectorCopy as="dd">{new Date(active.createdAt).toLocaleString('zh-CN')}</VectorCopy>
      <VectorCopy as="dt">修改时间</VectorCopy>
      <VectorCopy as="dd">{new Date(active.updatedAt).toLocaleString('zh-CN')}</VectorCopy>
      <VectorCopy as="dt">字符数</VectorCopy>
      <VectorCopy as="dd"><DraftCharacterCount store={store} /></VectorCopy>
      <VectorCopy as="dt">版本</VectorCopy>
      <VectorCopy as="dd">{active.revision}</VectorCopy>
      <VectorCopy as="dt">正文保存</VectorCopy>
      <VectorCopy as="dd" aria-live="polite">
        {active.deletedAt
          ? '回收站只读'
          : hold
            ? '恢复草稿待确认'
            : {
                saved: '已保存在本机',
                dirty: '等待自动保存',
                saving: '正在保存…',
                error: '保存失败或结果未确认，草稿仍保留',
              }[status]}
      </VectorCopy>
      <VectorCopy as="dt">工作区来源</VectorCopy>
      <VectorCopy as="dd">
        {originError ||
          (origin && 'kind' in origin
            ? '工作区副本 · 通过 Windows 打开 Markdown 后导入'
            : origin
            ? `${origin.conversion ? '旧富文本的 Markdown 副本' : '工作区副本'} · 来源文档：${displayTitle(origin.title)}`
            : '当前记录没有可用的副本来源记录。')}
        {origin && 'originId' in origin && (
          <details>
            <VectorCopy as="summary">来源标识</VectorCopy>
            {origin.originId}
          </details>
        )}
      </VectorCopy>
      <VectorCopy as="dt">磁盘来源</VectorCopy>
      <VectorCopy as="dd">没有外部文件绑定。编辑副本保存在本机，不会修改原文件；当前记录未存储原磁盘路径。</VectorCopy>
    </dl>
  );
}
