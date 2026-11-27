import { init, use as registerECharts } from 'echarts/core';
import { RadarChart, HeatmapChart } from 'echarts/charts';
import { GridComponent, LegendComponent, RadarComponent, TitleComponent, ToolboxComponent, TooltipComponent, VisualMapComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import type { EChartsOption } from 'echarts';
import { matrixChartLabels, type MatrixChartData } from '../domain/markdownMatrixChart';

registerECharts([RadarChart, HeatmapChart, GridComponent, LegendComponent, RadarComponent, TitleComponent, ToolboxComponent, TooltipComponent, VisualMapComponent, SVGRenderer]);

// Option geometry, layout and selection adapted from Cherry 0.11.13's table ECharts addon (Tencent, Apache-2.0).
export function matrixChartOption(data: MatrixChartData, color: string, interactive: boolean): EChartsOption {
  const base: EChartsOption = {
    animation: false,
    color: ['#5470c6', '#91cc75', '#fac858', '#ee6666', '#73c0de', '#3ba272', '#fc8452', '#9a60b4', '#ea7ccc'],
    textStyle: { color },
    title: { text: matrixChartLabels[data.kind], left: 'center', bottom: 0, textStyle: { color, fontSize: 16 } },
    toolbox: { show: interactive, orient: 'vertical', left: 'right', top: 'bottom', padding: 16,
      feature: { saveAsImage: { title: '下载 SVG', name: matrixChartLabels[data.kind], backgroundColor: '#fff' } } },
    tooltip: { show: interactive, trigger: 'item', renderMode: 'richText' },
  };
  // ECharts rich-text syntax uses braces; replace only tooltip metacharacters, not the source or chart labels.
  const plain = (text: string) => text.replaceAll('{', '｛').replaceAll('}', '｝');
  if (data.kind === 'radar') return {
    ...base,
    legend: { type: 'scroll', top: 'top', left: 'center', itemWidth: 12, itemHeight: 12, textStyle: { color }, selectedMode: 'multiple' },
    radar: { radius: '60%', splitNumber: 5, shape: 'polygon', axisName: { color, fontSize: 12, fontWeight: 'bold', formatter: (label = '') => label.length > 6 ? `${label.slice(0, 6)}...` : label },
      axisLine: { lineStyle: { color: 'rgba(211, 253, 250, 0.8)' } }, splitLine: { lineStyle: { color: 'rgba(211, 253, 250, 0.8)' } },
      splitArea: { areaStyle: { color: [1, .8, .6, .4, .2].map(alpha => `rgba(114, 172, 209, ${alpha})`) } },
      indicator: data.dimensions.map((label, i) => ({ name: label, max: Math.ceil(Math.max(...data.rows.map(row => row.values[i]!)) * 1.2) || 1 })) },
    series: [{ type: 'radar', data: data.rows.map((row, i) => ({ name: row.name, value: row.values,
      areaStyle: { opacity: 0.1 + i * 0.05 }, itemStyle: { borderWidth: 2 }, lineStyle: { width: 2 } })),
      emphasis: { lineStyle: { width: 4 }, areaStyle: { opacity: 0.3 } } }],
    tooltip: { ...base.tooltip, formatter: params => {
      const item = data.rows[Array.isArray(params) ? -1 : params.dataIndex];
      return item ? [plain(item.name), ...data.dimensions.map((label, i) => `${plain(label)}：${item.values[i]}`)].join('\n') : '';
    } },
  };
  const values = data.rows.flatMap(row => row.values);
  const min = Math.min(...values), max = Math.max(...values);
  return {
    ...base,
    grid: { height: '50%', top: '10%', left: '10%', right: '10%', containLabel: true },
    xAxis: { type: 'category', data: data.dimensions, axisLabel: { color }, splitArea: { show: true } },
    yAxis: { type: 'category', data: data.rows.map(row => row.name), axisLabel: { color }, splitArea: { show: true } },
    visualMap: { min, max, calculable: interactive && max > min, orient: 'horizontal', left: 'center', bottom: '15%', textStyle: { color },
      inRange: { color: ['#313695', '#4575b4', '#74add1', '#abd9e9', '#e0f3f8', '#ffffcc', '#fee090', '#fdae61', '#f46d43', '#d73027', '#a50026'] } },
    series: [{ type: 'heatmap', data: data.rows.flatMap((row, y) => row.values.map((n, x) => [x, y, n])),
      label: { show: true, fontSize: 10 }, selectedMode: interactive ? 'single' : false,
      select: { itemStyle: { borderColor: '#ff6b6b', borderWidth: 2 } }, emphasis: { itemStyle: { borderColor: '#ff6b6b', borderWidth: 2, shadowBlur: 8 } } }],
    tooltip: { ...base.tooltip, formatter: params => {
      const p = Array.isArray(params) ? -1 : params.dataIndex;
      const y = Math.floor(p / data.dimensions.length), x = p % data.dimensions.length;
      const item = data.rows[y], label = data.dimensions[x];
      return item && label ? `${plain(item.name)}\n${plain(label)}：${item.values[x]}` : '';
    } },
  };
}
export function mountMatrixChart(element: HTMLElement, data: MatrixChartData, color: string) {
  const chart = init(element, undefined, { renderer: 'svg' });
  try { chart.setOption(matrixChartOption(data, color, true)); return chart; }
  catch (error) { chart.dispose(); throw error; }
}
export function matrixChartSvg(data: MatrixChartData) {
  const chart = init(null, undefined, { renderer: 'svg', ssr: true, width: 500, height: 300 });
  try { chart.setOption(matrixChartOption(data, '#202a2a', false)); return chart.renderToSVGString(); }
  finally { chart.dispose(); }
}
