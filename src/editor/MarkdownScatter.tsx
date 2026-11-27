import { useEffect, useMemo, useRef, useState } from 'react';
import { readScatterData, scatterText, type ScatterData } from '../domain/markdownTableScatter';
import './markdownScatter.css';

export function MarkdownScatterPreview({ payload }: { payload: string }) {
  const data = useMemo(() => readScatterData(payload), [payload]);
  return data ? <MarkdownScatter data={data} /> : <p>散点图数据不可用。</p>;
}

export function MarkdownScatter({ data }: { data: ScatterData }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let active = true;
    let dispose: (() => void) | undefined;
    void import('../services/markdownScatterRender').then(({ mountScatter }) => {
      if (!active) return;
      const chart = mountScatter(element, data, getComputedStyle(element).color);
      const resize = new ResizeObserver(() => chart.resize());
      resize.observe(element);
      const theme = new MutationObserver(() => chart.setOption({ textStyle: { color: getComputedStyle(element).color },
        title: { textStyle: { color: getComputedStyle(element).color } },
        xAxis: { axisLabel: { color: getComputedStyle(element).color }, nameTextStyle: { color: getComputedStyle(element).color } },
        yAxis: { axisLabel: { color: getComputedStyle(element).color }, nameTextStyle: { color: getComputedStyle(element).color } },
        legend: { textStyle: { color: getComputedStyle(element).color } } }));
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      dispose = () => { resize.disconnect(); theme.disconnect(); chart.dispose(); };
      setState('ready');
    }).catch(() => { if (active) setState('failed'); });
    return () => { active = false; dispose?.(); };
  }, [data, attempt]);
  return <figure className="markdown-scatter">
    <div ref={ref} className="markdown-scatter-graphic" role="group" aria-label={`散点图：${data.x} / ${data.y}`} />
    {state === 'loading' && <p role="status">正在绘制散点图…</p>}
    {state === 'failed' && <p role="status">无法绘制散点图。 <button type="button" onClick={() => { setState('loading'); setAttempt(value => value + 1); }}>重试</button></p>}
    <details><summary>查看散点数据</summary><pre>{scatterText(data)}</pre></details>
  </figure>;
}
