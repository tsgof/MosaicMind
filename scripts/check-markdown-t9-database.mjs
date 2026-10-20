import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import initSqlJs from 'sql.js';
const directory=process.argv[2];
const json=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const processEvidence=json(path.join(directory,'process-evidence.json'));
if(!/^com\.mosaicmind\.releasesmoke\.markdown20261017\.t9\./.test(processEvidence.appId)||!processEvidence.normalClose||!processEvidence.processRestart||processEvidence.processes[0].pid===processEvidence.processes[1].pid)throw Error('Requires isolated T9 genuine process restart');
await import('./check-markdown-t8-database.mjs');
const expected=json(path.join(directory,'export-expected.json'));
const resource=json(path.join(directory,'resource-expected.json'));
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const checks=[];const check=(name,passed)=>{checks.push({name,passed:!!passed});if(!passed)throw Error(name);};
const SQL=await initSqlJs();const databasePath=path.join(processEvidence.databaseDirectory,'mosaicmind.db');const db=new SQL.Database(fs.readFileSync(databasePath));
const rows=(query,values=[])=>{const s=db.prepare(query);try{s.bind(values);const out=[];while(s.step())out.push(s.getAsObject());return out;}finally{s.free();}};
const workerFile=fs.readdirSync('dist/assets').find(n=>/^markdownPreview\.worker-.*\.js$/.test(n));
let result;const self={postMessage:value=>{result=value;}};const context=vm.createContext({self,performance},{codeGeneration:{strings:false,wasm:false}});vm.runInContext(fs.readFileSync(path.join('dist/assets',workerFile),'utf8'),context,{timeout:5000});
const parse=source=>{self.onmessage({data:{source,noteId:'independent-export-check',localVersion:1,requestId:1}});if(result.error)throw Error(result.error);return JSON.parse(result.analysisJson).exportTargets;};
const patched=(source,mapping)=>{const targets=parse(source);if(targets.rejected)throw Error('Unexpected unlocated AST destination');for(const t of [...targets.targets].reverse()){const name=mapping.get(t.url);if(name)source=source.slice(0,t.start)+encodeURIComponent(name).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())+source.slice(t.end);}return source;};
try{
  const outputRoot=path.dirname(expected.bundle);
  check('T9 standalone directory contains exactly published outputs and no cancelled/staging residue',JSON.stringify(fs.readdirSync(outputRoot).sort())===JSON.stringify(expected.captures.map(c=>path.basename(c.target)).sort()));
  for(const capture of expected.captures){
    if(capture.directory)check('T9 package has exactly the verified file set: '+path.basename(capture.target),JSON.stringify(fs.readdirSync(capture.target).sort())===JSON.stringify(capture.files.map(f=>f.name).sort()));
    for(const f of capture.files){const location=capture.directory?path.join(capture.target,f.name):capture.target;const bytes=fs.readFileSync(location);check('T9 standalone full exported bytes/hash: '+path.basename(capture.target)+'/'+f.name,bytes.toString('hex')===f.hex&&bytes.length===f.size&&digest(bytes)===f.sha256);}
    if(capture.directory){const report=json(path.join(capture.target,'issues.json'));const mapping=new Map();
      for(const target of resource.finalBindings){const file=report.files.find(f=>f.sha256===target.sha256&&f.name!=='document.md');if(file)mapping.set('mosaicmind-resource:'+target.id,file.name);}
      const source=path.basename(capture.target)==='外部引用包'?expected.external:expected.source;
      const expectedText='\ufeff'+patched(source,mapping);const bytes=fs.readFileSync(path.join(capture.target,'document.md'));
      check('T9 only AST destination tokens changed, complete BOM/source/CRLF remainder: '+path.basename(capture.target),bytes.equals(Buffer.from(expectedText)));
      const analysis=parse(bytes.toString('utf8').slice(1));
      for(const target of analysis.targets){if(mapping.has(target.url)||/^(?:mosaicmind-resource:|https?:|file:|other:|\.\/)/.test(target.url))continue;
        const name=decodeURIComponent(target.url);check('T9 independent relative target resolves to exact manifest file: '+name,!path.isAbsolute(name)&&path.basename(name)===name&&report.files.some(f=>f.name===name&&digest(fs.readFileSync(path.join(capture.target,name)))===f.sha256));
      }
      check('T9 issue list carries no personal paths or original body: '+path.basename(capture.target),!JSON.stringify(report.issues).includes(process.env.USERPROFILE)&&!JSON.stringify(report.issues).includes('C:\\')&&!JSON.stringify(report.issues).includes(expected.source));
    }
  }
  check('T9 full package carries all managed references independent of original storage path',json(path.join(expected.bundle,'issues.json')).complete===true);
  check('T9 normal close cleaned unpublished export without destination pollution',!fs.existsSync(expected.closeStage)&&!fs.existsSync(expected.closeTarget));
  for(const item of expected.managedBefore){
    if(item.name===resource.uncommitted.id+'.bin')continue;
    check('T9 managed source complete bytes remain unchanged: '+item.name,fs.readFileSync(path.join(processEvidence.databaseDirectory,'assets',item.name)).toString('hex')===item.hex);
  }
  const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])):value;
  for(const table of ['asset_records','asset_attachments','document_resource_operations','projects','folders','note_organization','app_settings']){
    check('T9 physical business table unchanged by export: '+table,JSON.stringify(canonical(rows(`SELECT * FROM "${table}" ORDER BY rowid`)))===JSON.stringify(canonical(expected.beforeExport[table])));
  }
  const row=rows('SELECT content_json FROM notes WHERE id=?',[expected.targetId])[0];check('T9 intentional test edits were restored and saved through existing coordinator',JSON.parse(row.content_json).source===expected.base);
  check('T9 SQLite integrity',rows('PRAGMA integrity_check')[0].integrity_check==='ok');
  console.log(JSON.stringify({passed:true,t9PhysicalChecks:checks.length}));
}finally{fs.writeFileSync(path.join(directory,'physical-export-verification.json'),JSON.stringify({databasePath,readOnlyPhysicalFile:true,checks,driverBoundary:expected.driverBoundary},null,2));db.close();}
