import { readMapChartData } from '../domain/markdownTableMap';
import { sanitizeMermaidSvg } from './mermaidRender';
import { readManagedGeoJson } from './tableMapFiles';

export async function renderMapExportBlocks(host: HTMLElement, noteId?: string, signal?: AbortSignal) {
  for (const [index, block] of [...host.querySelectorAll<HTMLElement>('pre[data-map-chart]')].entries()) {
    signal?.throwIfAborted();
    const data = readMapChartData(block.dataset.mapChart ?? '');
    block.removeAttribute('data-map-chart');
    if (!noteId || !data || index >= 20) continue;
    try {
      const map = await readManagedGeoJson(noteId, data.map);
      signal?.throwIfAborted();
      const { managedMapSvg } = await import('./managedMapRender');
      const svg = sanitizeMermaidSvg(managedMapSvg(map, data.rows));
      const image = document.createElement('img');
      image.alt = '地图'; image.style.maxWidth = '100%';
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      await image.decode();
      signal?.throwIfAborted();
      block.replaceWith(image);
    } catch { signal?.throwIfAborted(); /* Keep the original accessible data. */ }
  }
}
