import { nativeResourceFiles, type SelectedResource } from '../services/documentResources';
import { emptyWhiteboard, validateWhiteboard, type WhiteboardDocument } from './domain';
import { parseDrawnix } from './files';
import type { WhiteboardWorkspace } from './workspace';
import { planBoardCommands, WhiteboardHandlers } from './handlers';
import type { PreparedResource } from '../domain/documentResources';

export interface BoardImportPlan { document: WhiteboardDocument; images: { item: SelectedResource; resourceId: string }[] }
export function planBoardImport(input: unknown, projectId: string | null, title: string): BoardImportPlan {
  const raw = JSON.stringify(input); if (new TextEncoder().encode(raw).length > 48 * 1024 * 1024) throw Error('import_budget');
  const data: unknown = JSON.parse(raw), images: BoardImportPlan['images'] = []; let imageBytes = 0;
  const dedupe = new Map<string, string>();
  const walk = (value: unknown, depth: number) => {
    if (depth > 64) throw Error('import_depth');
    if (Array.isArray(value)) value.forEach(v => walk(v, depth + 1));
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) {
      if (k === 'url') {
        if (typeof v !== 'string' || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]*={0,2}$/.test(v)) throw Error('resource_denied: 外部图片必须嵌入 PNG/JPEG，不自动读取 URL');
        let id = dedupe.get(v);
        if (!id) {
          if (images.length >= 16) throw Error('image_budget');
          const [header, encoded] = v.split(','); if (!encoded || encoded.length > 11200000) throw Error('image_budget');
          const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0)); imageBytes += bytes.length;
          if (bytes.length > 8 * 1024 * 1024 || imageBytes > 32 * 1024 * 1024) throw Error('image_budget');
          id = crypto.randomUUID(); const type = header!.includes('png') ? 'image/png' : 'image/jpeg';
          const file = new File([bytes], `导入图片-${images.length + 1}.${type === 'image/png' ? 'png' : 'jpg'}`, { type });
          images.push({ resourceId: id, item: { token: id, name: file.name, size: bytes.length, file } }); dedupe.set(v, id);
        }
        (value as Record<string, unknown>)[k] = `mosaicmind-resource://${id}`;
      } else walk(v, depth + 1);
    }
  }; walk(data, 0);
  const document = parseDrawnix(data, emptyWhiteboard(projectId, title)); return { document, images };
}
export async function applyBoardImport(workspace: WhiteboardWorkspace, plan: BoardImportPlan, cancelled: () => boolean = () => false) {
  validateWhiteboard(plan.document);
  // Decode/inspect every image before creating a document. Failure leaves the
  // original active draft and all original sessions untouched.
  const prepared: PreparedResource[] = [];
  for (const image of plan.images) {
    if (cancelled()) throw Error('cancelled');
    const file = await nativeResourceFiles.prepare(image.item, image.resourceId, () => undefined, cancelled);
    if (file.kind !== 'image') throw Error('invalid_image'); prepared.push(file);
  }
  if (cancelled()) throw Error('cancelled');
  const created = await workspace.create(plan.document.projectId, plan.document.title, plan.document.id, false, () => !cancelled());
  for (const file of prepared) { if (cancelled()) throw Error('cancelled: 已创建的导入副本保留在列表'); await workspace.attachPreparedResource(created.document.id, file); }
  if (cancelled()) throw Error('cancelled: 已创建的导入副本保留在列表');
  workspace.change(created.document.id, plan.document);
  if (!await workspace.save(created.document.id)) throw Error('unknown: 导入草稿已保留，请核实原保存');
  return created.document.id;
}
export async function insertPreparedImage(workspace: WhiteboardWorkspace, binding: ReturnType<WhiteboardHandlers['binding']>, file: PreparedResource, elementId = crypto.randomUUID()) {
  return insertPreparedImages(workspace, binding, [{ file, elementId }]);
}
export async function insertPreparedImages(workspace: WhiteboardWorkspace, binding: ReturnType<WhiteboardHandlers['binding']>, images: { file: PreparedResource; elementId: string }[]) {
  const handlers = new WhiteboardHandlers(workspace); handlers.assertBinding(binding);
  const commands = images.map(({ file, elementId }, n) => {
    if (file.kind !== 'image' || !file.dimensions) throw Error('invalid_image');
    const width = Math.min(400, file.dimensions.width), height = width / file.dimensions.width * file.dimensions.height, x = 60 + n * 20;
    return { kind: 'add' as const, parentId: null, element: { id: elementId, type: 'image', points: [[x, 60], [x + width, 60 + height]], url: `mosaicmind-resource://${file.storageId}` } };
  });
  // Validate the whole batch before attachments or live engine changes.
  planBoardCommands(workspace.get(binding.documentId)!.document, commands); handlers.assertBinding(binding);
  for (const { file } of images) { await workspace.attachPreparedResource(binding.documentId, file); handlers.assertBinding(binding); }
  return handlers.edit(binding, commands);
}
