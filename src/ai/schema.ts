import Ajv, { type ValidateFunction } from 'ajv';
import { z } from 'zod';

export const entityKinds = ['人物', '地点', '事件', '物品', '组织', '概念', '任务', '时间', '资料'] as const;
export type EntityKind = (typeof entityKinds)[number];
const label = z.string().trim().min(1).max(200);
export const locator = z.object({ start: z.number().int().nonnegative(), end: z.number().int().nonnegative(), page: z.number().int().positive().optional(), timestampMs: z.number().int().nonnegative().optional() }).strict();
const evidence = z.object({ id: label, text: z.string().min(1).max(4000), sourceAssetId: label, locator }).strict();
export const entity = z.object({ id: label, name: label, kind: z.enum(entityKinds), aliases: z.array(label).max(50), description: z.string().max(2000), confidence: z.number().min(0).max(1), evidenceIds: z.array(label).min(1).max(50) }).strict();
export const relation = z.object({ id: label, sourceEntityId: label, targetEntityId: label, relationType: label, confidence: z.number().min(0).max(1), evidenceText: z.string().min(1).max(4000), sourceAssetId: label, sourceLocator: locator, aiInferred: z.boolean(), userConfirmation: z.enum(['pending', 'confirmed', 'rejected', 'edited', 'undone']) }).strict();
export const duplicate = z.object({ id: label, entityIds: z.array(label).min(2).max(50), reason: z.string().min(1).max(1000), confidence: z.number().min(0).max(1), status: z.enum(['pending', 'confirmed', 'rejected', 'edited', 'undone']) }).strict();
export const summary = z.object({ summary: z.string().trim().min(1).max(10000), keywords: z.array(z.string().trim().min(1).max(100)).max(100) }).strict();
const entityStage = z.object({ entities: z.array(entity).max(500), evidence: z.array(evidence).max(1000) }).strict();
const relationStage = z.object({ relations: z.array(relation).max(1000) }).strict();
const analysis = summary.extend({ entities: z.array(entity).max(500), relations: z.array(relation).max(1000), evidence: z.array(evidence).max(1000), duplicateSuggestions: z.array(duplicate).max(1000) }).strict();
export type AnalysisEntity = z.infer<typeof entity>;
export type AnalysisRelation = z.infer<typeof relation>;
export type AnalysisEvidence = z.infer<typeof evidence>;
export type DuplicateSuggestion = z.infer<typeof duplicate>;
export type AnalysisResult = z.infer<typeof analysis>;
export type SourceLocator = z.infer<typeof locator>;
export interface SourceSegment { start: number; end: number; page?: number; timestampMs?: number; }
export type AIStage = 'summarize' | 'entities' | 'relations';
const ajv = new Ajv({ allErrors: true, strict: true });
export const stageSchemas = { summarize: z.toJSONSchema(summary, { target: 'draft-7' }), entities: z.toJSONSchema(entityStage, { target: 'draft-7' }), relations: z.toJSONSchema(relationStage, { target: 'draft-7' }) };
export const analysisJsonSchema = z.toJSONSchema(analysis, { target: 'draft-7' });
const validators = { summarize: ajv.compile<z.infer<typeof summary>>(stageSchemas.summarize), entities: ajv.compile<z.infer<typeof entityStage>>(stageSchemas.entities), relations: ajv.compile<z.infer<typeof relationStage>>(stageSchemas.relations) };
const fullValidator = ajv.compile<AnalysisResult>(analysisJsonSchema);

function parse<T>(text: string, validator: ValidateFunction<T>): T {
  if (text.length > 4_000_000) throw new Error('AI 返回超过 4 MB 限制。');
  let value: unknown;
  try { value = JSON.parse(text) as unknown; } catch { throw new Error('AI 返回不是有效 JSON。'); }
  if (!validator(value)) throw new Error(`AI JSON Schema 校验失败：${(validator.errors ?? []).slice(0,5).map(item => `${item.instancePath || '/'} ${item.message}`).join('; ')}`);
  return value;
}
export const parseSummary = (text: string) => parse(text, validators.summarize);
export const parseEntities = (text: string) => parse(text, validators.entities);
export function parseRelations(text: string) {
  const value=parse(text,validators.relations);
  if(value.relations.some(item=>item.userConfirmation!=='pending'))throw new Error('AI 不得预先确认结果。');
  return value;
}
export function parseAnalysisJson(text: string): AnalysisResult {
  const result = parse(text, fullValidator);
  if (result.relations.some(item => item.userConfirmation !== 'pending') || result.duplicateSuggestions.some(item => item.status !== 'pending')) throw new Error('AI 不得预先确认或拒绝结果。');
  return result;
}

export function locateEvidence(text: string, quote: string, sourceAssetId: string, assetId: string, position: SourceLocator, segments: SourceSegment[]): SourceLocator {
  if (sourceAssetId !== assetId || position.end <= position.start || position.end > text.length || text.slice(position.start, position.end) !== quote) throw new Error('证据文本或位置与原文不一致。');
  const segment = segments.find(item => position.start >= item.start && position.start < item.end);
  if (position.page !== undefined && position.page !== segment?.page) throw new Error('证据页码与提取结果不一致。');
  if (position.timestampMs !== undefined && position.timestampMs !== segment?.timestampMs) throw new Error('证据时间与提取结果不一致。');
  return { start: position.start, end: position.end, ...(segment?.page !== undefined ? { page: segment.page } : {}), ...(segment?.timestampMs !== undefined ? { timestampMs: segment.timestampMs } : {}) };
}
export function validateEvidence(result: AnalysisResult, text: string, assetId: string, segments: SourceSegment[]) {
  const all = [...result.entities, ...result.relations, ...result.evidence, ...result.duplicateSuggestions];
  if (new Set(all.map(item => item.id)).size !== all.length) throw new Error('AI 返回重复 ID。');
  const entities = new Set(result.entities.map(item => item.id));
  const evidenceIds = new Set(result.evidence.map(item => item.id));
  for (const item of result.evidence) item.locator = locateEvidence(text, item.text, item.sourceAssetId, assetId, item.locator, segments);
  for (const item of result.entities) if (item.evidenceIds.some(id => !evidenceIds.has(id))) throw new Error('实体引用了不存在的证据。');
  for (const item of result.relations) {
    if (!entities.has(item.sourceEntityId) || !entities.has(item.targetEntityId)) throw new Error('关系端点不存在。');
    item.sourceLocator = locateEvidence(text, item.evidenceText, item.sourceAssetId, assetId, item.sourceLocator, segments);
  }
}
