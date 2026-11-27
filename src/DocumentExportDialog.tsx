import { VectorSelect } from './ui/VectorSelect';
import { VectorCopy } from './ui/VectorCopy';
import { VectorDialog } from './ui/VectorDialog';
import { VectorButton } from './ui/VectorButton';
import { useEffect, useRef, useImperativeHandle, useState, type Ref } from 'react';
import { useStore } from 'zustand';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { WorkspaceStore } from './state/workspace';
import { exportSearchablePdf, type PdfSnapshot } from './services/searchableMarkdownPdf';
import { keepDialogFocus } from './lifecycle/dialogFocus';
import {
  convertMarkdownExport,
  markdownExportFormats,
  type MarkdownExportFormat,
} from './services/markdownFormatExport';

export function DocumentExportControl({
  store,
  controlRef,
  hidden = false,
}: {
  store: WorkspaceStore;
  controlRef?: Ref<{ open(): void }>;
  hidden?: boolean;
}) {
  const tasks = store.getState().documentExport;
  const visible = useStore(tasks, (s) => s.visible);
  const hasSnapshot = useStore(tasks, (s) => !!s.snapshot);
  const available = useStore(
    store,
    (s) => !s.closing && !s.busy && !!s.active && s.draft?.content.format === 'markdown',
  );
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false,
      stop: (() => void) | undefined;
    void listen<{ id: string; completed: number; total: number; stage: string }>('document-export-progress', (e) =>
      tasks.getState().progress(e.payload.id, e.payload.completed, e.payload.total, e.payload.stage),
    ).then((fn) => {
      if (disposed) fn();
      else stop = fn;
    });
    return () => {
      disposed = true;
      stop?.();
    };
  }, [tasks]);
  useImperativeHandle(controlRef, () => ({ open: () => tasks.getState().open() }));
  return (
    <>
      <VectorButton
        hidden={hidden}
        type="button"
        className="icon-button export-control"
        aria-label={hasSnapshot ? '查看导出任务' : '导出当前 Markdown'}
        title="导出 Markdown 或文档及资源"
        disabled={!available && !hasSnapshot}
        onClick={() => tasks.getState().open()}
      >
        导出
      </VectorButton>
      {visible && <DocumentExportDialog store={store} />}
    </>
  );
}
function DocumentExportDialog({ store }: { store: WorkspaceStore }) {
  const tasks = store.getState().documentExport,
    state = useStore(tasks);
  const closing = useStore(store, (s) => s.closing);
  const ref = useRef<HTMLDialogElement>(null);
  const [format, setFormat] = useState<MarkdownExportFormat>('html');
  const [keepTableLayout, setKeepTableLayout] = useState(false);
  const [formatBusy, setFormatBusy] = useState(false);
  const [formatStatus, setFormatStatus] = useState('');
  const [canCancelPdf, setCanCancelPdf] = useState(false);
  const [retryPdf, setRetryPdf] = useState<PdfSnapshot | null>(null);
  const conversion = useRef<AbortController | null>(null);
  useEffect(() => {
    const previous = document.activeElement,
      node = ref.current;
    node?.showModal();
    node?.querySelector<HTMLElement>('button')?.focus();
    return () => {
      if (node?.open) node.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  const outcome = {
    idle: '请选择导出模式',
    authorized: '目标已授权',
    preparing: '正在暂存和校验',
    ready: '暂存校验完成，等待发布确认',
    failed: '导出失败',
    publishing: '发布并核实结果',
    published: '已完整导出',
    partial: '已部分导出（经确认）',
    cancelled: '已取消，未发布输出',
    unknown: '结果未确认',
  }[state.phase];
  const exportConverted = async (retry?: PdfSnapshot) => {
    const current = store.getState(), { session, draft, active } = current;
    if (!isTauri() || current.closing || current.busy || conversion.current || !session || !active || session.noteId !== active.id ||
        draft?.content.format !== 'markdown' || session.composing || (retry && retry.noteId !== active.id)) return;
    const snapshot = retry ?? { id: crypto.randomUUID(), noteId: active.id, source: draft.content.source, title: draft.title, keepTableLayout };
    const controller = new AbortController();
    conversion.current = controller;
    const isPdf = format === 'pdf';
    setFormatBusy(true);
    setCanCancelPdf(isPdf);
    setRetryPdf(null);
    setFormatStatus(isPdf ? '正在准备固定草稿和已授权图片…' : '正在转换固定草稿…');
    let phase: 'converting' | 'staging' | 'publishing' = 'converting';
    try {
      if (new TextEncoder().encode(snapshot.source).length > 4_000_000) throw new Error('导出正文最多 4 MB。');
      const artifact = format === 'pdf'
        ? await exportSearchablePdf(snapshot, controller.signal, () => setFormatStatus('正在排版并生成可检索 PDF…'))
        : await convertMarkdownExport(snapshot.source, snapshot.title, format, snapshot.keepTableLayout, snapshot.noteId);
      const warning = 'omitted' in artifact && artifact.omitted ? `，${artifact.omitted} 个图片项保留为占位` : '';
      const data = artifact.data;
      if (!data.length || data.length > 64 * 1024 * 1024) throw new Error('转换结果超过 64 MiB 导出上限。');
      setCanCancelPdf(false);
      phase = 'staging';
      setFormatStatus(`请选择新文件位置${warning}…`);
      const selectedFile = await invoke<{ path: string } | null>('mindmap_stage_export', {
        id: snapshot.id,
        exchange: null,
        artifact: { format: artifact.format, data: Array.from(data) },
      });
      if (!selectedFile) {
        setFormatStatus('已取消，未导出文件。');
        if (isPdf) setRetryPdf(snapshot);
        return;
      }
      phase = 'publishing';
      setFormatStatus('正在发布并核实文件…');
      const result = await invoke<{ published: boolean; path: string; files: { sha256: string; size: number }[] }>(
        'mindmap_finish_export',
        { id: snapshot.id, publish: true },
      );
      if (!result.published || result.files.length !== 1 || result.files[0]!.size !== data.length)
        throw new Error('发布结果校验失败，请核对目标文件。');
      setFormatStatus(`已导出并校验${warning}：${result.path}`);
    } catch (error) {
      if (phase === 'publishing') {
        setFormatStatus('发布结果未确认，请检查所选目标文件，避免重复导出。');
      } else if (controller.signal.aborted) {
        setFormatStatus('已取消 PDF 生成，未发布文件。');
        setRetryPdf(snapshot);
      } else {
        setFormatStatus(typeof error === 'string' ? error : error instanceof Error ? error.message : '导出失败。');
        if (phase === 'converting' && isPdf) setRetryPdf(snapshot);
        if (phase === 'staging') {
          try {
            await invoke('mindmap_finish_export', { id: snapshot.id, publish: false });
          } catch {
            /* Preserve the original failure; native staging remains recoverable. */
          }
        }
      }
    } finally {
      conversion.current = null;
      setCanCancelPdf(false);
      setFormatBusy(false);
    }
  };
  return (
    <VectorDialog
      ref={ref}
      className="dialog markdown-import-dialog export-dialog"
      aria-label="导出 Markdown 文档"
      onKeyDown={keepDialogFocus}
      onCancel={(e) => {
        e.preventDefault();
        if (!conversion.current) state.hide();
      }}
    >
      <VectorCopy as="h2">导出 Markdown 文档</VectorCopy>
      <VectorCopy as="p">
        导出点击模式时的当前可见草稿快照。后续编辑、切换或重试不会改变它；不会触发正文保存。
      </VectorCopy>
      <VectorCopy as="p" className="import-policy">
        原始 Markdown 保留受管 URI；需要带走图片和附件时选择文档及资源。文档包为新目录，含 document.md、资源及
        issues.json。默认不覆盖。
      </VectorCopy>
      {state.snapshot && (
        <VectorCopy as="p" data-export-snapshot data-export-id={state.snapshot.id}>
          固定对象：{state.snapshot.title || '未命名笔记'} · 会话 v{state.snapshot.version} / 基线 r
          {state.snapshot.revision} · 捕获时{state.snapshot.status} ·{' '}
          {state.snapshot.mode === 'bundle' ? '携带已绑定资源' : '仅原始 Markdown'}
        </VectorCopy>
      )}
      <VectorCopy as="p" role="status" aria-live="polite" data-export-phase={state.phase} data-export-busy={state.busy}>
        {outcome ?? state.phase}{' '}
        {state.busy ? `· 已完成 ${state.completed}${state.total ? ` / ${state.total}` : ''} 项` : ''}
        {state.cancelRequested && state.busy ? ' · 正在停止后续工作并等待核实' : ''}
      </VectorCopy>
      {state.result && (
        <VectorCopy as="p">
          目标名称：{state.result.name} · 已校验 {state.result.files.length} 个文件。
          {state.result.issues.length > 0 ? '含未携带项，不能作为完整离线资源包。' : ''}
        </VectorCopy>
      )}
      {state.result?.location && (
        <VectorCopy as="p" className="import-policy" style={{ overflowWrap: 'anywhere' }}>
          目标位置：{state.result.location}
        </VectorCopy>
      )}
      {state.error && (
        <VectorCopy as="p" role="alert">
          {state.error}
        </VectorCopy>
      )}
      {!state.snapshot && (
        <div className="markdown-format-export">
          <VectorCopy as="p">
            PDF 保留可搜索、可选取的文字，并嵌入此笔记已授权的受管图片。远程图片、本地路径及无法读取的图片保留为占位。
            其他格式不会读取图片资源。需要完整留存时，请导出原始 Markdown 或文档及资源。
          </VectorCopy>
          <VectorCopy as="label" htmlFor="markdown-export-format">
            转换格式
          </VectorCopy>
          <VectorSelect
            id="markdown-export-format"
            value={format}
            disabled={formatBusy || closing}
            onChange={(event) => { setFormat(event.target.value as MarkdownExportFormat); setRetryPdf(null); }}
          >
            {markdownExportFormats.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </VectorSelect>
          {['docx', 'pdf', 'html', 'html-plain', 'epub', 'png'].includes(format) && <label>
            <input type="checkbox" checked={keepTableLayout} disabled={formatBusy || closing} onChange={event => {
              setKeepTableLayout(event.target.checked); setRetryPdf(null);
            }} />
            保留表格合并布局（被覆盖的值不会出现在版面；取消勾选可导出全部格值）
          </label>}
          <VectorButton
            type="button"
            disabled={formatBusy || closing || !isTauri()}
            onClick={() => void exportConverted()}
          >
            {formatBusy ? '正在导出…' : '转换并导出'}
          </VectorButton>
          {canCancelPdf && <VectorButton type="button" onClick={() => {
            setCanCancelPdf(false);
            conversion.current?.abort();
            setFormatStatus('正在取消 PDF 生成…');
          }}>取消 PDF 生成</VectorButton>}
          {retryPdf && <VectorButton type="button" disabled={closing || formatBusy} onClick={() => void exportConverted(retryPdf)}>
            重试固定 PDF 草稿
          </VectorButton>}
        </div>
      )}
      {formatStatus && (
        <VectorCopy as="p" role="status" aria-live="polite">
          {formatStatus}
        </VectorCopy>
      )}
      {state.result && state.result.issues.length > 0 && (
        <ol className="markdown-import-results" aria-label="导出问题清单">
          {state.result.issues.map((issue, i) => (
            <VectorCopy as="li" key={i}>
              引用 {issue.reference ?? '—'}：{issue.reason}
            </VectorCopy>
          ))}
        </ol>
      )}
      {(state.phase === 'published' || state.phase === 'partial') && (
        <VectorCopy as="p">导出结果已核实。正文保存状态请看编辑区；导出成功不代表正文已保存。</VectorCopy>
      )}
      <VectorCopy as="div" className="dialog-actions">
        <VectorButton type="button" disabled={formatBusy} onClick={state.hide}>
          返回编辑{state.busy ? '（后台继续）' : ''}
        </VectorButton>
        {!state.snapshot && (
          <>
            <VectorButton type="button" disabled={closing || state.busy || formatBusy} onClick={() => void state.start('markdown')}>
              导出 Markdown
            </VectorButton>
            <VectorButton type="button" disabled={closing || state.busy || formatBusy} onClick={() => void state.start('bundle')}>
              导出文档及资源
            </VectorButton>
          </>
        )}
        {state.snapshot && !['published', 'partial', 'cancelled'].includes(state.phase) && (
          <VectorButton type="button" disabled={state.cancelRequested || closing} onClick={() => void state.cancel()}>
            取消导出
          </VectorButton>
        )}
        {state.phase === 'ready' && (
          <VectorButton
            className="primary-button"
            type="button"
            disabled={state.busy || closing}
            onClick={() => void state.publish(!!state.result?.issues.length)}
          >
            {state.result?.issues.length ? '确认部分导出（附问题清单）' : '确认发布导出'}
          </VectorButton>
        )}
        {state.phase === 'ready' && !!state.result?.issues.length && (
          <VectorButton type="button" disabled={state.busy || closing} onClick={() => void state.retry()}>
            重新核实缺失资源（固定快照）
          </VectorButton>
        )}
        {state.error && (
          <VectorButton type="button" disabled={state.busy || closing} onClick={() => void state.retry()}>
            核实并重试原导出
          </VectorButton>
        )}
        {state.snapshot && !state.busy && !formatBusy && (
          <VectorButton type="button" disabled={state.phase === 'unknown'} onClick={() => void state.dismiss()}>
            关闭导出结果
          </VectorButton>
        )}
      </VectorCopy>
    </VectorDialog>
  );
}
