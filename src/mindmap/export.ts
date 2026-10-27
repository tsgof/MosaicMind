import {
  defaultExportOptions,
  exportScope,
  planPrintPages,
  paperSize,
  EXPORT_BUDGET,
  type ExportOptions,
  type ExportRect,
  type PrintPage,
} from './exportPlan';
import { relationGeometry } from './relationships';
import { styleResolver, mapEnvironment } from './styles';
import { type MindmapDocument } from './domain';
import { computeLayout } from './layout';
import { measureTopics, textWidth, topicLines } from './measure';

export type ExportFormat = 'mosaicmap' | 'png' | 'jpeg' | 'webp' | 'svg' | 'pdf';
export interface Artifact {
  format: Exclude<ExportFormat, 'mosaicmap'>;
  data: number[];
}
const xml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
export interface ExportTheme {
  text: string;
  surface: string;
  background: string;
  border: string;
}

/** One immutable geometry/measurement scene feeds both preview bytes and every PDF page. */
export function prepareExportScene(d: MindmapDocument, theme: ExportTheme, options: ExportOptions) {
  const scope = exportScope(d, options);
  const relationships = scope.relationships;
  theme = mapEnvironment(d, theme);
  const styles = styleResolver(d, theme);
  const allPositions = computeLayout({
    mapId: d.id,
    sessionId: 'export',
    localVersion: 0,
    requestId: 0,
    measurementVersion: 0,
    layout: d.layout,
    gap: d.gap,
    topics: measureTopics(d).map((t) => ({
      ...t,
      collapsed: options.scope === 'current' ? (options.folds[t.id] ?? t.collapsed) : false,
    })),
  }).positions;
  const positions = allPositions.filter((p) => scope.ids.has(p.id));
  const byPosition = new Map(positions.map((p) => [p.id, p]));
  const byTopic = new Map(d.topics.map((t) => [t.id, t]));
  const branchColor = (id: string) => styles.branchColor(byTopic.get(id)!);
  const geometries = new Map(
    relationships.map((r) => [
      r.id,
      relationGeometry(
        r,
        { ...byPosition.get(r.sourceId)!, shape: styles.resolve(byTopic.get(r.sourceId)!).shape },
        { ...byPosition.get(r.targetId)!, shape: styles.resolve(byTopic.get(r.targetId)!).shape },
      ),
    ]),
  );
  const routeBounds = [...geometries.values()].flatMap((g) => [...g.bounds, g.label]);
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) throw Error('无法创建导出画布。');
  ctx.font = '12px "Segoe UI", "Microsoft YaHei", sans-serif';
  const labels = relationships
    .filter((r) => r.label)
    .map((r) => {
      const label = geometries.get(r.id)!.label;
      const lines = topicLines(r.label, 160, (text) => ctx.measureText(text).width);
      const box = {
        id: r.id,
        x: label.x - 84,
        y: label.y - 16,
        width: 168,
        height: lines.length * 16 + 20,
        fontSize: 12,
      };
      routeBounds.push({ x: box.x, y: box.y }, { x: box.x + box.width, y: box.y + box.height });
      return { ...box, lines };
    });
  const byLabel = new Map(labels.map((label) => [label.id, label]));

  const left = Math.min(...positions.map((p) => p.x), ...routeBounds.map((p) => p.x)) - 100;
  const top = Math.min(...positions.map((p) => p.y), ...routeBounds.map((p) => p.y)) - 100;
  const width = Math.ceil(
    Math.max(...positions.map((p) => p.x + p.width), ...routeBounds.map((p) => p.x)) - left + 100,
  );
  const height = Math.ceil(
    Math.max(...positions.map((p) => p.y + p.height), ...routeBounds.map((p) => p.y)) - top + 80,
  );
  const sceneBounds = { x: left, y: top, width, height };
  const render = (page?: PrintPage) => {
    const renderIds = page?.nodeIds ?? scope.ids;
    const topics = d.topics.filter((t) => renderIds.has(t.id));
    const bounds: ExportRect = page?.rect ?? sceneBounds;
    const parts = [
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${bounds.width}" height="${bounds.height}" viewBox="${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}">`,
      `<title>${xml(d.title)}</title><rect x="${bounds.x}" y="${bounds.y}" width="${bounds.width}" height="${bounds.height}" fill="${xml(theme.background)}"/>`,
    ];
    const bg = d.backgroundImage;
    if (bg) {
      if (bg.fit === 'tile') {
        parts.push(
          `<defs><pattern id="image" patternUnits="userSpaceOnUse" width="512" height="512"><image xlink:href="${bg.data}" width="512" height="512" preserveAspectRatio="xMidYMid slice"/></pattern></defs><rect x="${left}" y="${top}" width="${width}" height="${height}" fill="url(#image)" opacity="${bg.opacity / 100}"/>`,
        );
      } else
        parts.push(
          `<image x="${left}" y="${top}" width="${width}" height="${height}" xlink:href="${bg.data}" opacity="${bg.opacity / 100}" preserveAspectRatio="xMidYMid ${bg.fit === 'cover' ? 'slice' : 'meet'}"/>`,
        );
    }
    if (d.background === 'dots')
      parts.push(
        `<defs><pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="${xml(theme.border)}"/></pattern></defs><rect x="${left}" y="${top}" width="${width}" height="${height}" fill="url(#dots)"/>`,
      );
    for (const t of d.topics) {
      if (!scope.ids.has(t.id) || !t.parentId || !scope.ids.has(t.parentId)) continue;
      const a = byPosition.get(t.parentId)!,
        b = byPosition.get(t.id)!;
      const x1 = a.x + (b.side === 'right' ? a.width : 0),
        y1 = a.y + a.height / 2;
      const x2 = b.x + (b.side === 'right' ? 0 : b.width),
        y2 = b.y + b.height / 2;
      const mid = (x1 + x2) / 2;
      parts.push(
        `<path d="M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}" fill="none" stroke="${branchColor(t.id)}" stroke-width="2"/>`,
      );
    }
    for (const [i, r] of relationships.entries()) {
      const geometry = geometries.get(r.id)!;
      parts.push(
        `<defs><marker id="arrow${i}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10z" fill="${r.color}"/></marker></defs>`,
      );
      parts.push(
        `<path d="${geometry.path}" fill="none" stroke="${r.color}" stroke-width="1.6" ${r.line === 'dashed' ? 'stroke-dasharray="6 5"' : ''} ${r.direction !== 'none' ? `marker-end="url(#arrow${i})"` : ''} ${r.direction === 'both' ? `marker-start="url(#arrow${i})"` : ''}/>`,
      );
    }
    for (const topic of topics) {
      const t = { ...topic, style: styles.resolve(topic) };
      const p = byPosition.get(t.id)!;
      const fill = xml(t.style.fill ?? theme.surface),
        stroke = t.style.border ?? branchColor(t.id);
      const shape = t.style.shape ?? 'rounded';
      parts.push(`<g data-topic-id="${xml(t.id)}" transform="translate(${p.x} ${p.y})">`);
      if (shape === 'diamond')
        parts.push(
          `<polygon points="${p.width / 2},1 ${p.width - 1},${p.height / 2} ${p.width / 2},${p.height - 1} 1,${p.height / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`,
        );
      else if (shape === 'ellipse')
        parts.push(
          `<ellipse cx="${p.width / 2}" cy="${p.height / 2}" rx="${p.width / 2 - 1}" ry="${p.height / 2 - 1}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`,
        );
      else
        parts.push(
          `<rect x="1" y="1" width="${p.width - 2}" height="${p.height - 2}" rx="${shape === 'rectangle' ? 0 : shape === 'pill' ? Math.min(p.width, p.height) / 2 : 10}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`,
        );
      ctx.font = `${t.style.bold ? 600 : 400} ${t.style.fontSize}px "Segoe UI", "Microsoft YaHei", sans-serif`;
      const lines = topicLines(t.text || '空主题', textWidth(p.width, shape), (text) => ctx.measureText(text).width);
      parts.push(
        `<text text-anchor="middle" fill="${xml(t.style.color ?? theme.text)}" font-family="Segoe UI,Microsoft YaHei,sans-serif" font-size="${t.style.fontSize}" font-weight="${t.style.bold ? 600 : 400}" xml:space="preserve">`,
      );
      lines.forEach((line, i) =>
        parts.push(
          `<tspan x="${p.width / 2}" y="${p.height / 2 + (i - (lines.length - 1) / 2) * t.style.fontSize * 1.5 + t.style.fontSize * 0.35}">${xml(line)}</tspan>`,
        ),
      );
      parts.push('</text>');
      if (t.note) parts.push(`<title>${xml(t.note)}</title>`);
      parts.push('</g>');
    }
    for (const r of relationships) {
      if (!r.label || (page && !page.labelIds.has(r.id))) continue;
      const lines = byLabel.get(r.id)!.lines;
      const { x, y } = geometries.get(r.id)!.label;
      parts.push(
        `<text x="${x}" y="${y}" text-anchor="middle" fill="${xml(theme.text)}" stroke="${xml(theme.surface)}" stroke-width="3" paint-order="stroke" font-family="Segoe UI,Microsoft YaHei,sans-serif" font-size="12">`,
      );
      lines.forEach((line, i) => parts.push(`<tspan x="${x}" dy="${i ? 16 : 0}">${xml(line)}</tspan>`));
      parts.push('</text>');
    }
    parts.push('</svg>');
    return { svg: parts.join(''), width: bounds.width, height: bounds.height, bounds, positions, scope };
  };
  return { bounds: sceneBounds, positions, scope, labels, render };
}
export function renderMapSvg(
  d: MindmapDocument,
  theme: ExportTheme,
  options: ExportOptions = { ...defaultExportOptions(), scope: 'expanded' },
  page?: PrintPage,
) {
  return prepareExportScene(d, theme, options).render(page);
}

export interface GeneratedExport {
  artifact: Artifact;
  previews: string[];
  summary: string;
  warnings: string[];
}
const check = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('已取消生成', 'AbortError');
};
function boundedArtifact(format: Artifact['format'], bytes: Uint8Array): Artifact {
  if (bytes.length > EXPORT_BUDGET.bytes) throw Error('导出超过 64 MiB 预算，请缩小范围或分批导出。');
  return { format, data: Array.from(bytes) };
}
async function raster(svg: string, width: number, height: number, scale: number, signal?: AbortSignal) {
  check(signal);
  if (new TextEncoder().encode(svg).length > EXPORT_BUDGET.svgBytes)
    throw Error('SVG 场景超过 16 MiB 预算，请缩小导出范围。');
  const pixelWidth = Math.max(1, Math.ceil(width * scale)),
    pixelHeight = Math.max(1, Math.ceil(height * scale));
  if (pixelWidth > 8192 || pixelHeight > 8192 || pixelWidth * pixelHeight > EXPORT_BUDGET.pagePixels)
    throw Error('单页超过 8192 边长/1600 万像素预算，请缩小范围或纸张。');
  // Bound SVG intrinsic dimensions before decode as well as the destination canvas.
  const rasterSvg = svg.replace(/^(<svg[^>]*\bwidth=")[^"]*(" height=")[^"]*"/, `$1${pixelWidth}$2${pixelHeight}"`);
  const image = new Image(),
    url = URL.createObjectURL(new Blob([rasterSvg], { type: 'image/svg+xml' }));
  try {
    image.src = url;
    await new Promise<void>((resolve, reject) => {
      const abort = () => {
        image.src = '';
        reject(new DOMException('已取消生成', 'AbortError'));
      };
      signal?.addEventListener('abort', abort, { once: true });
      void image.decode().then(
        () => {
          signal?.removeEventListener('abort', abort);
          resolve();
        },
        (error) => {
          signal?.removeEventListener('abort', abort);
          reject(error);
        },
      );
      if (signal?.aborted) abort();
    });
    check(signal);
    const canvas = document.createElement('canvas');
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('无法创建导出画布。');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function generateExport(
  d: MindmapDocument,
  format: Artifact['format'],
  theme: ExportTheme,
  options: ExportOptions,
  signal?: AbortSignal,
  onProgress?: (completed: number, total: number) => void,
): Promise<GeneratedExport> {
  await document.fonts.ready;
  check(signal);
  const prepared = prepareExportScene(d, theme, options);
  const scene = prepared.render();
  const summary = `${scene.scope.ids.size} 个主题 / ${scene.scope.relationships.length} 条关系；遗漏 ${scene.scope.omittedTopics} 个主题、${scene.scope.omittedRelationships} 条关系（其中跨范围 ${scene.scope.crossing} 条）。`;
  const warnings: string[] = [];
  const overlaps = prepared.labels.filter((label) =>
    prepared.positions.some(
      (node) =>
        label.x < node.x + node.width &&
        label.x + label.width > node.x &&
        label.y < node.y + node.height &&
        label.y + label.height > node.y,
    ),
  ).length;
  if (overlaps) warnings.push(`${overlaps} 个关系标签与主题重叠；位置沿用导图，请调整关系走线偏移后重新打开导出。`);
  const svgBytes = new TextEncoder().encode(scene.svg);
  if (svgBytes.length > EXPORT_BUDGET.svgBytes) throw Error('场景超过 16 MiB 预算，请缩小范围。');
  if (format === 'svg') return { artifact: boundedArtifact(format, svgBytes), previews: [], summary, warnings };
  if (format === 'pdf') {
    const styles = styleResolver(d, theme);
    const fontSizes = new Map(
      d.topics.filter((t) => scene.scope.ids.has(t.id)).map((t) => [t.id, styles.resolve(t).fontSize]),
    );
    const pages = planPrintPages(scene.bounds, scene.positions, fontSizes, options, prepared.labels),
      paper = paperSize(options);
    const pixels =
      pages.length * Math.ceil(((paper.width * 96) / 25.4) * 1.5) * Math.ceil(((paper.height * 96) / 25.4) * 1.5);
    if (pixels > EXPORT_BUDGET.totalPixels) throw Error('PDF 总渲染超过 6400 万像素预算，请缩小范围或分批导出。');
    const { jsPDF } = await import('jspdf');
    check(signal);
    const pdf = new jsPDF({ orientation: options.orientation, unit: 'mm', format: options.paper, compress: true });
    const previews: string[] = [];
    const minFont = Math.min(...fontSizes.values(), ...prepared.labels.map((label) => label.fontSize));
    if (options.pdfMode === 'fit' && (minFont * pages[0]!.scale * 72) / 25.4 < EXPORT_BUDGET.minPoints)
      warnings.push('整图缩放后文字可能小于 8pt；建议选择分页保持可读性。');
    onProgress?.(0, pages.length);
    for (const [i, page] of pages.entries()) {
      check(signal);
      const fragment = options.pdfMode === 'fit' ? scene : prepared.render(page);
      const canvas = await raster(
        fragment.svg,
        fragment.width,
        fragment.height,
        Math.min(1.5, ((page.scale * 96) / 25.4) * 1.5),
        signal,
      );
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = Math.ceil(((paper.width * 96) / 25.4) * 1.5);
      pageCanvas.height = Math.ceil(((paper.height * 96) / 25.4) * 1.5);
      const ctx = pageCanvas.getContext('2d');
      if (!ctx) throw Error('无法创建 PDF 页面。');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      const unit = (96 / 25.4) * 1.5,
        drawWidth = page.rect.width * page.scale,
        drawHeight = page.rect.height * page.scale;
      const x = (paper.width - drawWidth) / 2,
        y = options.margin;
      ctx.drawImage(canvas, x * unit, y * unit, drawWidth * unit, drawHeight * unit);
      ctx.fillStyle = '#243440';
      ctx.font = '12px "Segoe UI", sans-serif';
      ctx.fillText(
        `Page ${i + 1}/${pages.length} | R${page.row} C${page.column} | x=${Math.round(page.rect.x)} y=${Math.round(page.rect.y)} | ${options.pdfMode === 'pages' ? 'overlap 32px' : 'fit'}`,
        options.margin * unit,
        (paper.height - options.margin / 2) * unit,
      );
      const image = pageCanvas.toDataURL('image/png');
      previews.push(image);
      if (i) pdf.addPage(options.paper, options.orientation);
      pdf.addImage(image, 'PNG', 0, 0, paper.width, paper.height);
      onProgress?.(i + 1, pages.length);
      // Yield between real pages so cancellation/new settings can supersede this result.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      check(signal);
    }
    return {
      artifact: boundedArtifact(format, new Uint8Array(pdf.output('arraybuffer'))),
      previews,
      summary: summary + ` PDF ${pages.length} 页。`,
      warnings,
    };
  }
  const scale =
    Math.min(
      2,
      8192 / scene.width,
      8192 / scene.height,
      Math.sqrt(EXPORT_BUDGET.pagePixels / (scene.width * scene.height)),
    ) * 0.999;
  if (scale < 1) warnings.push('大图已按像素预算缩小；需要更清晰文字时请选择 SVG 或分页 PDF。');
  const canvas = await raster(scene.svg, scene.width, scene.height, scale, signal);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((value) => (value ? resolve(value) : reject(Error('图片编码失败。'))), `image/${format}`, 0.95),
  );
  check(signal);
  if (blob.type !== `image/${format}`) throw Error(`当前环境不支持 ${format.toUpperCase()} 编码，请选择 PNG。`);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  check(signal);
  return {
    artifact: boundedArtifact(format, bytes),
    previews: [],
    summary,
    warnings,
  };
}
/** Compatibility API; all callers use the same scope/render/page implementation. */
export async function createArtifact(
  d: MindmapDocument,
  format: Artifact['format'],
  theme: ExportTheme,
): Promise<Artifact> {
  return (await generateExport(d, format, theme, { ...defaultExportOptions(), scope: 'expanded' })).artifact;
}
