import { VectorDocument } from './ui/VectorDocument';
import { VectorButton } from './ui/VectorButton';
import { useEffect, useState } from 'react';
import type { HistoryDetail } from './domain/noteHistory';
import { sourceDifference, sourceNotation, type ComparisonSnapshot } from './services/noteHistory';
import { createMarkdownAnalyzer } from './services/markdownPreviewClient';
import type { MarkdownAnalysis } from './services/markdownPipeline';
import { MarkdownPreviewContent } from './editor/MarkdownPreview';

export function SourceDiff({ detail, comparison }: { detail: HistoryDetail; comparison: ComparisonSnapshot }) {
  const left = detail.content,
    right = comparison.draft.content;
  if (left?.format !== 'markdown' || right.format !== 'markdown')
    return <p>跨格式、旧 TipTap 或损坏记录不做 Markdown 差异；可在源码页核对原始 JSON，不静默转换。</p>;
  const diff = sourceDifference(left.source, right.source);
  return (
    <div aria-label="精确源码差异">
      <p>
        方向：选定历史 → {comparison.label}。按共同首尾定位中间变化，未作行重排。偏移为 UTF-16；\r\n、\n、空格和 \uFEFF
        可逐字核对。
      </p>
      <p>
        标题：{sourceNotation(detail.title)} → {sourceNotation(comparison.draft.title)}
        <br />
        格式：{JSON.stringify(left.textFormat)} → {JSON.stringify(right.textFormat)}
      </p>
      {diff.equal ? (
        <p>正文源码完全相同（格式和标题另行比较）。</p>
      ) : (
        <>
          <p>
            历史 [{diff.start},{diff.endA}) 删除：
          </p>
          <VectorDocument tabIndex={0}>{sourceNotation(diff.removed)}</VectorDocument>
          <p>
            比较对象 [{diff.start},{diff.endB}) 新增：
          </p>
          <VectorDocument tabIndex={0}>{sourceNotation(diff.added)}</VectorDocument>
        </>
      )}
    </div>
  );
}
export function HistoricalPreview({ detail }: { detail: HistoryDetail }) {
  const [analysis, setAnalysis] = useState<MarkdownAnalysis | null>(null),
    [error, setError] = useState<string | null>(null),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setAnalysis(null);
    setError(null);
    let worker: ReturnType<typeof createMarkdownAnalyzer>;
    try {
      worker = createMarkdownAnalyzer();
    } catch {
      setError('历史预览解析器不可用；原文保留，可重试。');
      return;
    }
    if (detail.content?.format === 'markdown')
      void worker
        .analyze({ noteId: detail.noteId, localVersion: detail.revision, source: detail.content.source })
        .then((r) => {
          if (!cancelled && r.noteId === detail.noteId && r.localVersion === detail.revision) setAnalysis(r.analysis);
        })
        .catch(() => {
          if (!cancelled) setError('选定历史预览失败；原文保留，可重试。');
        });
    return () => {
      cancelled = true;
      worker.dispose();
    };
  }, [detail, attempt]);
  return (
    <section className="history-preview" aria-label="历史安全预览">
      {error ? (
        <p role="alert">
          {error}
          <VectorButton type="button" onClick={() => setAttempt((n) => n + 1)}>
            重试历史预览
          </VectorButton>
        </p>
      ) : analysis ? (
        <MarkdownPreviewContent analysis={analysis} noteId={detail.noteId} />
      ) : (
        <p role="status">正在解析选定历史…</p>
      )}
    </section>
  );
}
