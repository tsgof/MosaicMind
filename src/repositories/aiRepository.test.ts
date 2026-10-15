import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import initSqlJs,{type Database,type SqlValue} from 'sql.js';
import {createRequire} from 'node:module';
import notes from '../../src-tauri/migrations/0001_notes.sql?raw';
import operations from '../../src-tauri/migrations/0002_note_operations.sql?raw';
import restore from '../../src-tauri/migrations/0003_backup_restore.sql?raw';
import core from '../../src-tauri/migrations/0004_core_entities.sql?raw';
import library from '../../src-tauri/migrations/0005_library.sql?raw';
import ai from '../../src-tauri/migrations/0006_ai_pipeline.sql?raw';
import {AIRepository} from './aiRepository';
import {asset,fixtureRun} from '../ai/testFixtures';
import {suggestDuplicateEntities} from '../ai/review';
const require=createRequire(import.meta.url);
class Client{
 constructor(private readonly db:Database){}
 async select<T>(sql:string,values:unknown[]=[]):Promise<T>{const statement=this.db.prepare(sql);try{statement.bind(values as SqlValue[]);const rows:Record<string,SqlValue>[]=[];while(statement.step())rows.push(statement.getAsObject());return rows as T;}finally{statement.free();}}
 async execute(sql:string,values:unknown[]=[]){const statement=this.db.prepare(sql);try{statement.bind(values as SqlValue[]);statement.step();}finally{statement.free();}return{rowsAffected:this.db.getRowsModified()};}
}
describe('AI SQLite review transactions',()=>{
 let db:Database;let repository:AIRepository;let client:Client;
 beforeEach(async()=>{const SQL=await initSqlJs({locateFile:()=>require.resolve('sql.js/dist/sql-wasm.wasm')});db=new SQL.Database();db.run('PRAGMA foreign_keys=ON');for(const migration of [notes,operations,restore,core,library,ai])db.run(migration);client=new Client(db);repository=new AIRepository(client);await client.execute('INSERT INTO asset_records(id,original_file_name,source,sha256,mime_type,kind,size_bytes) VALUES($1,$2,$3,$4,$5,$6,$7)',[asset.id,asset.originalFileName,asset.source,asset.sha256,asset.mimeType,asset.kind,12]);});
 afterEach(()=>db.close());
 it('keeps all generated items pending, then commits graph/evidence/index atomically',async()=>{
  let run=await repository.save(fixtureRun());expect((await repository.graph()).relations).toHaveLength(0);expect(await repository.search('甲')).toHaveLength(0);
  run=await repository.review(run,run.items.map(item=>item.id),'confirm');expect(run.status).toBe('completed');expect((await repository.graph()).relations[0]).toMatchObject({sourceAssetId:asset.id,evidenceText:'甲到达乙',userConfirmation:'confirmed',aiInferred:false});expect(await repository.search('阿甲')).toHaveLength(1);
  expect(await client.select<unknown[]>('SELECT * FROM evidence WHERE deleted_at IS NULL')).toHaveLength(3);
 });
 it('blocks relation confirmation until endpoints are confirmed with no partial writes',async()=>{
  const run=await repository.save(fixtureRun());const edge=run.items.find(item=>item.type==='relation')!;await expect(repository.review(run,[edge.id],'confirm')).rejects.toThrow(/起点/);expect((await repository.getRun(run.id)).revision).toBe(run.revision);expect((await repository.graph()).entities).toHaveLength(0);
 });
 it('undoes a confirmed entity and dependent relations, search and evidence, then permits reconfirmation',async()=>{
   let run=await repository.save(fixtureRun());run=await repository.review(run,run.items.map(item=>item.id),'confirm');const node=run.items.find(item=>item.type==='entity')!;run=await repository.review(run,[node.id],'undo');expect((await repository.graph()).relations).toHaveLength(0);expect(await repository.search('阿甲')).toHaveLength(0);expect(run.items.find(item=>item.type==='relation')?.status).toBe('undone');await repository.review(run,run.items.filter(item=>['entity','relation'].includes(item.type)).map(item=>item.id),'confirm');expect((await repository.graph()).relations).toHaveLength(1);
 });
 it('validates edits and removes previous accepted data until explicit reconfirmation',async()=>{
  let run=await repository.save(fixtureRun());run=await repository.review(run,run.items.map(item=>item.id),'confirm');const edge=run.items.find(item=>item.type==='relation')!;
  await expect(repository.review(run,[edge.id],'edit',{...edge.payload,confidence:2})).rejects.toThrow();expect((await repository.graph()).relations).toHaveLength(1);
   run=await repository.review(run,[edge.id],'edit',{...edge.payload,relationType:'前往'});expect((await repository.graph()).relations).toHaveLength(0);expect(run.items.find(item=>item.id===edge.id)?.status).toBe('edited');const reconfirmed=await repository.review(run,[edge.id],'confirm');expect((await repository.graph()).relations[0]?.relationType).toBe('前往');expect(reconfirmed.status).toBe('completed');
 });
 it('rejects items without accepting graph data and detects stale revisions',async()=>{
  const run=await repository.save(fixtureRun());const rejected=await repository.review(run,[run.items[0]!.id],'reject');expect(rejected.items[0]?.status).toBe('rejected');await expect(repository.review(run,[run.items[1]!.id],'confirm')).rejects.toThrow(/刷新/);expect((await repository.graph()).entities).toHaveLength(0);
 });
 it('retries an identical operation using its durable receipt without applying twice',async()=>{
  const run=fixtureRun();const op=crypto.randomUUID();const first=await repository.save(run,op);const second=await repository.save(run,op);expect(second).toEqual(first);expect(await repository.listRuns()).toHaveLength(1);
 });
 it('rolls back graph, review state and receipt if index update fails',async()=>{
  const run=await repository.save(fixtureRun());db.run("CREATE TRIGGER reject_index BEFORE INSERT ON search_index BEGIN SELECT RAISE(ABORT,'index_failed'); END;");await expect(repository.review(run,run.items.map(item=>item.id),'confirm')).rejects.toThrow();expect((await repository.getRun(run.id)).items.every(item=>item.status==='pending')).toBe(true);expect((await repository.graph()).entities).toHaveLength(0);expect(await client.select<unknown[]>('SELECT * FROM ai_operations')).toHaveLength(1);
 });
 it('merges into a previously confirmed entity only after confirmation and undo restores distinct nodes',async()=>{
  let first=await repository.save(fixtureRun());first=await repository.review(first,first.items.map(item=>item.id),'confirm');const next=fixtureRun();next.result.duplicateSuggestions=suggestDuplicateEntities(next.result.entities,await repository.listEntities(null));next.items.push(...next.result.duplicateSuggestions.map(payload=>({id:payload.id,type:'merge' as const,payload,status:'pending' as const})));let second=await repository.save(next);
  second=await repository.review(second,second.items.filter(item=>item.type!=='merge').map(item=>item.id),'confirm');expect((await repository.graph()).entities).toHaveLength(4);
  const merge=second.items.find(item=>item.type==='merge')!;second=await repository.review(second,[merge.id],'confirm');expect((await repository.graph()).entities).toHaveLength(3);expect((await repository.graph()).relations.find(item=>item.runId===second.id)?.sourceEntityId).toBe(first.result.entities[0]?.id);
  await repository.review(second,[merge.id],'undo');expect((await repository.graph()).entities).toHaveLength(4);
 });
 it('recovers interrupted processing runs and blocks deleted assets',async()=>{
  const run=fixtureRun();run.status='processing';run.items=[];const saved=await repository.save(run);await repository.recoverInterrupted();expect((await repository.getRun(saved.id)).status).toBe('partial');db.run('UPDATE asset_records SET deleted_at=\'2026-10-14T00:00:00Z\'');await expect(repository.save(fixtureRun())).rejects.toThrow(/来源素材/);
 });
});
