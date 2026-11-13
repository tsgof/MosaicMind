import { VectorPaintInput } from '../ui/VectorPaintInput';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { WorkspaceDialog } from '../workbench/WorkspaceDialog';
import { generateExport } from './export';
import { defaultExportOptions } from './exportPlan';
import { browserStyleEnvironment } from './styles';
import type { MindmapDocument } from './domain';
import type { MindmapWorkspace } from './workspace';

function HistoryImage({ document: snapshot }: { document: MindmapDocument }) {
  const [url, setUrl] = useState(''),
    [error, setError] = useState(''),
    [theme, setTheme] = useState(0),
    [zoom, setZoom] = useState(100);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme((n) => n + 1));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let owned = '';
    setUrl('');
    setError('');
    void generateExport(
      snapshot,
      'svg',
      browserStyleEnvironment(),
      { ...defaultExportOptions(), scope: 'current' },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        owned = URL.createObjectURL(new Blob([new Uint8Array(result.artifact.data)], { type: 'image/svg+xml' }));
        setUrl(owned);
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(String(e));
      });
    return () => {
      controller.abort();
      if (owned) URL.revokeObjectURL(owned);
    };
  }, [snapshot, theme]);
  return (
    <>
      <VectorCopy as="p" role="status">
        {error || (url ? '只读图形预览已生成，保持历史折叠；完整文字和备注见下方。' : '正在生成只读图形预览…')}
      </VectorCopy>
      {error && <VectorButton onClick={() => setTheme((n) => n + 1)}>重试图形预览</VectorButton>}
      {url && (
        <>
          <VectorCopy as="label">
            预览缩放{' '}
            <VectorPaintInput
              aria-label="历史预览缩放"
              type="range"
              min="25"
              max="300"
              step="25"
              value={zoom}
              onChange={(e) => setZoom(+e.target.value)}
            />{' '}
            {zoom}%
          </VectorCopy>
          <div className="map-history-image" tabIndex={0} aria-label="可滚动的只读历史导图">
            <img
              src={url}
              alt={`${snapshot.title} 的历史导图，含背景、样式与关系`}
              style={{ width: `${zoom}%`, maxWidth: 'none' }}
            />
          </div>
        </>
      )}
    </>
  );
}
export function VersionHistoryPanel({ workspace }: { workspace: MindmapWorkspace }) {
  const history = workspace.versions,
    h = useStore(history.store);
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [h.preview?.token]);
  useStore(workspace.store);
  if (!h.open) return null;
  const p = h.preview,
    block = history.restoreBlock();
  const names = new Map(p?.document.topics.map((t) => [t.id, t.text]));
  return (
    <WorkspaceDialog
      title="导图版本历史"
      close={() => history.close()}
      description="浏览已提交的完整版本。普通保存仅保留最近 20 版，已淘汰版本无法读取。预览不修改当前草稿、选区或撤销历史。"
    >
      <VectorCopy as="div" className="map-version-history">
        <VectorCopy as="div" className="dialog-actions">
          <VectorButton onClick={() => history.close()}>关闭版本历史</VectorButton>
          <VectorButton disabled={h.phase === 'restoring'} onClick={() => void history.open()}>
            刷新版本列表
          </VectorButton>
          {h.phase === 'loading' && <VectorButton onClick={() => history.cancel()}>取消读取</VectorButton>}
        </VectorCopy>
        <VectorCopy as="p" role="status" aria-live="polite">
          {h.phase === 'loading'
            ? '正在读取历史版本…'
            : h.phase === 'restoring'
              ? '正在提交恢复；可关闭浏览，原保存任务仍会继续。'
              : h.notice || `当前数据库版本 r${h.list?.currentRevision ?? '—'}`}
        </VectorCopy>
        {h.error && (
          <VectorCopy as="p" role="alert">
            {h.error} <VectorButton onClick={() => void history.open()}>重试读取</VectorButton>
          </VectorCopy>
        )}
        <ol aria-label="已保存版本">
          {h.list?.items.map((v) => (
            <li key={v.revision}>
              <VectorButton
                aria-pressed={p?.revision === v.revision}
                disabled={h.phase === 'restoring'}
                onClick={() => void history.preview(v.revision)}
              >
                预览 r{v.revision} · {v.title} · {v.createdAt}
              </VectorButton>
            </li>
          ))}
        </ol>
        {h.list && !h.list.items.length && <VectorCopy as="p">尚无保留版本。</VectorCopy>}
        {p && (
          <section aria-label={`历史版本 r${p.revision} 只读预览`}>
            <VectorCopy as="h3">
              {p.document.title} · r{p.revision}
            </VectorCopy>
            <HistoryImage key={p.token} document={p.document} />
            <details>
              <VectorCopy as="summary">完整主题、备注与关系（只读）</VectorCopy>
              <ul>
                {p.document.topics.slice(page * 50, page * 50 + 50).map((t) => (
                  <VectorCopy as="li" key={t.id}>
                    <VectorCopy as="strong">{t.text || '空主题'}</VectorCopy>
                    <VectorCopy as="p" className="map-history-note">
                      {t.note}
                    </VectorCopy>
                    {t.collapsed && <VectorCopy as="span">已折叠</VectorCopy>}
                  </VectorCopy>
                ))}
              </ul>
              <ul>
                {p.document.relationships.slice(page * 50, page * 50 + 50).map((r) => (
                  <VectorCopy as="li" key={r.id}>
                    {names.get(r.sourceId)} → {names.get(r.targetId)}：{r.label}
                  </VectorCopy>
                ))}
              </ul>
              <VectorCopy as="p">
                第 {page + 1} 页 · {p.document.topics.length} 个主题 / {p.document.relationships.length} 条关系，每页各
                50 条
              </VectorCopy>
              <VectorButton disabled={page === 0} onClick={() => setPage((n) => n - 1)}>
                上一页历史内容
              </VectorButton>
              <VectorButton
                disabled={(page + 1) * 50 >= Math.max(p.document.topics.length, p.document.relationships.length)}
                onClick={() => setPage((n) => n + 1)}
              >
                下一页历史内容
              </VectorButton>
            </details>
            <VectorCopy as="p" role="status">
              {block ?? '恢复会将本版本完整内容提交为新 revision，可通过撤销恢复前内容。'}
            </VectorCopy>
            <VectorButton disabled={!!block} onClick={() => history.requestRestore(p.token)}>
              恢复此版本…
            </VectorButton>
            {h.confirmation && (
              <section role="group" aria-label="确认恢复历史版本">
                <VectorCopy as="p">
                  确认将「{p.document.title}」r{p.revision} 恢复到当前导图？将基于 r{p.currentRevision}{' '}
                  生成新版本，恢复主题、背景、关系和样式，不回滚 revision，不清空原历史。
                </VectorCopy>
                <VectorButton onClick={() => void history.confirm(h.confirmation!)}>确认恢复为新版本</VectorButton>
                <VectorButton onClick={() => history.dismissConfirmation()}>取消恢复</VectorButton>
              </section>
            )}
          </section>
        )}
      </VectorCopy>
    </WorkspaceDialog>
  );
}
