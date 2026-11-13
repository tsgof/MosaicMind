import { VectorCopy } from './ui/VectorCopy';
import { VectorDialog } from './ui/VectorDialog';
import { VectorButton } from './ui/VectorButton';
import { useEffect, useRef, useState, useImperativeHandle, type Ref } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { Project } from './domain/core';
import type { WorkspaceStore } from './state/workspace';
import { keepDialogFocus } from './lifecycle/dialogFocus';

export function MarkdownImportControl({
  store,
  projects,
  controlRef,
  hidden = false,
  onOpened,
}: {
  store: WorkspaceStore;
  projects: Project[];
  controlRef?: Ref<{ open(): void }>;
  hidden?: boolean;
  onOpened?(): void;
}) {
  const { importer, projectId, folderId, closing } = useStore(
    store,
    useShallow((s) => ({
      importer: s.markdownImport,
      projectId: s.projectId,
      folderId: s.folderId,
      closing: s.closing,
    })),
  );
  const phase = useStore(importer, (s) => s.phase);
  const [visible, setVisible] = useState(false);
  const open = () => {
    setVisible(true);
    if (phase === 'idle') {
      const projectName = projectId ? (projects.find((p) => p.id === projectId)?.name ?? '所选项目') : '未归属内容';
      const folderName = folderId
        ? (store.getState().folders.find((f) => f.id === folderId)?.name ?? '所选文件夹')
        : '未分类';
      void importer
        .getState()
        .choose({ projectId: projectId!, folderId: folderId ?? null }, `${projectName} / ${folderName}`);
    }
  };
  useImperativeHandle(controlRef, () => ({ open }));
  return (
    <>
      <VectorButton
        hidden={hidden}
        type="button"
        className="icon-button markdown-import-entry"
        aria-label={phase === 'idle' ? '导入 Markdown 文档' : '查看 Markdown 导入'}
        title="导入 Markdown 文档（成为可编辑笔记）"
        disabled={closing || phase === 'selecting' || projectId === undefined}
        onClick={open}
      >
        {phase === 'idle' ? 'MD↓' : phase === 'selecting' ? '选择中…' : 'MD · 结果'}
      </VectorButton>
      {visible && !['idle', 'selecting'].includes(phase) && (
        <MarkdownImportDialog store={store} onHide={() => setVisible(false)} onOpened={onOpened} />
      )}
    </>
  );
}

function MarkdownImportDialog({
  store,
  onHide,
  onOpened,
}: {
  store: WorkspaceStore;
  onHide(): void;
  onOpened?: (() => void) | undefined;
}) {
  const importer = store.getState().markdownImport;
  const state = useStore(importer);
  const closing = useStore(store, (s) => s.closing);
  const dialog = useRef<HTMLDialogElement>(null);
  const [navigationError, setNavigationError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    const previous = document.activeElement;
    const node = dialog.current;
    node?.showModal();
    node?.querySelector<HTMLElement>('button')?.focus();
    return () => {
      if (node?.open) node.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  const running = state.phase === 'running';
  const unknown = state.items.some((item) => item.status === '未确认');
  const completed = state.items.filter((item) => ['成功', '失败', '未确认', '已取消'].includes(item.status)).length;
  const open = async (id: string) => {
    setOpening(true);
    setNavigationError(null);
    try {
      await store.getState().openNote(id); // existing draft flush, retry payload and conflict protection
      if (store.getState().active?.id === id) {
        onOpened?.();
        onHide();
      } else
        setNavigationError('打开结果失败：当前文档导航保存未完成或存在修订冲突。请先在编辑区处理保存，再打开此结果。');
    } finally {
      setOpening(false);
    }
  };
  return (
    <VectorDialog
      ref={dialog}
      className="dialog markdown-import-dialog"
      aria-labelledby="markdown-import-title"
      onKeyDown={keepDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        onHide();
      }}
    >
      <VectorCopy as="h2" id="markdown-import-title">
        导入 Markdown 文档
      </VectorCopy>
      <VectorCopy as="p">目标已固定：{state.targetDescription}。切换筛选不会改变此目标。</VectorCopy>
      <VectorCopy as="p" className="import-policy">
        严格 UTF-8；保留 BOM、统一 LF/CRLF 及空白。混合换行、单独 CR 明确拒绝，需外部另存后重试。最多 32 个文件，单文件
        1 MiB，合计 8 MiB。
      </VectorCopy>
      <VectorCopy as="p" className="import-policy">
        磁盘原文件只读；导入后 SQLite
        文档为权威。图片、附件及相对链接保留原文，不读取相邻资源、不建立外部同步。文件名仅作初始标题；空名用“未命名
        Markdown”，控制字符移除，最长 200 字符；重名创建独立文档。
      </VectorCopy>
      <VectorCopy as="p" role="status" aria-live="polite">
        {running ? '正在导入' : state.phase === 'ready' ? '等待确认，尚未写入' : '本次结果'} · 已处理 {completed} /{' '}
        {state.items.length} · 成功 {state.items.filter((item) => item.status === '成功').length}
        {state.cancelRequested ? ' · 已请求停止尚未提交项，正在核实在途结果' : ''}
      </VectorCopy>
      {state.error && (
        <VectorCopy as="p" role="alert">
          {state.error}
        </VectorCopy>
      )}
      <ol className="markdown-import-results" aria-label="逐文件导入结果">
        {state.items.map((item) => (
          <VectorCopy as="li" key={item.operationId} data-import-status={item.status}>
            <VectorCopy as="strong">{item.label}</VectorCopy>
            <VectorCopy as="span">{item.status}</VectorCopy>
            {item.directory && (
              <VectorCopy as="small" data-source-context>
                来源目录：{item.directory}
              </VectorCopy>
            )}
            {item.error && (
              <VectorCopy as="p" role="alert">
                {item.error}
              </VectorCopy>
            )}
            {item.documentId && (
              <>
                <VectorCopy as="small">文档 ID：{item.documentId}</VectorCopy>
                <VectorButton
                  type="button"
                  disabled={closing || opening}
                  aria-label={`打开导入文档 ${item.label}`}
                  onClick={() => void open(item.documentId!)}
                >
                  打开文档
                </VectorButton>
              </>
            )}
          </VectorCopy>
        ))}
      </ol>
      {navigationError && (
        <VectorCopy as="p" role="alert">
          {navigationError}
        </VectorCopy>
      )}
      <VectorCopy as="div" className="dialog-actions">
        <VectorButton type="button" onClick={onHide}>
          返回编辑{running ? '（后台继续）' : ''}
        </VectorButton>
        {running ? (
          <VectorButton type="button" disabled={state.cancelRequested} onClick={state.cancel}>
            停止后续文件
          </VectorButton>
        ) : (
          <>
            <VectorButton type="button" disabled={closing || unknown} onClick={() => void state.dismiss().then(onHide)}>
              {state.phase === 'ready' ? '取消本批' : '关闭结果'}
            </VectorButton>
            {state.items.some((item) => item.status !== '成功') && (
              <VectorButton
                className="primary-button"
                type="button"
                disabled={closing || opening}
                onClick={() => void state.run()}
              >
                {state.phase === 'ready' ? '确认导入' : '重试失败 / 未确认项'}
              </VectorButton>
            )}
          </>
        )}
      </VectorCopy>
    </VectorDialog>
  );
}
