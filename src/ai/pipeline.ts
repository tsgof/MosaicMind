import type { Asset } from '../domain/library';
import { extractMaterial, type ExtractionInput, type ExtractionProvider } from './extraction';
import { parseEntities, parseRelations, parseSummary, validateEvidence, type AnalysisResult, type AIStage } from './schema';
import { makeItems, namespaceResult, suggestDuplicateEntities, type AnalysisRun, type ExistingEntity } from './review';
export { suggestDuplicateEntities } from './review';

export type PipelineStage = 'extract' | AIStage | 'evidence' | 'duplicates' | 'preview';
export interface ProgressEvent { stage: PipelineStage; completed: number; total: number; message: string; status: 'running' | 'completed' | 'failed'; units?: { done:number; total:number }; }
export interface StructuredRequest { stage: AIStage; assetId: string; text: string; entities: AnalysisResult['entities']; signal: AbortSignal; }
export interface StructuredProvider { analyze(input: StructuredRequest): Promise<{ json: string; model: string }>; }
export interface AnalysisStore { save(run:AnalysisRun):Promise<AnalysisRun>; listEntities(projectId:string|null,excludeRun?:string):Promise<ExistingEntity[]>; }
export const stageLabels:Record<PipelineStage,string>={extract:'文本提取 / OCR / 语音转写',summarize:'摘要和关键词',entities:'实体提取',relations:'关系提取',evidence:'证据定位',duplicates:'重复检测',preview:'结果预览'};
const stages:PipelineStage[]=['extract','summarize','entities','relations','evidence','duplicates','preview'];

export async function bounded<T>(operation:(signal:AbortSignal)=>Promise<T>,timeoutMs:number,signal?:AbortSignal):Promise<T> {
  if(signal?.aborted) throw new Error('已取消分析。');
  const controller=new AbortController(); let timer:ReturnType<typeof setTimeout>|undefined; let cancel:(()=>void)|undefined;
  const limit=new Promise<never>((_,reject)=>{
    timer=setTimeout(()=>{controller.abort();reject(new Error('AI 处理超时，请重试。'));},timeoutMs);
    cancel=()=>{controller.abort();reject(new Error('已取消分析。'));}; signal?.addEventListener('abort',cancel,{once:true});
  });
  try { return await Promise.race([Promise.resolve().then(()=>operation(controller.signal)),limit]); }
  finally {if(timer)clearTimeout(timer);if(cancel)signal?.removeEventListener('abort',cancel);}
}

export async function runMaterialAnalysis(input:{asset:Asset;read:()=>Promise<ExtractionInput>;provider:StructuredProvider;extractionProvider?:ExtractionProvider;store:AnalysisStore;signal?:AbortSignal;timeoutMs?:number;onProgress?:(event:ProgressEvent)=>void}):Promise<AnalysisRun> {
  let run:AnalysisRun={id:crypto.randomUUID(),assetId:input.asset.id,assetHash:input.asset.sha256,projectId:input.asset.projectId,sourceName:input.asset.originalFileName,text:'',segments:[],result:{summary:'',keywords:[],entities:[],relations:[],evidence:[],duplicateSuggestions:[]},items:[],status:'processing',error:null,failedStage:null,revision:0,createdAt:new Date().toISOString()};
  let stage:PipelineStage='extract';let completed=0;const timeout=input.timeoutMs??60_000;
  const report=(status:ProgressEvent['status'],units?:ProgressEvent['units'])=>input.onProgress?.({stage,completed,total:stages.length,message:stageLabels[stage],status,...(units?{units}:{})});
  run=await input.store.save(run);
  const checkpoint=async()=>{run=await input.store.save(run);};
  try {
    report('running');
    const extraction=await bounded(async signal=>extractMaterial(await input.read(),input.extractionProvider,signal,(done,total)=>report('running',{done,total})),timeout,input.signal);
    run.text=extraction.text;run.segments=extraction.segments;completed++;report('completed');await checkpoint();
    for(const aiStage of ['summarize','entities','relations'] as const){
      stage=aiStage;report('running');
      const output=await bounded(signal=>input.provider.analyze({stage:aiStage,assetId:run.assetId,text:run.text,entities:run.result.entities,signal}),timeout,input.signal);
      const candidate=structuredClone(run.result);
      if(aiStage==='summarize')Object.assign(candidate,parseSummary(output.json));
      if(aiStage==='entities')Object.assign(candidate,parseEntities(output.json));
      if(aiStage==='relations')Object.assign(candidate,parseRelations(output.json));
      validateEvidence(candidate,run.text,run.assetId,run.segments);
      run.result=candidate;completed++;report('completed');await checkpoint();
    }
    stage='evidence';report('running');validateEvidence(run.result,run.text,run.assetId,run.segments);completed++;report('completed');
    stage='duplicates';report('running');run.result=namespaceResult(run.result);run.result.duplicateSuggestions=suggestDuplicateEntities(run.result.entities,await input.store.listEntities(run.projectId,run.id));completed++;report('completed');
    stage='preview';report('running');run.items=makeItems(run.result);run.status='needs_review';await checkpoint();completed++;report('completed');return run;
  }catch(error){
    const message=error instanceof Error?error.message:'分析失败';
    run.error=message;run.failedStage=stage;run.status=run.result.summary?'partial':'failed';
    if(stage!=='preview'&&stage!=='duplicates')run.result=namespaceResult(run.result);
    run.items=makeItems(run.result);await checkpoint();report('failed');return run;
  }
}
