import { useState } from 'react';
import { VectorButton } from '../../ui/VectorButton';
import { VectorSelect } from '../../ui/VectorSelect';
import { VectorCopy } from '../../ui/VectorCopy';
import { MarkdownScatter } from '../MarkdownScatter';
import { planTableScatter } from '../../application/markdownTableScatter';
import type { MarkdownTable } from '../markdownTables';
import type { SourcePatch } from '../../application/markdownPatch';

export function TableScatterControls({ source, version, table, disabled, apply }: {
  source: string; version: number; table: MarkdownTable; disabled: boolean; apply(patch: SourcePatch): boolean;
}) {
  const [mapping, setMapping] = useState({ x: 0, y: 1, size: -1, group: -1 });
  const [review, setReview] = useState<{ plan: ReturnType<typeof planTableScatter>; source: string; version: number }>();
  const [error, setError] = useState('');
  const ready = review?.source === source && review.version === version ? review.plan : undefined;
  const headers = table.rows[0] ?? [];
  const head = (index: number) => headers[index] ?? '';
  return <>
    <p className="table-editor-hint">散点图随上方表格更新；横轴和纵轴使用数值列。</p>
    <div className="table-chart-options">
      {(['x', 'y', 'size', 'group'] as const).map(key => {
        const label = { x: '横轴列', y: '纵轴列', size: '点大小列', group: '分组列' }[key];
        return <VectorCopy as="label" key={key}>{label}<VectorSelect aria-label={label} value={mapping[key]} disabled={disabled} onChange={event => {
          setMapping({ ...mapping, [key]: Number(event.target.value) }); setReview(undefined); setError('');
        }}>
          {(key === 'size' || key === 'group') && <option value={-1}>不使用</option>}
          {headers.slice(0, 32).map((name, index) => <option key={index} value={index}>第 {index + 1} 列 · {name.slice(0, 32) || '无表头'}</option>)}
        </VectorSelect></VectorCopy>;
      })}
    </div>
    <div className="table-editor-footer">
      <VectorButton type="button" disabled={disabled} onClick={() => {
        setError(''); setReview(undefined);
        try {
          const plan = planTableScatter({ source, tableFrom: table.from, mapping: { version: 1, x: head(mapping.x), y: head(mapping.y),
            ...(mapping.size < 0 ? {} : { size: head(mapping.size) }), ...(mapping.group < 0 ? {} : { group: head(mapping.group) }) } });
          setReview({ plan, source, version });
        } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
      }}>预览图表</VectorButton>
      <VectorButton type="button" disabled={disabled || !ready} onClick={() => {
        if (ready && !apply(ready.patch)) setError('未应用：请核对活动正文后重试。');
      }}>插入联动散点图</VectorButton>
    </div>
    {error && <p role="alert">{error}</p>}
    {ready && <MarkdownScatter data={ready.data} />}
  </>;
}
