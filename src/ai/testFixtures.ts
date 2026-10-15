import type { Asset } from '../domain/library';
import type { AnalysisRun } from './review';
import { makeItems, namespaceResult } from './review';
import { IncrementalSha256 } from '../services/sha256';

export const text='甲到达乙';
const hash=new IncrementalSha256();hash.update(new TextEncoder().encode(text));
export const asset:Asset={id:'11111111-1111-4111-8111-111111111111',originalFileName:'测试.txt',source:'mosaicmind-asset://11111111-1111-4111-8111-111111111111',importedAt:'2026-10-14T00:00:00Z',sha256:hash.digest(),mimeType:'text/plain',kind:'text',processingStatus:'unprocessed',processingError:null,projectId:null,domain:null,aiAnalysisStatus:'not_started',folderId:null,favorite:false,noteId:null,sizeBytes:12,deletedAt:null};
export const entitiesOutput={entities:[{id:'a',name:'甲',kind:'人物',aliases:['阿甲'],description:'一个人物',confidence:0.9,evidenceIds:['v']},{id:'b',name:'乙',kind:'地点',aliases:[],description:'一处地点',confidence:0.8,evidenceIds:['v']}],evidence:[{id:'v',text,sourceAssetId:asset.id,locator:{start:0,end:4}}]};
export const relationsOutput={relations:[{id:'r',sourceEntityId:'a',targetEntityId:'b',relationType:'到达',confidence:0.8,evidenceText:text,sourceAssetId:asset.id,sourceLocator:{start:0,end:4},aiInferred:false,userConfirmation:'pending'}]};
export function fixtureRun():AnalysisRun{
 const result=namespaceResult({summary:'甲到达乙',keywords:['到达'],entities:entitiesOutput.entities as AnalysisRun['result']['entities'],evidence:entitiesOutput.evidence,relations:relationsOutput.relations as AnalysisRun['result']['relations'],duplicateSuggestions:[]});
 return{id:crypto.randomUUID(),assetId:asset.id,assetHash:asset.sha256,projectId:null,sourceName:asset.originalFileName,text,segments:[{start:0,end:4}],result,items:makeItems(result),status:'needs_review',error:null,failedStage:null,revision:0,createdAt:new Date().toISOString()};
}
