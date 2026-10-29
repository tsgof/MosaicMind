import { z } from 'zod';
import { topicSchema, documentSchema } from '../mindmap/domain';
import { patchSchema } from './markdownPatch';

export const id = z.uuid();
export const project = id.nullable();
const version = z.number().int().nonnegative();
const scope = { projectId: project, noteId: id };
const session = { ...scope, sessionId: id, localVersion: version, expectedRevision: version };
const operation = { operationId: id };
export const objectRefSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('note'), id }), z.strictObject({ kind: z.literal('mindmap'), id }),
]);
const mapScope = { projectId: project, mapId: id };
const mapSession = { ...mapScope, sessionId: id, localVersion: version, expectedRevision: version };
const topicId = topicSchema.shape.id;
export const treeTopicSchema = z.strictObject({ id: topicId, parentId: topicId.nullable(),
  text: z.string().max(4096), note: z.string().max(65536).default(''), order: version.max(5000), collapsed: z.boolean().default(false) });
export const mapEditSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('add'), id: topicId, parentId: topicId, text: z.string().max(4096), note: z.string().max(65536).default('') }),
  z.strictObject({ type: z.literal('topics'), ids: z.array(topicId).min(1).max(5000), patch: z.strictObject({ text: z.string().max(4096).optional(), note: z.string().max(65536).optional(), collapsed: z.boolean().optional() }) }),
  z.strictObject({ type: z.literal('delete'), ids: z.array(topicId).min(1).max(5000), promote: z.boolean() }),
  z.strictObject({ type: z.literal('move'), ids: z.array(topicId).min(1).max(5000), parentId: topicId, index: version.max(5000) }),
  z.strictObject({ type: z.literal('document'), patch: z.strictObject({ title: z.string().min(1).max(200).optional(), layout: documentSchema.shape.layout.optional() }) }),
]);
export const capacitySchema = z.strictObject({ active: version, archived: version, metadataBytes: version, recoveryCount: version, recoveryBytes: version,
  activeLimit: z.literal(4096), recoveryLimit: z.literal(256), recoveryByteLimit: z.literal(8388608) });
export const requests = {
  operations_capacity: z.strictObject({ projectId: project }),
  operations_maintain: z.strictObject({ projectId: project }),
  documents_export_source: z.strictObject({ projectId: project, object: objectRefSchema, expectedRevision: version, ...operation }),
  notes_state: z.strictObject(scope),
  mindmaps_list: z.strictObject({ projectId: project, listVersion: version.optional(), offset: version.default(0), query: z.string().max(1024).default('') }),
  mindmaps_read: z.strictObject({ ...mapScope, source: z.enum(['saved', 'draft']), expectedRevision: version, sessionId: id.optional(), localVersion: version.optional(), offset: version.default(0), limit: z.number().int().min(1).max(128).default(128), topicIds: z.array(topicId).min(1).max(256).optional(), subtreeId: topicId.optional(), summary: z.boolean().default(false) }),
  mindmaps_open: z.strictObject({ ...mapScope, topicId: topicId.optional() }),
  mindmaps_state: z.strictObject(mapScope),
  mindmaps_create: z.strictObject({ projectId: project, ...operation, title: z.string().min(1).max(200), layout: documentSchema.shape.layout.default('bilateral'), topics: z.array(treeTopicSchema).min(1).max(5000) }),
  mindmaps_edit: z.strictObject({ ...mapSession, ...operation, commands: z.array(mapEditSchema).min(1).max(64) }),
  mindmaps_save: z.strictObject({ ...mapSession, ...operation }),
  scope_get: z.strictObject({}),
  operations_list: z.strictObject({ projectId: project, after: id.nullable().default(null) }),
  operations_retry: z.strictObject({ projectId: project, ...operation }),
  operations_cancel: z.strictObject({ projectId: project, ...operation }),
  notes_list: z.strictObject({ projectId: project, query: z.string().max(1024).default(''),
    cursor: z.strictObject({ updatedAt: z.string().max(100), id }).nullable().default(null) }),
  notes_read: z.strictObject({ ...scope, expectedRevision: version.optional(), sessionId: id.optional(), localVersion: version.optional(), source: z.enum(['saved', 'draft']), offset: version.default(0), limit: z.number().int().min(1).max(16384).default(4096) }),
  notes_open: z.strictObject(scope),
  notes_create: z.strictObject({ projectId: project, ...operation, title: z.string().max(200), source: z.string().max(65536) }),
  notes_patch: z.strictObject({ ...session, ...operation, patches: z.array(patchSchema).min(1).max(64) }),
  notes_save: z.strictObject({ ...session, ...operation }),
  notes_markdown_copy: z.strictObject({ ...session, ...operation }),
  operations_get: z.strictObject({ projectId: project, ...operation }),
} as const;
export type CommandName = keyof typeof requests;
export const errorSchema = z.strictObject({
  code: z.enum(['invalid_arguments', 'permission_denied', 'not_visible', 'session_expired', 'version_conflict',
    'ime_busy', 'app_unavailable', 'budget_exceeded', 'operation_mismatch', 'unknown', 'confirmation_required', 'failed']),
  message: z.string().max(1024), retryable: z.boolean(), next: z.enum(['correct_arguments', 'authorize', 'query_operation', 'read_state', 'open_document', 'finish_composition', 'retry', 'none']),
});
const resultEnvelope = z.strictObject({
  version: z.literal(1), correlationId: id, operationId: id.nullable(),
  state: z.enum(['queried', 'draft_applied', 'committed', 'awaiting_user', 'conflict', 'unknown', 'failed', 'cancelled']),
  object: objectRefSchema.optional(), noteId: id.nullable(), sessionId: id.nullable(), localVersion: version.nullable(), revision: version.nullable(),
  data: z.strictObject({
    capacity: capacitySchema.optional(), maintained: version.max(50).optional(),
    file: z.strictObject({ published: z.boolean(), location: z.string().max(32768), files: z.array(z.strictObject({ name: z.string(), sha256: z.string().length(64), size: version })).max(1) }).optional(),
    noteState: z.strictObject({ savedRevision: version, committedVersion: version.nullable(), composing: z.boolean(), recoveryHold: z.boolean() }).optional(),
    mapState: z.strictObject({ phase: z.enum(['saved', 'dirty', 'saving', 'unknown', 'conflict', 'error', 'recoveryHold']), savedVersion: version, composing: z.boolean(), editing: z.boolean() }).optional(),
    mapPage: z.strictObject({ header: documentSchema.omit({ topics: true, relationships: true, backgroundImage: true }), hasBackgroundImage: z.boolean(), topics: z.array(topicSchema).max(128), summaryOnly: z.boolean().optional(), total: version, nextOffset: version.nullable(), relationshipsTotal: version }).optional(),
    mapReceipt: z.strictObject({ operationId: id, requestHash: z.string().length(64), mapId: id, revision: version, localVersion: version, deletedAt: z.string().nullable(), updatedAt: z.string() }).optional(),
    nextMapOffset: version.nullable().optional(), mapListVersion: version.optional(),
    operationPhase: z.enum(['queued', 'running', 'awaiting_user', 'settled', 'recovery_required']).optional(),
    scope: z.strictObject({ profile: z.strictObject({ label: z.string().max(100), createdAt: z.string().nullable(), lastUsedAt: z.string().nullable() }).optional(), principalId: z.string().max(128), projectId: project, objects: z.union([z.literal('all'), z.array(id).max(256)]), mindmaps: z.strictObject({ objects: z.union([z.literal('all'), z.array(id).max(256)]), actions: z.array(z.enum(['read', 'draft_read', 'navigate', 'create', 'edit', 'save', 'export'])).max(7) }).optional(), actions: z.array(z.enum(['read', 'draft_read', 'navigate', 'create', 'edit', 'save', 'export'])).max(7) }).optional(),
    operations: z.array(z.strictObject({ operationId: id, state: z.string(), noteId: id.nullable(), object: objectRefSchema.optional() })).max(50).optional(),
    nextOperation: id.nullable().optional(),
    title: z.string().optional(), format: z.enum(['markdown', 'tiptap']).optional(),
    source: z.string().optional(), total: version.optional(), offset: version.optional(), nextOffset: version.nullable().optional(),
    items: z.array(z.strictObject({ id, title: z.string(), revision: version })).max(50).optional(),
    nextCursor: z.strictObject({ updatedAt: z.string(), id }).nullable().optional(),
    saveStatus: z.enum(['saved', 'dirty', 'saving', 'error']).optional(),
    receipt: z.strictObject({ operationId: id, noteId: id, revision: version }).optional(),
  }), error: errorSchema.nullable(),
});
// Keep the v1 wire envelope; discriminants now constrain runtime and discovery schemas.

const success = { error: z.null() };
const committedData = z.union([
  resultEnvelope.shape.data.pick({ receipt: true, saveStatus: true }).required({ receipt: true }),
  resultEnvelope.shape.data.pick({ mapReceipt: true }).required(),
  resultEnvelope.shape.data.pick({ file: true }).required(),
]);
export const resultSchema = z.discriminatedUnion('state', [
  resultEnvelope.extend({ state: z.literal('queried'), ...success }),
  resultEnvelope.extend({ state: z.literal('draft_applied'), operationId: id, ...success }),
  resultEnvelope.extend({ state: z.literal('committed'), operationId: id, data: committedData, ...success }),
  resultEnvelope.extend({ state: z.literal('cancelled'), ...success }),
  resultEnvelope.extend({ state: z.literal('awaiting_user'), error: errorSchema.extend({ code: z.literal('confirmation_required') }) }),
  resultEnvelope.extend({ state: z.literal('unknown'), error: errorSchema.extend({ code: z.literal('unknown') }) }),
  resultEnvelope.extend({ state: z.literal('conflict'), error: errorSchema.extend({ code: z.literal('version_conflict') }) }),
  resultEnvelope.extend({ state: z.literal('failed'), error: errorSchema }),
]).superRefine((r, ctx) => {
  if (r.state !== 'committed') return;
  const receipt = 'receipt' in r.data ? r.data.receipt : null;
  const mapReceipt = 'mapReceipt' in r.data ? r.data.mapReceipt : null;
  const file = 'file' in r.data ? r.data.file : null;
  if (receipt && (receipt.operationId !== r.operationId || receipt.noteId !== r.noteId || receipt.revision !== r.revision) ||
      mapReceipt && (mapReceipt.operationId !== r.operationId || r.object?.kind !== 'mindmap' || mapReceipt.mapId !== r.object.id || mapReceipt.revision !== r.revision) ||
      file && !file.published) ctx.addIssue({ code: 'custom', message: 'Committed receipt identity mismatch' });
});
export type ValidatedApplicationResult = z.infer<typeof resultSchema>;
/** Construction shape; all boundary output is checked against the discriminated result schema. */
export type ApplicationResult = z.infer<typeof resultEnvelope>;
export type Action = 'read' | 'draft_read' | 'navigate' | 'create' | 'edit' | 'save' | 'export';
export const actions: Record<CommandName, Action> = {
  operations_capacity: 'read', operations_maintain: 'edit', documents_export_source: 'export', notes_state: 'read', mindmaps_list: 'read', mindmaps_read: 'read', mindmaps_state: 'read', mindmaps_open: 'navigate', mindmaps_create: 'create', mindmaps_edit: 'edit', mindmaps_save: 'save',
  scope_get: 'read', operations_list: 'read', operations_retry: 'read', operations_cancel: 'edit',
  notes_list: 'read', notes_read: 'read', notes_open: 'navigate', notes_create: 'create', notes_patch: 'edit', notes_save: 'save', operations_get: 'read',
  notes_markdown_copy: 'create',
};
export const descriptions: Record<CommandName, string> = {
  operations_capacity: 'v1 查询同库全局操作容量计数和 UTF-8 逻辑字节，不披露任务身份或正文。',
  operations_maintain: 'v1 将当前主体/项目最多50个无恢复输入的终态任务转入永久身份层；保留原请求约束及完整回执，不删除或重用身份；需项目全部对象 read/edit。可重复调用。',
  documents_export_source: 'v1 导出已保存固定 revision 的 Markdown .md 或完整 .mosaicmap；独立 export 权限；返回 awaiting_user，必须在可信应用面板确认并原生选择新目标；不接受路径，不覆盖。用 operations_get 查询实际发布结果。',
  notes_state: 'v1 查询笔记当前会话、持久 revision、localVersion、committedVersion 与保存状态。',
  mindmaps_list: 'v1 授权项目独立导图，版本绑定 offset 分页；续页须携带前页 mapListVersion 为 listVersion，库发生导图修改时返回冲突并从头重读；每页最多40。',
  mindmaps_read: 'v1 固定 revision 的完整主题范围读取，UTF-8 完整响应字节预算内每页最多128主题；可选 summary/topicIds/subtreeId，nextOffset 为 null 才读完。草稿另需 sessionId/localVersion 和独立权限；不输出高级关系及背景图片二进制；relationshipsTotal/hasBackgroundImage 明示未包含部分。',
  mindmaps_state: 'v1 查询独立导图会话、localVersion、revision、草稿及保存阶段。',
  mindmaps_open: 'v1 打开独立导图并定位主题；当前草稿阻止导航时先在应用处理。',
  mindmaps_create: 'v1 幂等创建完整独立主题树并保存。topics 为带稳定 id/parentId/order 的平铺树，恰好一个 parentId=null 根，无环、深度<=128；返回原持久回执；不切换当前文档。创建须同时授予 read/create。',
  mindmaps_edit: 'v1 同版本预检全部结构化命令，通过后一次草稿修改、一次撤销。add 使用客户端稳定主题 ID；不是 committed；随后查询 state 并 save。',
  mindmaps_save: 'v1 固定快照、原 operationId 经导图保存协调器与检查点提交；只核对原回执返回 committed。',
  scope_get: 'v1 查询本连接当前有效授权范围；只返回已授权项目 ID、对象和动作，不枚举其他项目。',
  operations_list: 'v1 当前授权主体和范围的持久操作，50 项稳定 ID 分页。',
  operations_retry: 'v1 在重新授权的原范围内继续原固定任务，先核实领域回执；不更换 operationId 或 revision。',
  operations_cancel: 'v1 取消排队/待确认任务；已经进入提交的任务继续核实原结果，不声称回滚。',
  notes_list: 'v1 项目内已保存笔记列表，50 项游标分页。',
  notes_read: 'v1 读取已保存或独立授权的当前草稿；UTF-16 范围分页；起点不能切开 CRLF/代理对，页尾可缩短，完整内容以 nextOffset=null 核实；必要时 limit 至少2。旧 TipTap 暂不输出正文。',
  notes_open: 'v1 打开授权笔记；已有未保存输入时拒绝导航。',
  notes_create: 'v1 幂等创建 Markdown 笔记；返回原事务回执，不自动切换活动文档。',
  notes_patch: 'v1 对当前 Markdown 编辑器应用有原文前置条件的 UTF-16 局部补丁，单次撤销；不是持久保存。插入换行须与文档 EOL 相同。',
  notes_save: 'v1 固定会话快照经现有保存协调器持久提交，返回原操作回执；冲突不重新基线。',
  notes_markdown_copy: 'v1 请求将当前旧 TipTap 的固定草稿有损转换为新的 Markdown 副本；只在应用可信窗口确认后继续原操作，不修改原记录或编辑器。operations_get 查询原结果。',
  operations_get: 'v1 查询显式授权主体可见的原操作，支持重连/重启后核实；新连接必须经可信 UI 重新授权。',
};

const queryData = {
  scope_get: resultEnvelope.shape.data.pick({ scope: true }).required(),
  operations_capacity: resultEnvelope.shape.data.pick({ capacity: true }).required(),
  operations_maintain: resultEnvelope.shape.data.pick({ capacity: true, maintained: true }).required(),
  operations_list: resultEnvelope.shape.data.pick({ operations: true, nextOperation: true }).required(),
  mindmaps_list: resultEnvelope.shape.data.pick({ items: true, nextMapOffset: true, mapListVersion: true }),
  mindmaps_read: resultEnvelope.shape.data.pick({ mapPage: true }).required(),
  mindmaps_state: resultEnvelope.shape.data.pick({ mapState: true }),
  mindmaps_open: resultEnvelope.shape.data.pick({ mapState: true }),
  notes_state: resultEnvelope.shape.data.pick({ noteState: true, saveStatus: true }),
  notes_read: resultEnvelope.shape.data.pick({ title: true, format: true, source: true, total: true, offset: true, nextOffset: true }),
  notes_list: resultEnvelope.shape.data.pick({ items: true, nextCursor: true }).required(),
  notes_open: resultEnvelope.shape.data.pick({ saveStatus: true }),
} satisfies Partial<Record<CommandName, z.ZodType>>;
function outputFor(name: CommandName) {
  const operationResult = ['operations_get', 'operations_retry', 'operations_cancel'].includes(name);
  if (operationResult) return resultSchema;
  const query = Object.hasOwn(queryData, name);
  const noteCommit = ['notes_create', 'notes_save', 'notes_markdown_copy'].includes(name);
  const mapCommit = ['mindmaps_create', 'mindmaps_save'].includes(name);
  const fileCommit = name === 'documents_export_source';
  const draft = name === 'notes_patch' || name === 'mindmaps_edit';
  const options = resultSchema.options.filter(option => {
    const state = option.shape.state.value;
    return state === 'queried' ? query : state === 'committed' ? noteCommit || mapCommit || fileCommit : state === 'draft_applied' ? draft : true;
  }).map(option => {
    const state = option.shape.state.value;
    if (state === 'queried') return option.extend({ data: queryData[name as keyof typeof queryData] });
    if (state === 'committed') return option.extend({ data: noteCommit ? committedData.options[0] : mapCommit ? committedData.options[1] : committedData.options[2] });
    if (state === 'draft_applied') return option.extend({ data: name === 'notes_patch' ? resultEnvelope.shape.data.pick({ saveStatus: true }).required() : z.strictObject({}) });
    return option.extend({ data: resultEnvelope.shape.data.pick({ operationPhase: true }) });
  });
  return z.union(options);
}
/** Single typed discovery registry. Authorization consumes the same action metadata. */
export const commandRegistry = Object.fromEntries((Object.keys(requests) as CommandName[]).map(name => [name, {
  input: requests[name], output: outputFor(name), description: descriptions[name], action: actions[name],
  annotations: { readOnlyHint: actions[name] === 'read' && name !== 'operations_retry', destructiveHint: name === 'notes_patch' || name === 'mindmaps_edit',
    idempotentHint: actions[name] !== 'navigate' && name !== 'operations_maintain', openWorldHint: false },
}]));
