import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { TauriCredentialStore } from './providers/credentials';
import { OpenAICompatibleProvider } from './providers/openAiCompatible';
import { StructuredJsonProvider } from './ai/providerAdapter';
import { runMaterialAnalysis, type ProgressEvent } from './ai/pipeline';
import type { AnalysisRun, ReviewItem } from './ai/review';
import type { AnalysisEntity, AnalysisRelation, DuplicateSuggestion, SourceLocator } from './ai/schema';
import { readStoredAsset } from './services/assetStorage';
import type { Asset } from './domain/library';
import type { AIRepository, GraphRelation } from './repositories/aiRepository';

const configSchema=z.object({baseUrl:z.string().url().refine(value=>value.startsWith('https://')||/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(value),'需要 HTTPS 或本机服务 URL'),model:z.string().trim().min(1),vision:z.string(),audio:z.string()});
type Config=z.infer<typeof configSchema>;
const credentials=new TauriCredentialStore();
function initialConfig():Config {try{return configSchema.parse(JSON.parse(localStorage.getItem('mosaicmind-analysis-provider')??'null'));}catch{return{baseUrl:'https://api.openai.com/v1',model:'',vision:'',audio:''};}}

export function AnalysisReviewPanel({repository,assets,mode='review',query='',offline=false,onChanged}:{repository:AIRepository;assets:Asset[];mode?:'review'|'graph';query?:string;offline?:boolean;onChanged?:()=>void}){
  const [runs,setRuns]=useState<AnalysisRun[]>([]);const [activeId,setActiveId]=useState<string>('');
  const [assetId,setAssetId]=useState('');const [config,setConfig]=useState(initialConfig);const [key,setKey]=useState('');
  const [confirmedUpload,setConfirmedUpload]=useState(false);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
  const [events,setEvents]=useState<ProgressEvent[]>([]);const [selection,setSelection]=useState<string[]>([]);
  const [editor,setEditor]=useState<{id:string;text:string}|null>(null);const [source,setSource]=useState<{run:AnalysisRun;position:SourceLocator}|null>(null);
  const [graph,setGraph]=useState<Awaited<ReturnType<AIRepository['graph']>>>({entities:[],relations:[]});
  const [hits,setHits]=useState<Awaited<ReturnType<AIRepository['search']>>>([]);
  const controller=useRef<AbortController|null>(null);const evidenceRef=useRef<HTMLElement>(null);
  const refresh=useCallback(async()=>{const records=await repository.listRuns();setRuns(records);setGraph(await repository.graph());onChanged?.();},[repository,onChanged]);
  useEffect(()=>{let alive=true;void refresh().catch(error=>{if(alive)setMessage(error instanceof Error?error.message:'无法读取分析记录');});return()=>{alive=false;controller.current?.abort();};},[refresh]);
  useEffect(()=>{let alive=true;void repository.search(query).then(value=>{if(alive)setHits(value);}).catch(()=>{if(alive)setMessage('搜索索引暂时无法读取。');});return()=>{alive=false;};},[repository,query,runs]);
  useEffect(()=>{if(source)evidenceRef.current?.focus();},[source]);
  const asset=assets.find(item=>item.id===(assetId||assets[0]?.id));const run=runs.find(item=>item.id===activeId)??runs[0];
  const showError=(error:unknown)=>setMessage(error instanceof Error?error.message:'操作失败，请重试。');
  const analyze=async()=>{
    if(!asset)return;
    setBusy(true);setMessage('');setEvents([]);controller.current=new AbortController();
    try{
      const parsed=configSchema.parse(config);if(!confirmedUpload)throw new Error('请确认本次素材上传范围。');if(offline)throw new Error('请关闭离线模式后分析。');
      localStorage.setItem('mosaicmind-analysis-provider',JSON.stringify(parsed));if(key.trim()){await credentials.set('material-analysis',key.trim());setKey('');}
      const provider=new OpenAICompatibleProvider({id:'material-analysis',name:'素材理解 Provider',baseUrl:parsed.baseUrl,timeoutMs:60_000,models:[{id:parsed.model,capabilities:['chat']},...(parsed.vision?[{id:parsed.vision,capabilities:['image' as const]}]:[]),...(parsed.audio?[{id:parsed.audio,capabilities:['audio' as const]}]:[])]},credentials);
      const adapter=new StructuredJsonProvider(provider,{privacy:{projectId:asset.projectId??'local',materialSummary:asset.originalFileName,materialCount:1,materialBytes:asset.sizeBytes,userConfirmed:true}},parsed.model,parsed.vision||undefined,parsed.audio||undefined);
      const result=await runMaterialAnalysis({asset,read:async()=>({assetId:asset.id,kind:asset.kind,mimeType:asset.mimeType,fileName:asset.originalFileName,...(asset.kind==='url'?{text:asset.source}:{bytes:await readStoredAsset(asset.source)})}),provider:adapter,extractionProvider:adapter,store:repository,signal:controller.current.signal,onProgress:event=>setEvents(previous=>[...previous.filter(item=>item.stage!==event.stage),event])});
      setActiveId(result.id);setMessage(result.error??'分析完成，请逐项审核。');setSelection([]);setConfirmedUpload(false);await refresh();
    }catch(error){showError(error);}finally{setBusy(false);controller.current=null;}
  };
  const review=async(ids:string[],action:'confirm'|'reject'|'undo'|'edit',edited?:unknown)=>{
    if(!run)return;setBusy(true);setMessage('');
    try{const result=await repository.review(run,ids,action,edited);setActiveId(result.id);setSelection([]);setEditor(null);await refresh();setMessage(action==='edit'?'编辑已保存，请再次确认。':'审核状态、图谱与搜索索引已更新。');}
    catch(error){showError(error);}finally{setBusy(false);}
  };
  const jump=async(edge:GraphRelation|AnalysisRelation,targetRun=run)=>{try{const record='runId' in edge?await repository.getRun(edge.runId):targetRun;if(!record)throw new Error('来源记录不存在。');setSource({run:record,position:edge.sourceLocator});}catch(error){showError(error);}};
  const name=(id:string)=>run?.result.entities.find(item=>item.id===id)?.name??graph.entities.find(item=>item.id===id)?.name??id;
  const payload=(item:ReviewItem)=>{
    if(item.type==='summary'){const data=item.payload as {summary:string;keywords:string[]};return <><strong>摘要与关键词</strong><p>{data.summary}</p><small>{data.keywords.join(' · ')}</small></>;}
    if(item.type==='entity'){const data=item.payload as AnalysisEntity;return <><strong>{data.name} · {data.kind}</strong><p>{data.description}</p><small>别名：{data.aliases.join('、')||'无'} · 置信度 {Math.round(data.confidence*100)}%</small>{data.evidenceIds.map(id=>{const evidence=run?.result.evidence.find(value=>value.id===id);return evidence&&<button key={id} type="button" onClick={()=>run&&setSource({run,position:evidence.locator})}>查看证据：{evidence.text}</button>;})}</>;}
    if(item.type==='relation'){const data=item.payload as AnalysisRelation;return <><strong>{name(data.sourceEntityId)} → {name(data.targetEntityId)} · {data.relationType}</strong><p>“{data.evidenceText}”</p><small>置信度 {Math.round(data.confidence*100)}% · {data.aiInferred?'AI 推断':'原文事实'}</small><button type="button" onClick={()=>void jump(data)}>跳回原文</button></>;}
    const data=item.payload as DuplicateSuggestion;return <><strong>合并建议：{data.entityIds.map(name).join(' → ')}</strong><p>{data.reason}</p><small>确认后将前者合并到后者；撤销可恢复。置信度 {Math.round(data.confidence*100)}%</small></>;
  };
  const stateLabels={pending:'待确认',confirmed:'已确认',rejected:'已拒绝',edited:'编辑待确认',undone:'已撤销'};
  return <section className="analysis-review" aria-label={mode==='graph'?'已确认知识图谱':'AI 分析审核'}>
    <header><div><h2>{mode==='graph'?'知识图谱':'AI 素材理解'}</h2><p>审核后写入知识库，每条关系保留来源。</p></div></header>
    {message&&<p role="status" className="analysis-message">{message}</p>}
    {query.trim()&&<section aria-label="知识搜索结果"><h3>搜索结果 ({hits.length})</h3>{hits.map(hit=><button type="button" key={hit.id} onClick={()=>{setActiveId(hit.runId);setSource(null);}}>{hit.type} · {hit.content.slice(0,160)}</button>)}</section>}
    {mode==='graph'?<section><p>{graph.entities.length} 个实体 · {graph.relations.length} 条已确认关系</p><div className="graph-nodes">{graph.entities.map(node=><span key={node.id}>{node.name} · {node.kind}</span>)}</div>{graph.relations.map(edge=><article key={edge.id} className="review-item"><div className="review-copy"><strong>{graph.entities.find(item=>item.id===edge.sourceEntityId)?.name??edge.sourceEntityId} → {graph.entities.find(item=>item.id===edge.targetEntityId)?.name??edge.targetEntityId}</strong><span>{edge.relationType} · {Math.round(edge.confidence*100)}% · {edge.aiInferred?'AI 推断':'原文事实'} · 已确认</span><p>{edge.evidenceText}</p><button type="button" onClick={()=>void jump(edge)}>跳回原文</button></div></article>)}</section>:<>
      <details className="analysis-config" open={!runs.length}><summary>Provider 与素材</summary>
        <label>素材<select value={assetId||assets[0]?.id||''} disabled={busy} onChange={event=>{setAssetId(event.target.value);setConfirmedUpload(false);}}>{assets.map(item=><option key={item.id} value={item.id}>{item.originalFileName} ({item.kind})</option>)}</select></label>
        {(['baseUrl','model','vision','audio'] as const).map(field=><label key={field}>{({baseUrl:'Base URL',model:'文本模型',vision:'OCR 模型（图片 / 扫描 PDF）',audio:'语音模型'} as const)[field]}<input value={config[field]} disabled={busy} onChange={event=>{setConfig(value=>({...value,[field]:event.target.value}));setConfirmedUpload(false);}}/></label>)}
        <label>API Key（保存到 Windows 凭据库）<input type="password" autoComplete="off" value={key} disabled={busy} onChange={event=>setKey(event.target.value)} placeholder="已保存时可留空"/></label>
        <button type="button" disabled={busy} onClick={()=>void credentials.delete('material-analysis').then(()=>setMessage('凭据已删除。')).catch(showError)}>删除已保存凭据</button>
        <label className="upload-confirmation"><input type="checkbox" checked={confirmedUpload} disabled={busy||offline} onChange={event=>setConfirmedUpload(event.target.checked)}/>确认将“{asset?.originalFileName??'请选择素材'}”（{asset?.sizeBytes??0} 字节）发送至 {config.baseUrl}；产生模型费用，结果仍需人工审核。</label>
        <button type="button" className="primary-button" disabled={busy||!asset||!confirmedUpload||offline} onClick={()=>void analyze()}>分析 / 重新分析</button>
      </details>
      {busy&&controller.current&&<button type="button" onClick={()=>controller.current?.abort()}>取消分析</button>}
      {events.length>0&&<div className="analysis-progress" aria-live="polite"><progress max={7} value={events.filter(event=>event.status==='completed').length}/><ol>{events.map(event=><li key={event.stage}>{event.message} · {event.status==='running'?'处理中':event.status==='failed'?'失败':'完成'} {event.units&&`${event.units.done}/${event.units.total}`}</li>)}</ol></div>}
      <label>分析记录<select value={run?.id??''} disabled={busy} onChange={event=>{setActiveId(event.target.value);setSelection([]);setEditor(null);}}>{runs.map(record=><option key={record.id} value={record.id}>{record.sourceName} · {new Date(record.createdAt).toLocaleString('zh-CN')} · {record.status}</option>)}</select></label>
      {run?.error&&<p role="alert">{run.failedStage}：{run.error}。已完成结果可以审核；重新分析创建独立记录。</p>}
      {run&&<><div className="analysis-actions"><button disabled={busy||!selection.length} onClick={()=>void review(selection,'confirm')}>批量确认 ({selection.length})</button><button disabled={busy||!selection.length} onClick={()=>void review(selection,'reject')}>批量拒绝</button></div><div className="review-list">{run.items.map(item=><article key={item.id} className="review-item"><input type="checkbox" aria-label={`选择 ${item.type} ${item.id}`} checked={selection.includes(item.id)} disabled={busy} onChange={()=>setSelection(value=>value.includes(item.id)?value.filter(id=>id!==item.id):[...value,item.id])}/><div className="review-copy">{payload(item)}<b>{stateLabels[item.status]}</b></div><div className="review-buttons"><button disabled={busy||item.status==='confirmed'} onClick={()=>void review([item.id],'confirm')}>确认{item.type==='merge'?'合并':''}</button><button disabled={busy} onClick={()=>setEditor({id:item.id,text:JSON.stringify(item.payload,null,2)})}>编辑</button><button disabled={busy} onClick={()=>void review([item.id],'reject')}>拒绝</button><button disabled={busy} onClick={()=>void review([item.id],'undo')}>撤销</button></div></article>)}</div></>}
      {!runs.length&&<p>选择素材并配置 Provider 开始分析。</p>}
      {editor&&<section className="analysis-editor" aria-label="编辑建议"><h3>编辑建议（JSON）</h3><textarea aria-label="建议 JSON" rows={12} value={editor.text} onChange={event=>setEditor({...editor,text:event.target.value})}/><button disabled={busy} onClick={()=>{try{void review([editor.id],'edit',JSON.parse(editor.text));}catch(error){showError(error);}}}>保存编辑，等待确认</button><button onClick={()=>setEditor(null)}>取消编辑</button></section>}
    </>}
    {source&&<section className="source-preview" aria-label="原文证据"><h3>{source.run.sourceName} {source.position.page!==undefined&&`· 第 ${source.position.page} 页`} {source.position.timestampMs!==undefined&&`· ${(source.position.timestampMs/1000).toFixed(1)} 秒`}</h3><button onClick={()=>setSource(null)}>关闭原文</button><pre>{source.run.text.slice(0,source.position.start)}<mark ref={evidenceRef} tabIndex={-1}>{source.run.text.slice(source.position.start,source.position.end)}</mark>{source.run.text.slice(source.position.end)}</pre></section>}
  </section>;
}
