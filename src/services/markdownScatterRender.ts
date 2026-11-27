import { init, use as registerECharts } from 'echarts/core';
import { ScatterChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TitleComponent, ToolboxComponent, TooltipComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import type { EChartsOption } from 'echarts';
import type { ScatterData } from '../domain/markdownTableScatter';

registerECharts([ScatterChart, GridComponent, LegendComponent, TitleComponent, ToolboxComponent, TooltipComponent, SVGRenderer]);

// Adapted from Cherry 0.11.13 cherry-table-echarts-plugin.js (Tencent, Apache-2.0).
export function scatterOption(data: ScatterData, color: string, interactive: boolean): EChartsOption {
  const series = new Map<string, { name: string; value: [number, number]; symbolSize: number }[]>();
  const sizes = data.points.flatMap(point => point.size === undefined ? [] : [point.size]);
  const min = Math.min(...sizes), max = Math.max(...sizes);
  for (const [index, point] of data.points.entries()) {
    const name = point.group ?? '散点图数据';
    const values = series.get(name) ?? [];
    values.push({ name: `第 ${index + 1} 行`, value: [point.x, point.y],
      symbolSize: point.size === undefined ? 10 : min === max ? 12 : Math.round(6 + (point.size - min) / (max - min) * 22) });
    series.set(name, values);
  }
  const axis = { type: 'value' as const, axisLabel: { color }, splitLine: { lineStyle: { color: '#69a8ee', type: 'dashed' as const } } };
  return {
    animation: false,
    title: { text: '散点图', left: 'center', bottom: 0, textStyle: { color, fontSize: 16 } },
    color: ['#5470c6', '#91cc75', '#fac858', '#ee6666', '#73c0de', '#3ba272'],
    grid: { left: '12%', right: '8%', top: '12%', bottom: '20%' },
    xAxis: { ...axis, name: data.x, nameLocation: 'middle', nameGap: 16, nameTextStyle: { color } },
    yAxis: { ...axis, name: data.y, nameTextStyle: { color } },
    legend: { type: 'scroll', top: 0, textStyle: { color }, data: [...series.keys()] },
    ...(interactive ? {
      tooltip: { trigger: 'item', renderMode: 'richText' },
      toolbox: { orient: 'vertical', right: 8, bottom: 8, feature: { saveAsImage: { title: '保存为图片', name: '散点图', backgroundColor: '#fff' } } },
    } : {}),
    series: [...series].map(([name, values]) => ({ type: 'scatter', name, data: values, selectedMode: 'single',
      emphasis: { focus: 'series', itemStyle: { borderWidth: 2, borderColor: '#ff6b6b' } },
      select: { itemStyle: { borderWidth: 2, borderColor: '#ff6b6b', opacity: 1 } } })),
  };
}

export function mountScatter(element: HTMLElement, data: ScatterData, color: string) {
  const chart = init(element, undefined, { renderer: 'svg' });
  try { chart.setOption(scatterOption(data, color, true)); }
  catch (error) { chart.dispose(); throw error; }
  return chart;
}

export function scatterSvg(data: ScatterData) {
  const chart = init(null, undefined, { renderer: 'svg', ssr: true, width: 500, height: 300 });
  try { chart.setOption(scatterOption(data, '#202a2a', false)); return chart.renderToSVGString(); }
  finally { chart.dispose(); }
}
