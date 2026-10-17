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
export const entityStage = z.object({ entities: z.array(entity).max(500), evidence: z.array(evidence).max(1000) }).strict();
export const relationStage = z.object({ relations: z.array(relation).max(1000) }).strict();
export const analysis = summary.extend({ entities: z.array(entity).max(500), relations: z.array(relation).max(1000), evidence: z.array(evidence).max(1000), duplicateSuggestions: z.array(duplicate).max(1000) }).strict();
export type AnalysisEntity = z.infer<typeof entity>;
export type AnalysisRelation = z.infer<typeof relation>;
export type AnalysisEvidence = z.infer<typeof evidence>;
export type DuplicateSuggestion = z.infer<typeof duplicate>;
export type AnalysisResult = z.infer<typeof analysis>;
export type SourceLocator = z.infer<typeof locator>;
export interface SourceSegment { start: number; end: number; page?: number; timestampMs?: number; }
export type AIStage = 'summarize' | 'entities' | 'relations';
export const stageSchemas = { summarize: z.toJSONSchema(summary, { target: 'draft-7' }), entities: z.toJSONSchema(entityStage, { target: 'draft-7' }), relations: z.toJSONSchema(relationStage, { target: 'draft-7' }) };
export const analysisJsonSchema = z.toJSONSchema(analysis, { target: 'draft-7' });

export const ocr = z.object({ text: z.string().min(1).max(100000) }).strict();
export const ocrJsonSchema = z.toJSONSchema(ocr, { target: 'draft-7' });
export type SummaryResult = z.infer<typeof summary>;
export type EntityStageResult = z.infer<typeof entityStage>;
export type RelationStageResult = z.infer<typeof relationStage>;
export type OcrResult = z.infer<typeof ocr>;
