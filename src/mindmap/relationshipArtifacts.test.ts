// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyCommand, newDocument } from './domain';
import { createArtifact } from './export';
const pdf = vi.hoisted(() => ({ addImage: vi.fn(), output: vi.fn(() => new ArrayBuffer(4)) }));
vi.mock('jspdf', () => ({
  jsPDF: class {
    internal = { pageSize: { getWidth: () => 297, getHeight: () => 210 } };
    addImage = pdf.addImage;
    output = pdf.output;
  },
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  pdf.addImage.mockClear();
});
describe('routed relationship artifact pipeline', () => {
  it.each(['svg', 'png', 'jpeg', 'webp', 'pdf'] as const)(
    'uses the same routed SVG snapshot for %s',
    async (format) => {
      let d = newDocument(null);
      d = applyCommand(d, { type: 'add', parentId: d.rootId });
      d = applyCommand(d, { type: 'add', parentId: d.rootId });
      d = applyCommand(d, {
        type: 'relationship',
        relationship: {
          id: 'r',
          mapId: d.id,
          sourceId: d.topics[1]!.id,
          targetId: d.topics[2]!.id,
          label: 'route',
          color: '#123456',
          direction: 'both',
          line: 'dashed',
          routing: { kind: 'curve', bend: 300 },
        },
      });
      const snapshot = JSON.stringify(d);
      const drawImage = vi.fn();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        measureText: (text: string) => ({ width: text.length * 8 }),
        drawImage,
        fillRect: vi.fn(),
        fillText: vi.fn(),
      } as unknown as CanvasRenderingContext2D);
      vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA==');
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) => {
        callback({ type, size: 4, arrayBuffer: async () => new ArrayBuffer(4) } as Blob);
      });
      Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: Promise.resolve() } });
      const blobs: Blob[] = [];
      vi.stubGlobal('URL', {
        createObjectURL: (blob: Blob) => {
          blobs.push(blob);
          return 'blob:route';
        },
        revokeObjectURL: vi.fn(),
      });
      vi.stubGlobal(
        'Image',
        class {
          src = '';
          async decode() {}
        },
      );
      const artifact = await createArtifact(d, format, {
        text: '#20334a',
        surface: '#ffffff',
        background: '#f3f6fa',
        border: '#ccd8e5',
      });
      expect(artifact.format).toBe(format);
      expect(artifact.data.length).toBeGreaterThan(0);
      let svg: string;
      if (format === 'svg') svg = new TextDecoder().decode(new Uint8Array(artifact.data));
      else {
        expect(drawImage).toHaveBeenCalledTimes(format === 'pdf' ? 2 : 1);
        svg = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsText(blobs[0]!);
        });
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:route');
      }
      expect(svg).toContain(' Q');
      expect(svg).toContain('marker-start="url(#arrow0)"');
      expect(svg).toContain('stroke-dasharray="6 5"');
      expect(svg).toContain('stroke="#123456"');
      if (format === 'pdf') expect(pdf.addImage).toHaveBeenCalledOnce();
      expect(JSON.stringify(d)).toBe(snapshot);
    },
  );
});
