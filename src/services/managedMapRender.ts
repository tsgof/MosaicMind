import { init, registerMap, use as registerECharts } from 'echarts/core';
import { MapChart } from 'echarts/charts';
import { GeoComponent, TitleComponent, ToolboxComponent, TooltipComponent, VisualMapComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import type { EChartsOption } from 'echarts';
import { matchManagedMapValues, type ManagedGeoJson } from '../domain/managedGeoJson';

registerECharts([MapChart, GeoComponent, TitleComponent, ToolboxComponent, TooltipComponent, VisualMapComponent, SVGRenderer]);
const empty = { type: 'FeatureCollection' as const, features: [] };
const slots = Array.from({ length: 20 }, (_, i) => ({ key: `mosaicmind:managed-geojson:${i}`, busy: false }));

// ECharts 6 lacks unregisterMap. A bounded pool overwrites each released slot
// with an empty collection; active charts never share geometry registrations.
function registerGeometry(map: ManagedGeoJson) {
  const slot = slots.find(slot => !slot.busy);
  if (!slot) throw new Error('地图渲染数量已达上限，请关闭其他地图后重试。');
  registerMap(slot.key, map);
  slot.busy = true;
  let released = false;
  return { key: slot.key, release: () => {
    if (released) return;
    released = true; registerMap(slot.key, empty); slot.busy = false;
  } };
}

type ValueRow = { name: string; value: number };
function mapOption(key: string, rows: ReturnType<typeof matchManagedMapValues>, color: string, interactive: boolean): EChartsOption {
  const known = rows.flatMap(row => row.value === null ? [] : [{ name: row.name, value: row.value }]);
  if (known.length === 0) throw new Error('没有可绘制的区域数值。');
  const min = Math.min(...known.map(row => row.value));
  const max = Math.max(...known.map(row => row.value));
  const values = new Map(known.map(row => [row.name, row.value]));
  const points = rows.map(row => row.value === null
    ? { name: row.name, value: Number.NaN, visualMap: false, itemStyle: { color: '#aeb7be', areaColor: '#aeb7be' } }
    : { name: row.name, value: row.value });
  // Cherry 0.11.13 map geometry, color ramp, layout and navigation; no URL or HTML renderer.
  return {
    animation: false,
    title: { text: '地图', bottom: 0, left: 'center', textStyle: { color, fontSize: 16 } },
    visualMap: { min, max, left: 'left', top: 'bottom', text: ['高', '低'], calculable: interactive && max > min,
      inRange: { color: ['#e0ffff', '#006edd'] }, outOfRange: { color: '#aeb7be' }, textStyle: { color } },
    toolbox: { show: interactive, orient: 'vertical', left: 'right', top: 'bottom', padding: 16,
      feature: { saveAsImage: { title: '下载 SVG', name: '地图', backgroundColor: '#fff' } } },
    tooltip: { trigger: 'item', renderMode: 'richText', show: interactive, formatter: input => {
      if (Array.isArray(input)) return '';
      const label = input.name.replaceAll('{', '｛').replaceAll('}', '｝');
      return `${label}：${values.get(input.name) ?? '无数据'}`;
    } },
    series: [{ type: 'map', map: key, roam: interactive, itemStyle: { areaColor: '#aeb7be' },
      label: { show: true, color }, emphasis: { label: { show: true, fontWeight: 'bold' }, itemStyle: { shadowBlur: 10 } }, data: points }],
  };
}
export function mountManagedMap(element: HTMLElement, map: ManagedGeoJson, rows: readonly ValueRow[], color: string) {
  const matched = matchManagedMapValues(map, rows);
  const geometry = registerGeometry(map);
  try {
    const chart = init(element, undefined, { renderer: 'svg' });
    try { chart.setOption(mapOption(geometry.key, matched, color, true)); }
    catch (error) { chart.dispose(); throw error; }
    return { setTextColor: (color: string) => chart.setOption({ title: { textStyle: { color } }, visualMap: { textStyle: { color } }, series: [{ type: 'map', label: { color } }] }), resize: () => chart.resize(), dispose: () => { if (!chart.isDisposed()) chart.dispose(); geometry.release(); } };
  } catch (error) { geometry.release(); throw error; }
}
export function managedMapSvg(map: ManagedGeoJson, rows: readonly ValueRow[]) {
  const matched = matchManagedMapValues(map, rows);
  const geometry = registerGeometry(map);
  try {
    const chart = init(null, undefined, { renderer: 'svg', ssr: true, width: 500, height: 300 });
    try { chart.setOption(mapOption(geometry.key, matched, '#202a2a', false)); return chart.renderToSVGString(); }
    finally { chart.dispose(); }
  } finally { geometry.release(); }
}
