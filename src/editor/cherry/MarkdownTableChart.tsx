import { useRef, useState } from 'react';
import { VectorButton } from '../../ui/VectorButton';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorSelect } from '../../ui/VectorSelect';
import { chartKindSchema, planTableChart, type TableChartOptions } from '../../application/markdownTableChart';
import type { SourcePatch } from '../../application/markdownPatch';
import type { MarkdownTable } from '../markdownTables';
import { renderMermaidDataUrl } from '../../services/mermaidRender';
import './markdownTableChart.css';

export function MarkdownTableChart({ source, table, disabled, apply, initiallyOpen = false, writingPrototype = false }: {
  source: string; table: MarkdownTable; disabled: boolean; initiallyOpen?: boolean; writingPrototype?: boolean; apply(patch: SourcePatch): boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(initiallyOpen);
  const [options, setOptions] = useState<TableChartOptions>({ kind: 'bar', category: 0, value: 1 });
  const [rendered, setRendered] = useState<Awaited<ReturnType<typeof planTableChart>> & { url: string; source: string }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const update = (next: Partial<TableChartOptions>) => { setOptions({ ...options, ...next }); setRendered(undefined); setError(''); };
  const preview = async () => {
    setPending(true); setError(''); setRendered(undefined);
    try {
      const result = planTableChart({ source, tableFrom: table.from, options });
      const url = await renderMermaidDataUrl(result.preview.mermaid);
      setRendered({ ...result, url, source });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally { setPending(false); }
  };
  const ready = rendered?.source === source ? rendered : undefined;
  const columns = table.rows[0]?.map((name, index) => <option key={index} value={index}>第 {index + 1} 列 · {name.slice(0, 32) || '无表头'}</option>);
  return <div className="table-chart-workflow">
    <VectorButton type="button" ref={trigger} aria-expanded={open} disabled={pending || table.align.length < 2 || !open && disabled} onClick={() => {
      setOpen(!open);
      if (open) { setError(''); setRendered(undefined); }
    }}>{writingPrototype ? '由此表制图' : '从表格生成图表'}</VectorButton>
    {open && <section aria-label="表格图表">
      <VectorCopy as="p" className="table-editor-hint">预览已应用的表格数据。图表插在表格下方，是独立快照，不随表格更新。</VectorCopy>
      <div className="table-chart-options">
        <VectorCopy as="label">图表类型 <VectorSelect aria-label="图表类型" value={options.kind} disabled={disabled || pending} onChange={e => update({ kind: chartKindSchema.parse(e.target.value) })}><option value="bar">柱图</option><option value="line">折线图</option><option value="pie">饼图</option></VectorSelect></VectorCopy>
        <VectorCopy as="label">类别列 <VectorSelect aria-label="类别列" value={options.category} disabled={disabled || pending} onChange={e => update({ category: Number(e.target.value) })}>{columns}</VectorSelect></VectorCopy>
        <VectorCopy as="label">数值列 <VectorSelect aria-label="数值列" value={options.value} disabled={disabled || pending} onChange={e => update({ value: Number(e.target.value) })}>{columns}</VectorSelect></VectorCopy>
      </div>
      <div className="table-editor-footer">
        <VectorButton type="button" disabled={disabled || pending} onClick={() => void preview()}>{error ? '重新预览图表' : '预览图表'}</VectorButton>
        <VectorButton type="button" disabled={disabled || pending || !ready} onClick={() => {
          if (!ready || !apply(ready.patch)) setError('未插入：请核对活动正文并结束输入或弹窗后重试。');
          else { setOpen(false); setRendered(undefined); setError(''); trigger.current?.focus({ preventScroll: true }); }
        }}>{writingPrototype ? '插入独立图表' : '在表格下方插入图表'}</VectorButton>
      </div>
      {pending && <VectorCopy as="p" role="status">正在渲染预览…</VectorCopy>}
      {error && <VectorCopy as="p" role="alert">{error}</VectorCopy>}
      {ready && <figure>
        <img src={ready.url} alt="表格数据图表预览，原始数据见下方明细" />
        <details><summary>查看数据明细</summary><ul>{ready.preview.points.map(point => <li key={point.label}>{point.label}：{point.value}</li>)}</ul></details>
      </figure>}
    </section>}
  </div>;
}
