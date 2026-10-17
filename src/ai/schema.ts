import type { ValidateFunction } from 'ajv';
import { summarize, entities, relations, analysis as fullValidator } from 'virtual:mosaicmind-ai-validators';
import type { AnalysisResult, SourceLocator, SourceSegment } from './schemaDefinitions';

export * from './schemaDefinitions';

const validators = { summarize, entities, relations };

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
