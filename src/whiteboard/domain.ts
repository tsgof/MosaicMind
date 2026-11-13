import { z } from 'zod';

export const WHITEBOARD_LIMITS = { bytes: 8 * 1024 * 1024, elements: 5000, depth: 64, points: 100000, images: 16, imageBytes: 32 * 1024 * 1024 } as const;
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json | undefined };
export interface BoardElement { [key: string]: Json | undefined; id: string; type?: string; children?: BoardElement[] }
export const boardId = z.string().uuid();
export const themeSchema = z.strictObject({ themeColorMode: z.enum(['default', 'colorful', 'soft', 'retro', 'dark', 'starry']) });
export const viewportSchema = z.strictObject({ zoom: z.number().min(0.05).max(10), origination: z.tuple([z.number().finite(), z.number().finite()]).optional() });
const envelopeSchema = z.strictObject({
  format: z.literal('mosaicmind-whiteboard'), formatVersion: z.literal(1), engine: z.literal('drawnix-0.4.0-0/plait-0.89.2'),
  id: boardId, projectId: boardId.nullable(), title: z.string().trim().min(1).max(200),
  elements: z.array(z.unknown()).max(WHITEBOARD_LIMITS.elements), viewport: viewportSchema, theme: themeSchema,
});
export interface WhiteboardDocument extends Omit<z.infer<typeof envelopeSchema>, 'elements'> { elements: BoardElement[] }
const types = new Set(['mind', 'mindmap', 'mind_child', 'geometry', 'arrow-line', 'vector-line', 'image', 'freehand', 'group', 'table', 'swimlane']);
// JSON data is extensible only within the pinned engine's data vocabulary. No DOM,
// executable HTML, arbitrary CSS or unapproved URL enters the renderer.
const keys = new Set(('id type children points angle groupId data topic text texts position source target boundId connection marker shape fill strokeColor strokeWidth strokeStyle opacity width height url image emojis name rightNodeCount manualWidth branchColor branchWidth branchShape layout isCollapsed start end fontSize fontFamily bold italic underline underlined strike strikeThrough code font-size color backgroundColor align textAlign textDecoration fontWeight fontStyle lineHeight autoSize rotate nameText contentText radius rows columns cells rowId columnId row column colspan rowspan rowSpan colSpan direction header size textHeight offset cornerRadius activeIndex hasArrow textsHeight orientation isHorizontal isVertical startPoint endPoint ratio zIndex').split(' '));
const geometryShapes = new Set('rectangle ellipse diamond roundRectangle parallelogram text triangle leftArrow trapezoid rightArrow cross star pentagon hexagon octagon pentagonArrow processArrow twoWayArrow comment roundComment cloud process decision data connector terminal manualInput preparation manualLoop merge delay storedData or summingJunction predefinedProcess offPage document multiDocument database hardDisk internalStorage noteCurlyRight noteCurlyLeft noteSquare display actor useCase container note simpleClass activityClass branchMerge port package combinedFragment class interface object component componentBox template activation deletion assembly providedInterface requiredInterface'.split(' '));
const colorKeys = new Set(['color', 'fill', 'strokeColor', 'backgroundColor', 'branchColor']);
export function validateElements(input: unknown, allowTransientLinks = false): BoardElement[] {
  if (!Array.isArray(input) || input.length > WHITEBOARD_LIMITS.elements) throw Error('invalid_document: 元素数量超限');
  const ids = new Set<string>(); let count = 0, points = 0, images = 0, values = 0;
  const walk = (value: unknown, depth: number, key = ''): void => {
    if (++values > 500000 || depth > WHITEBOARD_LIMITS.depth) throw Error('budget_exceeded: 数据深度或数量超限');
    if (value === null || value === undefined || typeof value === 'boolean') return;
    if (typeof value === 'number') { if (!Number.isFinite(value) || Math.abs(value) > 10000000) throw Error('invalid_document: 数值越界'); return; }
    if (typeof value === 'string') {
      if (value.length > 65536) throw Error('budget_exceeded: 单字段文字超限');
      if (key === 'font-size' && !/^[1-9]\d{0,2}(px|pt)?$/.test(value)) throw Error('invalid_document: 字号无效');
      if (key === 'url' && (!/^mosaicmind-resource:\/\/[a-f0-9-]{36}$/.test(value) || !boardId.safeParse(value.slice(22)).success)) throw Error('resource_denied: 图片必须经过宿主资源确认');
      if (key === 'url' && ++images > WHITEBOARD_LIMITS.images) throw Error('budget_exceeded: 最多 16 张图片');
      if (colorKeys.has(key) && !/^(#[a-fA-F0-9]{3,8}|transparent|none|white|black|rgba?\([\d.,%\s]+\))$/.test(value)) throw Error('invalid_document: 不支持的颜色');
      return;
    }
    if (Array.isArray(value)) { if (key === 'points' && (points += value.length) > WHITEBOARD_LIMITS.points) throw Error('budget_exceeded: 路径点超限'); value.forEach(v => walk(v, depth + 1)); return; }
    if (typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) throw Error('invalid_document: 仅支持 JSON');
    const obj = value as Record<string, unknown>;
    if ('id' in obj) {
      if (typeof obj.id !== 'string' || !/^[\w-]{1,128}$/.test(obj.id) || ids.has(obj.id) || ++count > WHITEBOARD_LIMITS.elements) throw Error('invalid_document: 元素 ID 重复或数量超限');
      ids.add(obj.id);
      if (obj.type !== undefined && !types.has(String(obj.type))) throw Error('invalid_document: 未支持的元素类型');
    }
    for (const [k, v] of Object.entries(obj)) {
      if (!keys.has(k)) throw Error(`invalid_document: 未支持的字段 ${k}`);
      walk(v, depth + 1, k);
    }
  };
  input.forEach(v => { if (!v || typeof v !== 'object' || !('id' in v)) throw Error('invalid_document: 顶层元素缺少 ID'); walk(v, 0); });
  const rich = (v: Json | undefined): boolean => !!v && typeof v === 'object' && !Array.isArray(v) && (typeof v.text === 'string' || Array.isArray(v.children) && v.children.length > 0 && v.children.every(x => rich(x)));
  const kinds = (list: BoardElement[], child = false) => { for (const e of list) {
    if (!e.type || !types.has(e.type) || child && e.type !== 'mind_child' || !child && e.type === 'mind_child') throw Error('invalid_document: 元素类型/层级无效');
    if (!e.type.startsWith('mind') && e.children !== undefined) throw Error('invalid_document: 此元素不支持子主题');
    if (e.type === 'group') continue;
    if (e.type.startsWith('mind')) {
      const data = e.data;
      if (!data || typeof data !== 'object' || Array.isArray(data) || !rich(data.topic) || !Array.isArray(e.children)) throw Error('invalid_document: 主题数据无效');
      if (e.layout !== undefined && !['right', 'left', 'standard', 'upward', 'downward', 'right-bottom-indented', 'right-top-indented', 'left-top-indented', 'left-bottom-indented'].includes(String(e.layout))) throw Error('invalid_document: 主题布局无效');
      if (e.shape !== undefined && !['round-rectangle', 'underline'].includes(String(e.shape))) throw Error('invalid_document: 主题形状无效');
      kinds(e.children, true);
      if (child) continue;
    }
    const points = e.points;
    if (!Array.isArray(points) || !points.every(p => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number')) || points.length < (e.type.startsWith('mind') ? 1 : 2) || (['geometry', 'image', 'table', 'swimlane'].includes(e.type) && points.length !== 2)) throw Error('invalid_document: 元素坐标无效');
    if (e.type === 'geometry' && (typeof e.shape !== 'string' || !geometryShapes.has(e.shape))) throw Error('invalid_document: 形状无效');
    if (e.type === 'image' && typeof e.url !== 'string') throw Error('invalid_document: 图片资源缺失');
    if (e.type === 'freehand' && !['feltTipPen', 'nibPen', 'artisticBrush', 'markerHighlight'].includes(String(e.shape))) throw Error('invalid_document: 画笔无效');
    if (e.type === 'vector-line' && !['straight', 'curve'].includes(String(e.shape))) throw Error('invalid_document: 路径形状无效');
    if (e.text !== undefined && !rich(e.text)) throw Error('invalid_document: 文字结构无效');
    if (e.type === 'table' && (!Array.isArray(e.rows) || !Array.isArray(e.columns) || !Array.isArray(e.cells))) throw Error('invalid_document: 表格数据无效');
    if (e.type === 'arrow-line') {
      if (!['straight', 'curve', 'elbow'].includes(String(e.shape)) || !Array.isArray(e.texts)) throw Error('invalid_document: 连线数据无效');
      for (const key of ['source', 'target']) {
        const end = e[key];
        if (!end || typeof end !== 'object' || Array.isArray(end) || !['none', 'arrow', 'open-triangle', 'solid-triangle', 'sharp-arrow', 'one-side-up', 'one-side-down', 'hollow-triangle', 'single-slash'].includes(String(end.marker))) throw Error('invalid_document: 连线端点无效');
        if (end.boundId !== undefined && (typeof end.boundId !== 'string' || !Array.isArray(end.connection) || end.connection.length !== 2 || end.connection.some(n => typeof n !== 'number' || n < 0 || n > 1))) throw Error('invalid_document: 连线绑定需要有效连接位置');
      }
    }
  } }; kinds(input as BoardElement[]);
  // Link endpoints are stable IDs, never object indexes.
  const topLevel = new Map((input as BoardElement[]).map(e => [e.id, e]));
  const links = (list: BoardElement[]) => { for (const e of list) {
    for (const k of ['source', 'target']) { const endpoint = e[k]; if (endpoint && typeof endpoint === 'object' && !Array.isArray(endpoint) && typeof endpoint.boundId === 'string') {
      const bound = topLevel.get(endpoint.boundId);
      if (!bound || !['geometry', 'image', 'table', 'swimlane'].includes(String(bound.type))) throw Error('invalid_document: 连线须绑定顶层形状或图片');
    } }
    if (e.children) links(e.children);
  } }; if (!allowTransientLinks) links(input as BoardElement[]);
  return input as BoardElement[];
}
export function validateWhiteboard(input: unknown, allowTransientLinks = false): WhiteboardDocument {
  const result = envelopeSchema.parse(input);
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > WHITEBOARD_LIMITS.bytes) throw Error('budget_exceeded: 白板超过 8 MiB');
  return { ...result, elements: validateElements(result.elements, allowTransientLinks) };
}
export const whiteboardSchema = z.unknown().transform(input => validateWhiteboard(input));
export function emptyWhiteboard(projectId: string | null, title = '未命名白板', id: string = crypto.randomUUID()): WhiteboardDocument {
  return { format: 'mosaicmind-whiteboard', formatVersion: 1, engine: 'drawnix-0.4.0-0/plait-0.89.2', id, projectId, title, elements: [], viewport: { zoom: 1 }, theme: { themeColorMode: 'default' } };
}
export function elementEntries(elements: BoardElement[]): BoardElement[] {
  const result: BoardElement[] = []; const walk = (list: BoardElement[]) => { for (const e of list) { result.push(e); if (e.children) walk(e.children); } }; walk(elements); return result;
}
export function resourceIds(document: WhiteboardDocument): string[] {
  const found = new Set<string>(); const walk = (v: unknown) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k === 'url' && typeof x === 'string') found.add(x.slice(22)); else walk(x); } }; walk(document.elements); return [...found];
}
