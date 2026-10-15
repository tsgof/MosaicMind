import { z } from 'zod';
import { buildProjection, reviewRun, type AnalysisRun, type ExistingEntity } from '../ai/review';
import type { SqlClient } from './sqliteNoteRepository';
import type { AnalysisRelation, SourceLocator } from '../ai/schema';

const runRow = z.object({ state_json: z.string() });
const receipt = z.object({ request_json: z.string(), result_json: z.string() });
const entityRow = z.object({ id: z.string(), name: z.string(), kind: z.string(), aliases_json: z.string(), description: z.string().nullable() });
const relationRow = z.object({ id: z.string(), source_entity_id: z.string(), target_entity_id: z.string(), kind: z.string(), confidence: z.number(), evidence_text: z.string(), source_asset_id: z.string(), source_locator: z.string(), ai_inferred: z.number(), ai_run_id: z.string() });
export interface GraphRelation extends AnalysisRelation { runId: string; }
export class AIRepository {
  constructor(private readonly db: SqlClient) {}
  async getRun(id: string): Promise<AnalysisRun> {
    const rows = await this.db.select<unknown[]>('SELECT state_json FROM ai_analysis_runs WHERE id=$1',[id]);
    if (!rows[0]) throw new Error('分析记录不存在。');
    return JSON.parse(runRow.parse(rows[0]).state_json) as AnalysisRun;
  }
  async listRuns(assetId?: string): Promise<AnalysisRun[]> {
    const rows = await this.db.select<unknown[]>('SELECT r.state_json FROM ai_analysis_runs r JOIN asset_records a ON a.id=r.asset_id WHERE a.deleted_at IS NULL AND ($1 IS NULL OR r.asset_id=$1) ORDER BY r.created_at DESC,r.id',[assetId ?? null]);
    return rows.map(row=>JSON.parse(runRow.parse(row).state_json) as AnalysisRun);
  }
  async listEntities(projectId: string | null, excludeRun?: string): Promise<ExistingEntity[]> {
    const rows = await this.db.select<unknown[]>('SELECT id,name,kind,aliases_json,description FROM entities WHERE deleted_at IS NULL AND project_id IS $1 AND (ai_run_id IS NULL OR ai_run_id IS NOT $2)',[projectId,excludeRun ?? null]);
    return rows.map(value=>{ const row=entityRow.parse(value); return { id:row.id,name:row.name,kind:row.kind,aliases:z.array(z.string()).parse(JSON.parse(row.aliases_json)),description:row.description }; });
  }
  async save(run: AnalysisRun, operationId=crypto.randomUUID()): Promise<AnalysisRun> {
    z.string().uuid().parse(run.id); z.string().uuid().parse(operationId);
    const existing = await this.listEntities(run.projectId,run.id);
    const next = { ...run, revision:run.revision+1 };
    const request=JSON.stringify({ expectedRevision:run.revision,state:next,projection:buildProjection(run,existing) });
    try {
      await this.db.execute('INSERT INTO ai_operations(operation_id,request_json) VALUES($1,$2) ON CONFLICT(operation_id) DO NOTHING',[operationId,request]);
    } catch (error) {
      if (String(error).includes('ai_revision_conflict')) throw new Error('审核结果已在其他位置修改，请刷新后重试。',{cause:error});
      if (String(error).includes('ai_entity_in_use')) throw new Error('该实体被其他分析的已确认关系引用，请先撤销相关关系。',{cause:error});
      if (String(error).includes('ai_asset_changed')) throw new Error('来源素材已变化或被删除，请重新分析。',{cause:error});
      throw error;
    }
    const rows=await this.db.select<unknown[]>('SELECT request_json,result_json FROM ai_operations WHERE operation_id=$1',[operationId]);
    const result=receipt.parse(rows[0]); if(result.request_json!==request) throw new Error('重试内容与原操作不一致。');
    return JSON.parse(result.result_json) as AnalysisRun;
  }
  async review(run: AnalysisRun, ids: string[], action:'confirm'|'reject'|'undo'|'edit', edited?:unknown, operationId=crypto.randomUUID()):Promise<AnalysisRun> {
    return this.save(reviewRun(run,ids,action,edited),operationId);
  }
  async graph(): Promise<{ entities:ExistingEntity[]; relations:GraphRelation[] }> {
    const nodes = await this.db.select<unknown[]>('SELECT e.id,e.name,e.kind,e.aliases_json,e.description FROM entities e WHERE e.deleted_at IS NULL');
    const edges = await this.db.select<unknown[]>("SELECT r.* FROM relations r JOIN entities s ON s.id=r.source_entity_id JOIN entities t ON t.id=r.target_entity_id JOIN asset_records a ON a.id=r.source_asset_id WHERE r.deleted_at IS NULL AND s.deleted_at IS NULL AND t.deleted_at IS NULL AND a.deleted_at IS NULL AND r.user_confirmation='confirmed'");
    return {entities:nodes.map(value=>{const row=entityRow.parse(value);return {...row,aliases:z.array(z.string()).parse(JSON.parse(row.aliases_json))};}),relations:edges.map(value=>{const row=relationRow.parse(value);return {id:row.id,sourceEntityId:row.source_entity_id,targetEntityId:row.target_entity_id,relationType:row.kind,confidence:row.confidence,evidenceText:row.evidence_text,sourceAssetId:row.source_asset_id,sourceLocator:JSON.parse(row.source_locator) as SourceLocator,aiInferred:!!row.ai_inferred,userConfirmation:'confirmed' as const,runId:row.ai_run_id};})};
  }
  async search(query:string):Promise<{id:string;type:string;objectId:string;content:string;runId:string}[]> {
    if(!query.trim()) return [];
    const rows=await this.db.select<unknown[]>("SELECT i.* FROM search_index i JOIN ai_analysis_runs r ON r.id=i.run_id JOIN asset_records a ON a.id=r.asset_id WHERE a.deleted_at IS NULL AND instr(lower(i.content),lower($1))>0 ORDER BY i.updated_at DESC LIMIT 100",[query.trim()]);
    return rows.map(value=>{const row=z.object({id:z.string(),object_type:z.string(),object_id:z.string(),content:z.string(),run_id:z.string()}).parse(value);return{id:row.id,type:row.object_type,objectId:row.object_id,content:row.content,runId:row.run_id};});
  }
  async recoverInterrupted():Promise<void> {
    for(const run of (await this.listRuns()).filter(item=>item.status==='processing')) await this.save({...run,status:run.result.summary?'partial':'failed',error:'上次处理被中断，请重新分析。',failedStage:'interrupted'});
  }
}
