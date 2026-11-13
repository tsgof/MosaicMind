import { findElements, getRectangleByElements, PlaitBoard, PlaitElement, toImage } from '@plait/core';

// Adapted from MIT @plait/core 0.89.2 cloneSvg/toImage. The upstream image
// converter fetches blob URLs and leaves rejected fetches pending. Our CSP
// intentionally disallows that fetch. Use only the already-decoded host image.
export async function renderWhiteboardPng(board: PlaitBoard): Promise<string> {
  const elements = findElements(board, { match: () => true, recursion: () => true, isReverse: false });
  const bounds = getRectangleByElements(board, elements, false);
  const source = PlaitBoard.getHost(board);
  if (!source.querySelector('img')) {
    const result = await toImage(board, { elements, ratio: 1, padding: 24 });
    if (!result) throw Error('png_generation_failed'); return result;
  }
  const svg = source.cloneNode(false) as SVGSVGElement;
  const host = PlaitBoard.getElementHost(board).cloneNode(false);
  const width = Math.ceil(bounds.width + 48), height = Math.ceil(bounds.height + 48);
  svg.setAttribute('width', String(width)); svg.setAttribute('height', String(height));
  svg.style.width = `${width}px`; svg.style.height = `${height}px`; svg.style.backgroundColor = '';
  svg.setAttribute('viewBox', `${bounds.x - 24} ${bounds.y - 24} ${width} ${height}`);
  for (const element of elements) {
    if (element.type === 'group') continue;
    const original = PlaitElement.getElementG(element), clone = original.cloneNode(true) as SVGGElement;
    const originals = original.querySelectorAll<HTMLElement>('foreignObject,foreignObject *');
    const clones = clone.querySelectorAll<HTMLElement>('foreignObject,foreignObject *');
    originals.forEach((node, index) => {
      const target = clones[index], style = getComputedStyle(node);
      if (target) for (const key of style) target.style.setProperty(key, style.getPropertyValue(key));
    });
    const images = original.querySelectorAll('img'), copied = clone.querySelectorAll('img');
    for (let n = 0; n < images.length; n++) {
      const image = images[n]!;
      if (!image.src.startsWith('blob:')) throw Error('resource_denied: 导出仅允许宿主受管图片');
      await image.decode();
      if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 32 * 1024 * 1024) throw Error('image_budget');
      const raster = document.createElement('canvas'); raster.width = image.naturalWidth; raster.height = image.naturalHeight;
      const context = raster.getContext('2d'); if (!context) throw Error('png_generation_failed');
      context.drawImage(image, 0, 0); copied[n]!.src = raster.toDataURL('image/png');
      raster.width = raster.height = 0;
    }
    host.appendChild(clone);
  }
  svg.appendChild(host);
  const image = new Image(); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  await image.decode();
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  try { const context = canvas.getContext('2d'); if (!context) throw Error('png_generation_failed'); context.drawImage(image, 0, 0); return canvas.toDataURL('image/png'); }
  finally { canvas.width = canvas.height = 0; }
}
