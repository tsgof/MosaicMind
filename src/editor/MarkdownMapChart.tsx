import { useEffect, useMemo, useRef, useState } from 'react';
import { mapChartText, readMapChartData, type MapChartData } from '../domain/markdownTableMap';
import type { ManagedGeoJson } from '../domain/managedGeoJson';
import { readManagedGeoJson } from '../services/tableMapFiles';
import './markdownScatter.css';

export function MarkdownMapPreview({ payload, noteId }: { payload: string; noteId?: string | undefined }) {
  const data = useMemo(() => readMapChartData(payload), [payload]);
  return data ? <MarkdownMapChart data={data} noteId={noteId} /> : <p role="status">地图联动配置无效。</p>;
}
export function MarkdownMapChart({ data, geometry, noteId }: { data: MapChartData; geometry?: ManagedGeoJson; noteId?: string | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ loading: boolean; error?: string }>({ loading: true });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!geometry && !noteId) { setState({ loading: false, error: '地图只在拥有受管附件的笔记中显示。' }); return; }
    let active = true;
    let dispose: (() => void) | undefined;
    setState({ loading: true });
    void (async () => {
      try {
        const map = geometry ?? await readManagedGeoJson(noteId!, data.map);
        if (!active) return;
        const { mountManagedMap } = await import('../services/managedMapRender');
        if (!active) return;
        const color = () => getComputedStyle(element).color;
        const chart = mountManagedMap(element, map, data.rows, color());
        const resize = new ResizeObserver(() => chart.resize());
        resize.observe(element);
        const theme = new MutationObserver(() => chart.setTextColor(color()));
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
        dispose = () => { resize.disconnect(); theme.disconnect(); chart.dispose(); };
        setState({ loading: false });
      } catch (error) {
        if (active) setState({ loading: false, error: error instanceof Error ? error.message : String(error) });
      }
    })();
    return () => { active = false; dispose?.(); };
  }, [data, geometry, noteId, attempt]);
  return <figure className="markdown-scatter">
    <div ref={ref} className="markdown-scatter-graphic" role="group" aria-label="地图" />
    {state.loading && <p role="status">正在读取本地地图…</p>}
    {state.error && <p role="status">地图不可用：{state.error} {noteId && <button type="button" onClick={() => setAttempt(value => value + 1)}>重试读取地图</button>}</p>}
    <details><summary>查看地图数据</summary><pre>{mapChartText(data)}</pre></details>
  </figure>;
}
