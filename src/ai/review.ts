import { entity, relation, duplicate, summary, validateEvidence } from './schema';
import type { AnalysisEntity, AnalysisRelation, AnalysisResult, DuplicateSuggestion, SourceLocator, SourceSegment } from './schema';

export type ReviewStatus = 'pending' | 'confirmed' | 'rejected' | 'edited' | 'undone';
export interface ReviewItem { id: string; type: 'summary' | 'entity' | 'relation' | 'merge'; payload: AnalysisEntity | AnalysisRelation | DuplicateSuggestion | { summary: string; keywords: string[] }; status: ReviewStatus; }
export interface AnalysisRun { id: string; assetId: string; assetHash: string; projectId: string | null; sourceName: string; text: string; segments: SourceSegment[]; result: AnalysisResult; items: ReviewItem[]; status: 'processing' | 'needs_review' | 'partial' | 'failed' | 'completed'; error: string | null; failedStage: string | null; revision: number; createdAt: string; }
export interface ExistingEntity { id: string; name: string; kind: string; aliases: string[]; description: string | null; }
export interface Projection { entities: { id: string; name: string; kind: string; aliases: string[]; description: string }[]; relations: (AnalysisRelation & { userStatus: 'confirmed'; runId: string })[]; evidence: { id: string; sourceId: string; quote: string; locator: SourceLocator }[]; search: { id: string; type: string; objectId: string; content: string }[]; }

export function makeItems(result: AnalysisResult): ReviewItem[] {
  return [
    ...(result.summary ? [{ id: crypto.randomUUID(), type: 'summary' as const, payload: { summary: result.summary, keywords: result.keywords }, status: 'pending' as const }] : []),
    ...result.entities.map(payload => ({ id: payload.id, type: 'entity' as const, payload, status: 'pending' as const })),
    ...result.relations.map(payload => ({ id: payload.id, type: 'relation' as const, payload, status: 'pending' as const })),
    ...result.duplicateSuggestions.map(payload => ({ id: payload.id, type: 'merge' as const, payload, status: 'pending' as const })),
  ];
}
export function namespaceResult(result: AnalysisResult): AnalysisResult {
  const ids = new Map([...result.entities, ...result.relations, ...result.evidence, ...result.duplicateSuggestions].map(item => [item.id, crypto.randomUUID()]));
  return { ...result,
    entities: result.entities.map(item => ({ ...item, id: ids.get(item.id)!, evidenceIds: item.evidenceIds.map(id => ids.get(id)!), })),
    evidence: result.evidence.map(item => ({ ...item, id: ids.get(item.id)! })),
    relations: result.relations.map(item => ({ ...item, id: ids.get(item.id)!, sourceEntityId: ids.get(item.sourceEntityId)!, targetEntityId: ids.get(item.targetEntityId)!, userConfirmation: 'pending' })),
    duplicateSuggestions: [],
  };
}
const normal = (text: string) => text.normalize('NFKC').replace(/\s+/g, '').toLocaleLowerCase();
export function suggestDuplicateEntities(entities: readonly AnalysisEntity[], existing: readonly ExistingEntity[] = []): DuplicateSuggestion[] {
  const candidates = [...entities, ...existing]; const suggestions: DuplicateSuggestion[] = [];
  for (let i = 0; i < entities.length; i++) {
    const left = entities[i]!;
    for (const right of candidates.slice(i+1)) {
      if (left.id === right.id) continue;
      const names = new Set([left.name, ...left.aliases].map(normal));
      const exact = [right.name, ...right.aliases].some(name => names.has(normal(name)));
      const a = normal(left.description); const b = normal(right.description ?? '');
      const grams = (value: string) => new Set(Array.from({ length: Math.max(0, value.length - 1) }, (_, j) => value.slice(j,j+2)));
      const ga = grams(a); const gb = grams(b); const overlap = [...ga].filter(value => gb.has(value)).length;
      const similarity = ga.size && gb.size ? 2*overlap/(ga.size+gb.size) : 0;
      if (exact || (left.kind === '概念' && right.kind === '概念' && similarity >= 0.7 && a.length >= 6 && b.length >= 6)) suggestions.push({ id: crypto.randomUUID(), entityIds: [left.id, right.id], reason: exact ? `同名或别名“${left.name} / ${right.name}”；请核对是否同一实体` : '概念描述相似；请核对是否重复概念', confidence: exact ? 0.85 : similarity, status: 'pending' });
    }
  }
  return suggestions;
}
const accepted = (item: ReviewItem) => item.status === 'confirmed';
export function reviewRun(run: AnalysisRun, ids: string[], action: 'confirm' | 'reject' | 'undo' | 'edit', edited?: unknown): AnalysisRun {
  if (run.status === 'processing') throw new Error('分析尚未完成。');
  if (!ids.length || new Set(ids).size !== ids.length || ids.some(id => !run.items.some(item => item.id === id))) throw new Error('审核选择无效。');
  const next = structuredClone(run);
  for (const item of next.items.filter(item => ids.includes(item.id))) {
    if (action === 'edit') {
      if (ids.length !== 1) throw new Error('每次只能编辑一条。');
      const schema = item.type === 'entity' ? entity : item.type === 'relation' ? relation : item.type === 'merge' ? duplicate : summary;
      const parsed = schema.parse(edited);
      if ('id' in parsed && parsed.id !== item.id) throw new Error('编辑不能修改 ID。');
      item.payload = parsed; item.status = 'edited';
      if (item.type === 'relation') (item.payload as AnalysisRelation).userConfirmation = 'edited';
      if (item.type === 'merge') (item.payload as DuplicateSuggestion).status = 'edited';
    } else {
      item.status = action === 'confirm' ? 'confirmed' : action === 'reject' ? 'rejected' : 'undone';
      if (item.type === 'relation') (item.payload as AnalysisRelation).userConfirmation = item.status;
      if (item.type === 'merge') (item.payload as DuplicateSuggestion).status = item.status;
    }
  }
  const entityItems = next.items.filter(item => item.type === 'entity');
  const activeEntities = new Set(entityItems.filter(accepted).map(item => item.id));
  for (const item of next.items.filter(item => item.type === 'relation')) {
    const data = item.payload as AnalysisRelation;
    if (accepted(item) && (!activeEntities.has(data.sourceEntityId) || !activeEntities.has(data.targetEntityId))) {
      if (action === 'confirm' && ids.includes(item.id)) throw new Error('确认关系前，请确认起点和终点实体；可一起批量确认。');
      item.status = 'undone';
      data.userConfirmation = 'undone';
    }
  }
  for (const item of next.items.filter(item=>item.type==='merge' && accepted(item))) {
    const data=item.payload as DuplicateSuggestion;
    if(data.entityIds.some(id=>entityItems.some(value=>value.id===id)&&!activeEntities.has(id))){
      if(action==='confirm' && ids.includes(item.id))throw new Error('合并前请确认相关实体。');
      item.status='undone';data.status='undone';
    }
  }
  next.result.entities = entityItems.map(item => item.payload as AnalysisEntity);
  next.result.relations = next.items.filter(item => item.type === 'relation').map(item => item.payload as AnalysisRelation);
  next.result.duplicateSuggestions = next.items.filter(item => item.type === 'merge').map(item => item.payload as DuplicateSuggestion);
  const summaryItem = next.items.find(item => item.type === 'summary'); if (summaryItem) Object.assign(next.result, summaryItem.payload);
  validateEvidence(next.result, next.text, next.assetId, next.segments);
  next.status = next.items.every(item => ['confirmed','rejected'].includes(item.status)) ? 'completed' : next.failedStage ? 'partial' : 'needs_review';
  return next;
}

export function buildProjection(run: AnalysisRun, existing: ExistingEntity[]): Projection {
  const projection: Projection = { entities: [], relations: [], evidence: [], search: [] };
  const entities = run.items.filter(item => item.type === 'entity' && accepted(item)).map(item => item.payload as AnalysisEntity);
  const ownIds = new Set(run.result.entities.map(item => item.id));
  const available = new Set([...entities, ...existing].map(item => item.id));
  const mappings = new Map<string,string>();
  const resolve = (id: string): string => { const seen = new Set<string>(); while (mappings.has(id)) { if (seen.has(id)) throw new Error('合并建议形成循环。'); seen.add(id); id = mappings.get(id)!; } return id; };
  for (const item of run.items.filter(item => item.type === 'merge' && accepted(item))) {
    const [source, target, ...rest] = (item.payload as DuplicateSuggestion).entityIds;
    if (!source || !target || rest.length || !ownIds.has(source) || !available.has(source) || !available.has(target)) throw new Error('合并需要两个已确认且有效的实体。');
    if (mappings.has(source)) throw new Error('一个实体只能确认一条合并建议。');
    mappings.set(source, target); resolve(source);
  }
  for (const data of entities) {
    const id = resolve(data.id);
    if (id === data.id) projection.entities.push({ ...data });
    projection.search.push({ id: data.id, type: 'entity', objectId: id, content: [data.name,...data.aliases,data.description].join(' ') });
    for (const evidenceId of data.evidenceIds) { const item = run.result.evidence.find(value => value.id === evidenceId)!; projection.evidence.push({ id: `${data.id}:${item.id}`, sourceId: id, quote: item.text, locator: item.locator }); }
  }
  for(const data of entities){const target=projection.entities.find(item=>item.id===resolve(data.id));if(target&&target.id!==data.id)target.aliases=[...new Set([...target.aliases,data.name,...data.aliases])];}
  for (const item of run.items.filter(value => value.type === 'relation' && accepted(value))) {
    const data = item.payload as AnalysisRelation;
    projection.relations.push({ ...data, sourceEntityId: resolve(data.sourceEntityId), targetEntityId: resolve(data.targetEntityId), userConfirmation: 'confirmed', userStatus: 'confirmed', runId: run.id });
    projection.evidence.push({ id: data.id, sourceId: data.id, quote: data.evidenceText, locator: data.sourceLocator });
    projection.search.push({ id: data.id, type: 'relation', objectId: data.id, content: `${data.relationType} ${data.evidenceText}` });
  }
  for (const item of run.items.filter(value => value.type === 'summary' && accepted(value))) {
    const data = item.payload as { summary: string; keywords: string[] };
    projection.search.push({ id: item.id, type: 'asset', objectId: run.assetId, content: `${run.sourceName} ${data.summary} ${data.keywords.join(' ')}` });
  }
  return projection;
}
