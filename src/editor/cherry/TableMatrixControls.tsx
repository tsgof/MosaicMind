import { useState } from 'react';
import { planMatrixChart } from '../../application/markdownMatrixChart';
import type { SourcePatch } from '../../application/markdownPatch';
import { matrixChartLabels, type MatrixChartKind } from '../../domain/markdownMatrixChart';
import { VectorButton } from '../../ui/VectorButton';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorSelect } from '../../ui/VectorSelect';
import { MarkdownMatrixChart } from '../MarkdownMatrixChart';
import type { MarkdownTable } from '../markdownTables';

export function TableMatrixControls({ kind, source, version, table, disabled, apply }: {
  kind: MatrixChartKind; source: string; version: number; table: MarkdownTable; disabled: boolean; apply(patch: SourcePatch): boolean;
}) {
  const max = kind === 'radar' ? 8 : 12;
  const headers = (table.rows[0] ?? []).slice(0, 32);
  const label = matrixChartLabels[kind];
  const [category, setCategory] = useState(0);
  const [columns, setColumns] = useState(() => headers.slice(1, max + 1).map((_, i) => i + 1));
  const [review, setReview] = useState<{ plan: ReturnType<typeof planMatrixChart>; source: string; version: number }>();
  const [error, setError] = useState('');
  const ready = review?.source === source && review.version === version ? review.plan : undefined;
  const reset = () => { setReview(undefined); setError(''); };
  const colLabel = (name: string, i: number) => `第 ${i + 1} 列 · ${name.slice(0, 32) || '无表头'}`;
  return <>
    <p className="table-editor-hint">{label}随源表更新。{kind === 'radar' ? '选择 3–8 个非负数值列。' : '选择 1–12 个数值列。'}</p>
    <VectorCopy as="label">{kind === 'radar' ? '对象列' : '行名列'} <VectorSelect value={category} disabled={disabled} onChange={event => {
      const next = Number(event.currentTarget.value); setCategory(next); setColumns(columns.filter(i => i !== next)); reset();
    }}>{headers.map((name, i) => <option key={i} value={i}>{colLabel(name, i)}</option>)}</VectorSelect></VectorCopy>
    <fieldset className="table-matrix-fields" disabled={disabled}><legend>数值列</legend>
      <div className="table-matrix-columns">{headers.map((name, i) => i !== category && <label key={i}>
        <input type="checkbox" checked={columns.includes(i)} disabled={!columns.includes(i) && columns.length >= max} onChange={event => {
          setColumns((event.currentTarget.checked ? [...columns, i] : columns.filter(col => col !== i)).sort((a, b) => a - b)); reset();
        }} /> {colLabel(name, i)}
      </label>)}</div>
    </fieldset>
    <div className="table-editor-footer">
      <VectorButton type="button" disabled={disabled} onClick={() => {
        reset();
        try {
          const plan = planMatrixChart({ source, tableFrom: table.from, kind, mapping: { version: 1,
            category: headers[category] ?? '', dimensions: columns.map(i => headers[i] ?? '') } });
          setReview({ plan, source, version });
        } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
      }}>预览图表</VectorButton>
      <VectorButton type="button" disabled={disabled || !ready} onClick={() => {
        if (ready && !apply(ready.patch)) setError('未应用：请核对活动正文后重试。');
      }}>插入联动{label}</VectorButton>
    </div>
    {error && <p role="alert">{error}</p>}
    {ready && <MarkdownMatrixChart data={ready.data} />}
  </>;
}
