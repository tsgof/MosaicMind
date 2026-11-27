import { TableMapControls } from './TableMapControls';
import type { WorkspaceStore } from '../../state/workspace';
import { TableMatrixControls } from './TableMatrixControls';
import { matrixChartKinds, matrixChartLabels, type MatrixChartKind } from '../../domain/markdownMatrixChart';
import { TableScatterControls } from './TableScatterControls';
import { useMemo, useRef, useState } from 'react';
import { VectorButton } from '../../ui/VectorButton';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorSelect } from '../../ui/VectorSelect';
import { chartKindSchema, planTableChart, type TableChartOptions } from '../../application/markdownTableChart';
import { planTableChartRefresh, tableChartSnapshots } from '../../application/markdownTableChartRefresh';
import type { SourcePatch } from '../../application/markdownPatch';
import type { MarkdownTable } from '../markdownTables';
import { renderMermaidDataUrl } from '../../services/mermaidRender';
import './markdownTableChart.css';

export function MarkdownTableChart({ source, version, table, disabled, apply, store, close, initiallyOpen = false, writingPrototype = false }: {
  source: string; version: number; table: MarkdownTable; disabled: boolean; initiallyOpen?: boolean; writingPrototype?: boolean;
  apply(patch: SourcePatch, replacing: boolean): boolean; store: WorkspaceStore; close(): void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [advanced, setAdvanced] = useState<'scatter' | 'map' | MatrixChartKind>();
  const [open, setOpen] = useState(initiallyOpen);
  const [options, setOptions] = useState<TableChartOptions>({ kind: 'bar', category: 0, value: 1 });
  const [mode, setMode] = useState<'snapshot' | 'linked'>('snapshot');
  const [destination, setDestination] = useState('insert');
  const [rendered, setRendered] = useState<{
    patch: SourcePatch; points: ReturnType<typeof planTableChart>['preview']['points'];
    url: string; beforeUrl?: string; source: string; version: number;
  }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const candidates = useMemo(() => open && !disabled ? tableChartSnapshots(source, table.from) : [], [open, disabled, source, table.from]);
  const target = candidates.find(chart => String(chart.from) === destination);
  const replacing = destination !== 'insert';
  const update = (next: Partial<TableChartOptions>) => { setOptions({ ...options, ...next }); setRendered(undefined); setError(''); };
  const preview = async () => {
    setPending(true); setError(''); setRendered(undefined);
    try {
      const input = { source, tableFrom: table.from, options };
      if (replacing && !target) throw new Error('替换目标已失效，请重新选择。');
      const result = target ? planTableChartRefresh({ ...input, chartFrom: target.from }) : planTableChart(input, mode);
      const url = await renderMermaidDataUrl(result.preview.mermaid);
      const beforeUrl = target ? await renderMermaidDataUrl(target.mermaid) : undefined;
      setRendered({ patch: result.patch, points: result.preview.points, url, ...(beforeUrl ? { beforeUrl } : {}), source, version });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally { setPending(false); }
  };
  const ready = rendered?.source === source && rendered.version === version && (!replacing || target) ? rendered : undefined;
  const kindLabels = { bar: '柱图', line: '折线图', pie: '饼图' };
  const confirm = <VectorButton type="button" disabled={disabled || pending || !ready} onClick={() => {
    if (!ready || !apply(ready.patch, replacing)) setError('未应用：请核对活动正文并结束输入或弹窗后重试。');
    else { setOpen(false); setDestination('insert'); setRendered(undefined); setError(''); trigger.current?.focus({ preventScroll: true }); }
  }}>{replacing ? '确认替换图表' : mode === 'linked' ? '插入联动图表' : writingPrototype ? '插入独立图表' : '在表格下方插入图表'}</VectorButton>;
  const columns = table.rows[0]?.map((name, index) => <option key={index} value={index}>第 {index + 1} 列 · {name.slice(0, 32) || '无表头'}</option>);
  const changeKind = (kind: string) => {
    const matrix = matrixChartKinds.find(value => value === kind);
    if (kind === 'scatter' || kind === 'map' || matrix) { setAdvanced(matrix ?? (kind === 'map' ? 'map' : 'scatter')); update({}); }
    else { setAdvanced(undefined); update({ kind: chartKindSchema.parse(kind) }); }
  };
  const chartKinds = <><option value="bar">柱图</option><option value="line">折线图</option><option value="pie">饼图</option>
    {!replacing && <><option value="scatter">散点图</option>{matrixChartKinds.map(kind => <option key={kind} value={kind}>{matrixChartLabels[kind]}</option>)}<option value="map">地图</option></>}</>;
  const applyAdvanced = (patch: SourcePatch) => {
    if (!apply(patch, false)) return false;
    setOpen(false); setAdvanced(undefined); trigger.current?.focus({ preventScroll: true }); return true;
  };
  const currentSession = store.getState().session;
  const importMap = (file: File) => {
    const current = store.getState(), session = current.session, tasks = current.resourceTasks.getState();
    if (!current.active || !session || session.noteId !== current.active.id || session.sessionId !== currentSession?.sessionId ||
        session.localVersion !== version || session.composing || session.draft.content.format !== 'markdown' ||
        session.draft.content.source !== source || current.closing || current.busy || tasks.phase !== 'idle') return false;
    tasks.receive([{ token: crypto.randomUUID(), name: file.name, size: file.size, file }]);
    if (current.resourceTasks.getState().phase !== 'ready') return false;
    close(); return true;
  };
  return <div className="table-chart-workflow">
    <VectorButton type="button" ref={trigger} aria-expanded={open} disabled={pending || table.align.length < 2 || !open && disabled} onClick={() => {
      setOpen(!open);
      if (open) { setError(''); setRendered(undefined); setDestination('insert'); }
    }}>{writingPrototype ? '由此表制图' : '从表格生成图表'}</VectorButton>
    {open && <section aria-label="表格图表">
      {advanced ? <>
        <VectorCopy as="label">图表类型 <VectorSelect aria-label="图表类型" value={advanced} disabled={disabled} onChange={e => changeKind(e.target.value)}>{chartKinds}</VectorSelect></VectorCopy>
        {advanced === 'scatter' ? <TableScatterControls source={source} version={version} table={table} disabled={disabled} apply={applyAdvanced} />
          : advanced === 'map' ? <TableMapControls source={source} version={version} table={table} disabled={disabled}
              noteId={store.getState().active?.id === currentSession?.noteId ? currentSession?.noteId : undefined} importMap={importMap} apply={applyAdvanced} />
          : <TableMatrixControls key={advanced} kind={advanced} source={source} version={version} table={table} disabled={disabled} apply={applyAdvanced} />}
      </> : <>
      <VectorCopy as="p" className="table-editor-hint">{replacing || mode === 'snapshot' ? '独立图表保存当前数据，不会自动更新。' : '联动图表随上方表格更新。所选两列需有唯一表头。'}</VectorCopy>
      <div className="table-chart-options">
        {(candidates.length > 0 || replacing) && <VectorCopy as="label">图表位置 <VectorSelect aria-label="图表位置" value={target || !replacing ? destination : ''} disabled={disabled || pending} onChange={e => {
          const value = e.target.value;
          const chart = candidates.find(item => String(item.from) === value);
          setDestination(value);
          update(chart ? { kind: chart.kind } : {});
        }}>
          {replacing && !target && <option value="" disabled>请重新选择图表</option>}
          <option value="insert">在表格下方插入新图表</option>
          {candidates.map(chart => <option key={chart.from} value={chart.from}>替换第 {chart.line} 行 · {kindLabels[chart.kind]}</option>)}
        </VectorSelect></VectorCopy>}
        {!replacing && <VectorCopy as="label">更新方式 <VectorSelect aria-label="更新方式" value={mode} disabled={disabled || pending} onChange={e => {
          setMode(e.target.value === 'linked' ? 'linked' : 'snapshot');
          update({});
        }}><option value="snapshot">独立快照</option><option value="linked">实时联动</option></VectorSelect></VectorCopy>}
        <VectorCopy as="label">图表类型 <VectorSelect aria-label="图表类型" value={options.kind} disabled={disabled || pending} onChange={e => changeKind(e.target.value)}>{chartKinds}</VectorSelect></VectorCopy>
        <VectorCopy as="label">类别列 <VectorSelect aria-label="类别列" value={options.category} disabled={disabled || pending} onChange={e => update({ category: Number(e.target.value) })}>{columns}</VectorSelect></VectorCopy>
        <VectorCopy as="label">数值列 <VectorSelect aria-label="数值列" value={options.value} disabled={disabled || pending} onChange={e => update({ value: Number(e.target.value) })}>{columns}</VectorSelect></VectorCopy>
      </div>
      <div className="table-editor-footer">
        <VectorButton type="button" disabled={disabled || pending || replacing && !target} onClick={() => void preview()}>{error ? '重新预览图表' : '预览图表'}</VectorButton>
        {!replacing && confirm}
      </div>
      {pending && <VectorCopy as="p" role="status">正在渲染预览…</VectorCopy>}
      {error && <VectorCopy as="p" role="alert">{error}</VectorCopy>}
      {ready && <div className={ready.beforeUrl ? 'table-chart-comparison' : undefined}>
          {ready.beforeUrl && <figure>
            <figcaption>替换前 · 第 {target?.line} 行</figcaption>
            <img src={ready.beforeUrl} alt="原图表" />
          </figure>}
          <figure>
            {ready.beforeUrl && <figcaption>替换后 · 当前表格</figcaption>}
            <img src={ready.url} alt="表格数据图表预览，原始数据见下方明细" />
            <details><summary>查看数据明细</summary><ul>{ready.points.map(point => <li key={point.label}>{point.label}：{point.value}</li>)}</ul></details>
          </figure>
        </div>}
      {replacing && <div className="table-editor-footer table-chart-confirm">{confirm}</div>}
      </>}
    </section>}
  </div>;
}
