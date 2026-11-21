import { VectorCopy } from './ui/VectorCopy';
import { VectorDialog } from './ui/VectorDialog';
import { VectorButton } from './ui/VectorButton';
import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import type { WorkspaceStore } from './state/workspace';
import { keepDialogFocus } from './lifecycle/dialogFocus';

export function DocumentResourceControl({ store }: { store: WorkspaceStore }) {
  const tasks = store.getState().resourceTasks;
  const phase = useStore(tasks, (s) => s.phase);
  const visible = useStore(tasks, (s) => s.visible);
  const editable = useStore(
    store,
    (s) =>
      !s.closing && !s.busy && s.view !== 'trash' && !s.active?.deletedAt && s.draft?.content.format === 'markdown',
  );
  return (
    <>
      <VectorButton
        className="icon-button resource-control"
        type="button"
        title="插入当前文档资源（图片或附件）"
        aria-label={phase === 'idle' ? '插入当前文档资源' : '查看资源任务'}
        disabled={phase === 'idle' && !editable}
        onClick={() => {
          if (phase === 'idle') void tasks.getState().choose();
          else tasks.getState().show();
        }}
      >
        附件{phase === 'running' ? '…' : phase === 'idle' ? '＋' : '·'}
      </VectorButton>
      {visible && phase !== 'idle' && <DocumentResourceDialog store={store} />}
    </>
  );
}
function DocumentResourceDialog({ store }: { store: WorkspaceStore }) {
  const tasks = store.getState().resourceTasks;
  const state = useStore(tasks);
  const closing = useStore(store, (s) => s.closing);
  const bodyStatus = useStore(store, (s) => s.saveStatus);
  const currentId = useStore(store, (s) => s.active?.id);
  const dialog = useRef<HTMLDialogElement>(null);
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
  const label = state.imageAction === 'crop' ? '裁剪当前图片' : state.imageAction ? '替换当前图片引用' : '插入文档图片与附件';
  const running = state.phase === 'running' || state.phase === 'selecting';
  const processed = state.items.filter((item) =>
    ['就绪', '已插入草稿', '失败', '未确认', '已取消'].includes(item.status),
  ).length;
  return (
    <VectorDialog
      ref={dialog}
      className="dialog markdown-import-dialog resource-dialog"
      aria-label={label}
      onKeyDown={keepDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        state.hide();
      }}
    >
      <VectorCopy as="h2">{label}</VectorCopy>
      <VectorCopy as="p">固定目标：{state.target?.title || '未命名笔记'}。资源写入受管副本，原文件只读。</VectorCopy>
      {state.imageAction ? (
        <VectorCopy as="p" className="import-policy">
          {state.imageAction === 'crop' ? '将裁剪为新的 PNG。' : '仅准备一张 PNG/JPEG。'}
          确认替换只改变选中的这一处引用，保留替代文本、标题、宽度和对齐；不会覆盖原图。
        </VectorCopy>
      ) : (
        <>
          <VectorCopy as="p" className="import-policy">
            PNG/JPEG 最长边 8192、最多 1600 万像素；附件支持 UTF-8 txt/md/csv/json、PDF、ZIP/docx/xlsx/pptx。单项 8
            MiB，每批 16 项 / 32 MiB。SVG、HTML、可执行内容拒绝；不下载远程或相邻资源。
          </VectorCopy>
          <VectorCopy as="p" className="import-policy">
            准备后请明确插入到目标文档的<strong>当前光标处</strong>
            （保留所选正文）。可先返回编辑调整光标，资源完成不会自动插入。就绪仅表示文件和关联已核实，正文仍需保存；撤销后资源仍保留。
          </VectorCopy>
        </>
      )}
      <VectorCopy as="p" role="status" aria-live="polite">
        {running ? '正在处理' : state.phase === 'ready' ? '等待确认，尚未写入' : '逐项结果'} · 已处理 {processed} /{' '}
        {state.items.length}
        {state.cancelRequested ? ' · 已请求停止后续项，等待在途结果' : ''}
      </VectorCopy>
      {state.error && (
        <VectorCopy as="p" role="alert">
          {state.error}
        </VectorCopy>
      )}
      {state.target?.noteId !== currentId && (
        <VectorCopy as="p" role="status">
          {state.imageAction ? '已切换文档，本次引用不能再替换。' : '已切换文档。资源保留在固定目标；打开目标后才能确认插入。'}
        </VectorCopy>
      )}
      <ol className="markdown-import-results" aria-label="逐项资源结果">
        {state.items.map((item) => (
          <VectorCopy as="li" key={item.id} data-resource-status={item.status}>
            <VectorCopy as="strong">{item.name}</VectorCopy>
            <VectorCopy as="span">{item.status}</VectorCopy>
            <VectorCopy as="small">资源 ID：{item.id}</VectorCopy>
            {item.status === '准备中' && (
              <VectorCopy as="small">
                读取 / 存储 / 解码中{item.bytes > 0 ? ` · 已写 ${item.bytes} 字节 / ${item.size}` : ''}
              </VectorCopy>
            )}
            {item.problem && (
              <VectorCopy as="p" role="alert">
                {item.stage}：{item.problem}
              </VectorCopy>
            )}
          </VectorCopy>
        ))}
      </ol>
      <VectorCopy as="p" className="import-policy">
        当前正文：
        {bodyStatus === 'saved'
          ? '已保存'
          : bodyStatus === 'saving'
            ? '保存中'
            : bodyStatus === 'error'
              ? '保存失败或冲突，请在编辑区重试 / 处理'
              : '未保存'}
        。正文保存沿用原请求与修订保护。
      </VectorCopy>
      <VectorCopy as="div" className="dialog-actions">
        <VectorButton type="button" onClick={state.hide}>
          返回编辑{running ? '（后台继续）' : ''}
        </VectorButton>
        {running ? (
          <VectorButton type="button" disabled={state.cancelRequested} onClick={state.cancel}>
            停止后续资源
          </VectorButton>
        ) : (
          <>
            <VectorButton
              type="button"
              disabled={closing || state.items.some((item) => item.status === '未确认')}
              onClick={() => void state.dismiss()}
            >
              {state.phase === 'ready' ? '取消本批' : '关闭资源结果'}
            </VectorButton>
            {state.items.some((item) => !['就绪', '已插入草稿'].includes(item.status)) && (
              <VectorButton type="button" disabled={closing} onClick={() => void state.run()}>
                {state.phase === 'ready' ? '确认准备资源' : '重试失败 / 核实未确认资源'}
              </VectorButton>
            )}
            {(!state.imageAction || !state.cancelRequested) && state.items.some((item) => item.status === '就绪') && (
              <VectorButton
                className="primary-button"
                type="button"
                disabled={closing || state.target?.noteId !== currentId}
                onClick={state.insert}
              >
                {state.imageAction ? '确认替换此处引用' : '插入就绪项到当前光标'}
              </VectorButton>
            )}
          </>
        )}
      </VectorCopy>
    </VectorDialog>
  );
}
