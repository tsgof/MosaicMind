import { VectorCopy } from './ui/VectorCopy';
import { VectorDialog } from './ui/VectorDialog';
import { VectorButton } from './ui/VectorButton';
import { useEffect, useRef, useState, useImperativeHandle, type Ref } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { Project } from './domain/core';
import type { WorkspaceStore } from './state/workspace';
import { useExternalMarkdown } from './workbench/useExternalMarkdown';
import { externalFailure } from './workbench/externalMarkdownFailure';
import { MarkdownOpenNotice } from './workbench/MarkdownOpenNotice';
import { keepDialogFocus } from './lifecycle/dialogFocus';
import type { LibraryFileAction } from './services/libraryFolderHandoff';

export type MarkdownImportControlRef = { open(): void; openExternal(): void; openLibraryFile: LibraryFileAction };

export function MarkdownImportControl({
  store,
  projects,
  controlRef,
  hidden = false,
  onOpened,
}: {
  store: WorkspaceStore;
  projects: Project[];
  controlRef?: Ref<MarkdownImportControlRef>;
  hidden?: boolean;
  onOpened?(): void;
}) {
  const { importer, projectId, closing } = useStore(
    store,
    useShallow((s) => ({
      importer: s.markdownImport,
      projectId: s.projectId,
      closing: s.closing,
    })),
  );
  const phase = useStore(importer, (s) => s.phase);
  const associated = useStore(importer, s => s.target?.source === 'windows_open');
  const localTarget = useStore(importer, s => s.target?.libraryToken ? s.target : null);
  const wrongProject = !!localTarget && localTarget.projectId !== projectId;
  const [visible, setVisible] = useState(false);
  const target = () => {
    const current = store.getState();
    if (current.projectId === undefined || current.closing || current.busy || current.session?.composing) return null;
    const project = current.projectId ? (projects.find(p => p.id === current.projectId)?.name ?? '所选项目') : '未归属内容';
    const folder = current.folderId ? (current.folders.find(f => f.id === current.folderId)?.name ?? '所选文件夹') : '未分类';
    return { location: { projectId: current.projectId, folderId: current.folderId ?? null }, description: `${project} / ${folder}` };
  };
  const open = () => {
    const fixed = target();
    if (!fixed) return;
    setVisible(true);
    if (phase === 'idle') void importer.getState().choose(fixed.location, fixed.description);
  };
  const preflight = async (id: string) => {
    const fixed = target();
    if (!fixed || importer.getState().phase !== 'idle') throw new Error('请先结束输入或关闭已有的 Markdown 导入任务。');
    setVisible(true);
    await importer.getState().preflightOffer(id, fixed.location, fixed.description);
  };
  const external = useExternalMarkdown(projectId);
  const [externalError, setExternalError] = useState('');
  const pickExternal = () => {
    const current = store.getState();
    if (current.busy || current.closing || current.session?.composing || phase !== 'idle') return;
    setExternalError('');
    void external.open().catch(reason => setExternalError(externalFailure(reason)));
  };
  const openLibraryFile: LibraryFileAction = async (entry, kind, current) => {
    const fixed = target();
    if (!fixed || importer.getState().phase !== 'idle' || external.busy) throw new Error('请先关闭已有的 Markdown 文件任务。');
    if (kind === 'original') { await external.open(undefined, entry, current); return; }
    await importer.getState().preflightLibrary(entry, fixed.location, fixed.description, current);
    if (current()) setVisible(true);
    else await importer.getState().dismiss();
  };
  useEffect(() => {
    if (!wrongProject) return;
    setVisible(false);
    importer.getState().cancel();
    void importer.getState().dismiss();
  }, [importer, phase, wrongProject]);
  useImperativeHandle(controlRef, () => ({ open, openExternal: pickExternal, openLibraryFile }));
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
      <MarkdownOpenNotice disabled={closing || projectId === undefined || phase !== 'idle'} preflight={preflight} original={external.open} externalBusy={external.busy} />
      {externalError && <aside className="markdown-open-notice" role="alert">{externalError}</aside>}
      {external.panel}
      {visible && !wrongProject && phase !== 'idle' && (phase !== 'selecting' || associated) && (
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
  const preflighting = state.phase === 'selecting';
  const local = !!state.target?.libraryToken;
  const associated = state.target?.source === 'windows_open' || local;
  const running = state.phase === 'running' || preflighting;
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
        if (local && state.phase === 'ready') void state.dismiss().then(onHide);
        else onHide();
      }}
    >
      <VectorCopy as="h2" id="markdown-import-title">
        {local ? '导入为项目副本' : associated ? 'Windows Markdown 导入预检' : '导入 Markdown 文档'}
      </VectorCopy>
      <VectorCopy as="p">目标已固定：{state.targetDescription}。切换筛选不会改变此目标。</VectorCopy>
      {associated ? (
        <VectorCopy as="p" className="import-policy">
          仅预检当前 .md（严格 UTF-8、最大 1 MiB）。确认后保存为工作区副本，不会改写原文件或读取相邻资源。
        </VectorCopy>
      ) : (<>
        <VectorCopy as="p" className="import-policy">
          严格 UTF-8；保留 BOM、统一 LF/CRLF 及空白。混合换行、单独 CR 明确拒绝，需外部另存后重试。最多 32 个文件，单文件
          1 MiB，合计 8 MiB。
        </VectorCopy>
        <VectorCopy as="p" className="import-policy">
          磁盘原文件只读；导入后 SQLite
          文档为权威。图片、附件及相对链接保留原文，不读取相邻资源、不建立外部同步。文件名仅作初始标题；空名用“未命名
          Markdown”，控制字符移除，最长 200 字符；重名创建独立文档。
        </VectorCopy>
      </>)}
      <VectorCopy as="p" role="status" aria-live="polite">
        {preflighting ? '正在预检，尚未写入工作区' : running ? '正在导入' : state.phase === 'ready' ? '等待确认，尚未写入' : '本次结果'} · 已处理 {completed} /{' '}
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
            {associated && item.draft?.content.format === 'markdown' && (
              <details open={state.phase === 'ready'}>
                <VectorCopy as="summary">UTF-8{item.draft.content.textFormat.bom ? ' BOM' : ''} · {item.draft.content.textFormat.eol.toUpperCase()} · {item.size} 字节 · 正文纯文本预览（前 1,200 字符）</VectorCopy>
                <pre className="markdown-open-snippet">{Array.from(item.draft.content.source.slice(0, 2400)).slice(0, 1200).join('')}</pre>
              </details>
            )}
            {item.documentId && (
              <>
                <VectorCopy as="small">{associated ? '工作区副本 · ' : ''}文档 ID：{item.documentId}</VectorCopy>
                <VectorButton
                  type="button"
                  disabled={closing || opening}
                  aria-label={`${local ? '打开项目副本' : '打开导入文档'} ${item.label}`}
                  onClick={() => void open(item.documentId!)}
                >
                  {local ? '打开项目副本' : '打开文档'}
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
            {preflighting ? '取消预检' : '停止后续文件'}
          </VectorButton>
        ) : (
          <>
            <VectorButton type="button" disabled={closing || unknown} onClick={() => void state.dismiss().then(onHide)}>
              {state.phase === 'ready' ? '取消本批' : '关闭结果'}
            </VectorButton>
            {state.items.some((item) => item.status !== '成功' && (!associated || item.draft)) && (
              <VectorButton
                className="primary-button"
                type="button"
                disabled={closing || opening}
                onClick={() => void state.run()}
              >
                {state.phase === 'ready' ? local ? '确认导入为项目副本' : associated ? '确认导入为工作区副本' : '确认导入' : '重试失败 / 未确认项'}
              </VectorButton>
            )}
          </>
        )}
      </VectorCopy>
    </VectorDialog>
  );
}
