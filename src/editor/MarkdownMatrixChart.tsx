import { useEffect, useMemo, useRef, useState } from 'react';
import { matrixChartLabels, matrixChartText, readMatrixChartData, type MatrixChartData } from '../domain/markdownMatrixChart';
import './markdownScatter.css';

export function MarkdownMatrixPreview({ payload }: { payload: string }) {
  const data = useMemo(() => readMatrixChartData(payload), [payload]);
  return data ? <MarkdownMatrixChart data={data} /> : <p role="status">联动图表数据无效。</p>;
}
export function MarkdownMatrixChart({ data }: { data: MatrixChartData }) {
  const ref = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const label = matrixChartLabels[data.kind];
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let active = true;
    let dispose: (() => void) | undefined;
    setState('loading');
    void import('../services/markdownMatrixChartRender').then(({ mountMatrixChart, matrixChartOption }) => {
      if (!active) return;
      const color = () => getComputedStyle(element).color;
      const chart = mountMatrixChart(element, data, color());
      const resize = new ResizeObserver(() => chart.resize());
      resize.observe(element);
      const theme = new MutationObserver(() => chart.setOption(matrixChartOption(data, color(), true)));
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      dispose = () => { resize.disconnect(); theme.disconnect(); chart.dispose(); };
      setState('ready');
    }).catch(() => { if (active) setState('failed'); });
    return () => { active = false; dispose?.(); };
  }, [data, attempt]);
  return <figure className="markdown-scatter">
    <div ref={ref} className="markdown-scatter-graphic" role="group" aria-label={label} />
    {state === 'loading' && <p role="status">正在绘制{label}…</p>}
    {state === 'failed' && <p role="status">无法绘制{label}。 <button type="button" onClick={() => setAttempt(value => value + 1)}>重试</button></p>}
    <details><summary>查看{label}数据</summary><pre>{matrixChartText(data)}</pre></details>
  </figure>;
}
