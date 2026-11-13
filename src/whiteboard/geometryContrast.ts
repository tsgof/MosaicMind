import { GeometryComponent, getFillByElement } from '@plait/draw';
import type { PlaitBoard } from '@plait/core';

const colors = new Map<string, string>();
let raster: CanvasRenderingContext2D | null = null;
function textColor(fill: string, background: string) {
  const key = `${fill}/${background}`, cached = colors.get(key);
  if (cached) return cached;
  if (!raster) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
    raster = canvas.getContext('2d', { willReadFrequently: true });
  }
  if (!raster) return background === '#141414' ? '#ffffff' : '#202020';
  raster.clearRect(0, 0, 1, 1); raster.fillStyle = background; raster.fillRect(0, 0, 1, 1);
  if (fill && fill !== 'none' && fill !== 'transparent') { raster.fillStyle = fill; raster.fillRect(0, 0, 1, 1); }
  const [r, g, b] = raster.getImageData(0, 0, 1, 1).data;
  const linear = (channel: number) => { const value = channel / 255; return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; };
  const luminance = 0.2126 * linear(r!) + 0.7152 * linear(g!) + 0.0722 * linear(b!);
  const color = luminance > 0.179 ? '#202020' : '#ffffff';
  if (colors.size >= 128) colors.clear(); colors.set(key, color); return color;
}

// Public Plait component hook: change only the inherited default text color.
// Explicit rich-text colors remain authoritative and document data is untouched.
class HostGeometry extends GeometryComponent {
  private contrast() {
    const mode = this.board.theme.themeColorMode;
    const background = mode === 'dark' ? '#141414' : mode === 'starry' ? '#0d2537' : '#ffffff';
    const element = this.getElementG(); element.dataset.hostGeometry = '';
    element.style.setProperty('--whiteboard-text-color', textColor(String(getFillByElement(this.board, this.element) ?? ''), background));
  }
  override initialize() { super.initialize(); this.contrast(); }
  override onContextChanged(...args: Parameters<GeometryComponent['onContextChanged']>) { super.onContextChanged(...args); this.contrast(); }
}
export function withGeometryContrast(board: PlaitBoard) {
  const draw = board.drawElement.bind(board);
  board.drawElement = context => { const component = draw(context); return component === GeometryComponent ? HostGeometry : component; };
}
