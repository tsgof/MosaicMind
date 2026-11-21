import { useMemo, useState } from 'react';
import { VectorDocument } from './ui/VectorDocument';
import type { HistoryDetail } from './domain/noteHistory';
import { sourceDifference, sourceNotation, type ComparisonSnapshot } from './services/noteHistory';
import { compareHistoryLines, type HistoryDiffRow, type HistoryLineComparison } from './services/noteHistoryLines';
import './styles/history-line-diff.css';

const fallbackReason = {
  size: '原文长度超限', lines: '行数超限', edits: '变更量或计算时间超限', rows: '显示行数超限',
} satisfies Record<Extract<HistoryLineComparison, { kind: 'fallback' }>['reason'], string>;

export function SourceDiff({ detail, comparison }: { detail: HistoryDetail; comparison: ComparisonSnapshot }) {
  const left = detail.content, right = comparison.draft.content;
  const before = left?.format === 'markdown' ? left.source : null;
  const after = right.format === 'markdown' ? right.source : null;
  const lines = useMemo(() => before === null || after === null ? null : compareHistoryLines(before, after), [before, after]);
  if (!lines || left?.format !== 'markdown' || right.format !== 'markdown')
    return <p>跨格式、旧 TipTap 或损坏记录不做 Markdown 差异；可在源码页核对原始 JSON，不静默转换。</p>;
  return (
    <div aria-label="精确源码差异">
      <p>方向：选定历史 → {comparison.label}。</p>
      <p>
        标题：{sourceNotation(detail.title)} → {sourceNotation(comparison.draft.title)}<br />
        格式：{JSON.stringify(left.textFormat)} → {JSON.stringify(right.textFormat)}
      </p>
      {lines.kind === 'equal' ? <p>正文源码完全相同（格式和标题另行比较）。</p> : lines.kind === 'fallback' ? <>
        <p role="status">{fallbackReason[lines.reason]}，已切换为连续精确差异。</p>
        <ExactSourceDiff before={left.source} after={right.source} />
      </> : <>
        <section className="history-line-diff" aria-label="逐行差异">
          <div className="history-line-diff-summary" role="status">
            <span className="sr-only">新增 {lines.added} 行，删除 {lines.removed} 行</span>
            <span className="history-line-diff-add" aria-hidden="true">+{lines.added}</span>
            <span className="history-line-diff-remove" aria-hidden="true">−{lines.removed}</span>
          </div>
          <VectorDocument as="div" className="history-line-diff-body" role="region" aria-label="差异行" tabIndex={0}>
            {lines.rows.map((row, index) => <DiffRow key={index} row={row} />)}
          </VectorDocument>
        </section>
        <ExactDisclosure before={left.source} after={right.source} />
      </>}
    </div>
  );
}

function DiffRow({ row }: { row: HistoryDiffRow }) {
  if (row.kind === 'omitted') return <div className="history-line-diff-omitted">… 省略 {row.count} 行未改内容</div>;
  const changed = row.kind !== 'equal';
  const ending = row.raw.endsWith('\r\n') ? 'CRLF' : row.raw.endsWith('\n') ? 'LF' : row.raw.endsWith('\r') ? 'CR' : '';
  const text = row.raw.slice(0, row.raw.length - (ending === 'CRLF' ? 2 : ending ? 1 : 0));
  const sign = row.kind === 'add' ? '+ ' : row.kind === 'remove' ? '− ' : '  ';
  return (
    <div className={`history-line-diff-row history-line-diff-${row.kind}`} data-history-line={row.kind}>
      {changed && <span className="sr-only">{row.kind === 'add' ? '新增：' : '删除：'}</span>}
      <span aria-hidden="true">{sign}</span>{text}
      {changed && ending !== 'LF' && <span className="history-line-diff-ending">{ending || '无末尾换行'}</span>}
    </div>
  );
}

function ExactDisclosure({ before, after }: { before: string; after: string }) {
  const [open, setOpen] = useState(false);
  return <details className="history-exact-disclosure" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>核对精确字符差异</summary>
    {open && <ExactSourceDiff before={before} after={after} />}
  </details>;
}

function ExactSourceDiff({ before, after }: { before: string; after: string }) {
  const diff = useMemo(() => sourceDifference(before, after), [before, after]);
  return <>
    <p>按共同首尾定位连续变化。UTF-16 偏移；\r\n、\n、空格和 \uFEFF 可逐字核对。</p>
    <p>历史 [{diff.start},{diff.endA}) 删除：</p>
    <VectorDocument tabIndex={0}>{sourceNotation(diff.removed)}</VectorDocument>
    <p>比较对象 [{diff.start},{diff.endB}) 新增：</p>
    <VectorDocument tabIndex={0}>{sourceNotation(diff.added)}</VectorDocument>
  </>;
}
