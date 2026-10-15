import { describe,expect,it } from 'vitest';
import { MockStructuredProvider } from './mockProvider';
import { runMaterialAnalysis,type AnalysisStore,type ProgressEvent } from './pipeline';
import { asset,text,entitiesOutput,relationsOutput } from './testFixtures';
import type { AnalysisRun } from './review';
const memory=():AnalysisStore&{runs:AnalysisRun[]}=>({runs:[],async save(run){const saved={...structuredClone(run),revision:run.revision+1};this.runs.push(saved);return saved;},async listEntities(){return[];}});
const run=(provider:MockStructuredProvider,events:ProgressEvent[]=[])=>runMaterialAnalysis({asset,read:async()=>({assetId:asset.id,kind:'text',text}),provider,store:memory(),timeoutMs:20,onProgress:event=>events.push(event)});
describe('mock Provider analysis pipeline',()=>{
 it('validates stage JSON, locates evidence and previews only pending items',async()=>{
  const events:ProgressEvent[]=[];const provider=new MockStructuredProvider('success',{entities:entitiesOutput,relations:relationsOutput});
  const output=await run(provider,events);expect(output.status).toBe('needs_review');expect(output.items).toHaveLength(4);expect(output.items.every(item=>item.status==='pending')).toBe(true);
  expect(output.result.relations[0]?.evidenceText).toBe(text);expect(output.result.entities[0]?.id).not.toBe('a');
  expect(provider.calls.map(call=>call.stage)).toEqual(['summarize','entities','relations']);expect(events.filter(event=>event.status==='completed').map(event=>event.completed)).toEqual([1,2,3,4,5,6,7]);
 });
 it.each(['malformed','invalid_schema','rate_limit','timeout'] as const)('handles %s without generating accepted data',async mode=>{
  const events:ProgressEvent[]=[];const output=await run(new MockStructuredProvider(mode),events);expect(output.status).toBe('failed');expect(output.items).toEqual([]);expect(output.error).toBeTruthy();expect(output.failedStage).toBe('summarize');expect(events.at(-1)?.completed).toBe(1);
 });
 it('keeps verified summary and entities on partial relation failure',async()=>{
  const output=await run(new MockStructuredProvider('partial_failure',{entities:entitiesOutput}));expect(output.status).toBe('partial');expect(output.items).toHaveLength(3);expect(output.result.relations).toEqual([]);expect(output.failedStage).toBe('relations');
 });
 it('rejects fabricated evidence and self-confirmed relations',async()=>{
  const forged=structuredClone(relationsOutput);forged.relations[0]!.evidenceText='模型编造';
  expect((await run(new MockStructuredProvider('success',{entities:entitiesOutput,relations:forged}))).status).toBe('partial');
  forged.relations[0]!.evidenceText=text;forged.relations[0]!.userConfirmation='confirmed';
  expect((await run(new MockStructuredProvider('success',{entities:entitiesOutput,relations:forged}))).result.relations).toEqual([]);
 });
 it('keeps progress at the actual pending stage and honors cancellation',async()=>{
  const events:ProgressEvent[]=[];const controller=new AbortController();const job=runMaterialAnalysis({asset,read:async()=>({assetId:asset.id,kind:'text',text}),provider:new MockStructuredProvider('timeout'),store:memory(),signal:controller.signal,timeoutMs:1000,onProgress:event=>{events.push(event);if(event.stage==='summarize'&&event.status==='running')controller.abort();}});
  expect((await job).error).toContain('取消');expect(events.at(-1)?.completed).toBe(1);
 });
 it('reanalysis creates new IDs and independent pending results',async()=>{
  const provider=new MockStructuredProvider('success',{entities:entitiesOutput,relations:relationsOutput});const first=await run(provider);const second=await run(provider);expect(first.id).not.toBe(second.id);expect(first.items[1]?.id).not.toBe(second.items[1]?.id);
 });
});
