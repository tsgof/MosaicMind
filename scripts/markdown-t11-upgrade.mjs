// Native Tauri migration check against a read-only copy of an actual closed v13 database.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import initSqlJs from 'sql.js';
const [mode,output,argument,port='19504']=process.argv.slice(2);
const targetVersion=Math.max(...fs.readdirSync('src-tauri/migrations').filter(name=>/^\d+_.+\.sql$/.test(name)).map(name=>Number(name.split('_')[0])));
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const quote=name=>'"'+name.replaceAll('"','""')+'"';
if(mode==='snapshot'){
  const bytes=fs.readFileSync(argument),SQL=await initSqlJs(),db=new SQL.Database(bytes);
  const rows=query=>{const s=db.prepare(query),result=[];try{while(s.step())result.push(s.getAsObject());return result;}finally{s.free();}};
  try{
    if(rows('SELECT max(version) AS version FROM _sqlx_migrations')[0].version!==13)throw new Error('Expected actual native v13 database');
    const tables=rows("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name!='_sqlx_migrations' ORDER BY name").map(({name})=>{
      const columns=rows(`PRAGMA table_info(${quote(name)})`).map(row=>row.name);
      // JSON wraps strings so SQL.js cannot consume leading FEFF; typeof preserves blob identity.
      const query=`SELECT json_array(${columns.flatMap(column=>[`typeof(${quote(column)})`,`CASE WHEN typeof(${quote(column)})='blob' THEN hex(${quote(column)}) ELSE ${quote(column)} END`]).join(',')}) AS row_json FROM ${quote(name)} ORDER BY row_json`;
      return {name,columns,query,rows:rows(query).map(row=>JSON.parse(row.row_json))};
    });
    const assets=fs.readdirSync(path.join(path.dirname(argument),'assets')).map(name=>({name,sha256:digest(fs.readFileSync(path.join(path.dirname(argument),'assets',name)))}));
    fs.writeFileSync(path.join(output,'old-database-snapshot.json'),JSON.stringify({sourceHash:digest(bytes),tables,assets},null,2));
    fs.writeFileSync(path.join(output,'old-database-meta.json'),JSON.stringify({sourceHash:digest(bytes),tables:tables.length}));
    console.log(JSON.stringify({version:13,tables:tables.map(t=>({name:t.name,rows:t.rows.length})),sourceHash:digest(bytes)}));
  }finally{db.close();}
}else{
  if(!argument?.startsWith('com.mosaicmind.releasesmoke.markdown20261018.t11.upgrade'))throw new Error('Expected independent upgrade identity');
  let target;for(let i=0;i<150;i++){try{target=(await(await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t=>t.type==='page'&&/^https?:\/\/tauri\.localhost\//.test(t.url));}catch{}if(target)break;await new Promise(r=>setTimeout(r,100));}
  if(!target)throw new Error('Upgrade WebView unavailable');
  const socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let id=0;const pending=new Map();socket.onmessage=event=>{const data=JSON.parse(event.data),request=pending.get(data.id);if(request){clearTimeout(request.timer);pending.delete(data.id);data.error?request.reject(new Error(JSON.stringify(data.error))):request.resolve(data.result);}};
  const evaluate=expression=>new Promise((resolve,reject)=>{const key=++id,timer=setTimeout(()=>{pending.delete(key);reject(new Error('Upgrade CDP timeout'));},15000);pending.set(key,{timer,reject,resolve:result=>result.exceptionDetails?reject(new Error(JSON.stringify(result.exceptionDetails))):resolve(result.result.value)});socket.send(JSON.stringify({id:key,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));});
  const invoke=(command,args)=>evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)},${JSON.stringify(args)})`);
  const select=query=>invoke('plugin:sql|select',{db:'sqlite:mosaicmind.db',query,values:[]});
  const checks=[];const check=(name,passed)=>{checks.push({name,passed});if(!passed)throw new Error(name);};
  try{
    for(let i=0;i<150;i++){if(await evaluate('!!document.querySelector(".app-shell")'))break;await new Promise(r=>setTimeout(r,100));}
    check('Actual application initialized before database inspection',await evaluate('!!document.querySelector(".app-shell")'));
    check('Native upgrade identity verified before test writes',await invoke('plugin:app|identifier',{})===argument);
    const environment=await invoke('draft_recovery_environment',{}),root=path.join(process.env.APPDATA,argument);
    check('Native upgrade database, private journal and resource paths verified',environment.appId===argument&&path.resolve(environment.database).toLowerCase()===path.join(root,'mosaicmind.db').toLowerCase()&&path.resolve(environment.journalDirectory).toLowerCase()===path.join(root,'drafts-v1').toLowerCase()&&path.resolve(environment.resourceDirectory).toLowerCase()===path.join(root,'assets').toLowerCase());
    check('Actual native SQL connection uses the isolated database',(await select('PRAGMA database_list')).some(row=>path.resolve(row.file).toLowerCase()===path.resolve(environment.database).toLowerCase()));
    fs.writeFileSync(path.join(output,mode+'-identity.json'),JSON.stringify({...environment,verified:true}));
    if(mode==='verify'){
      for(let i=0;i<150;i++){if(await evaluate('!!document.querySelector(".app-shell")'))break;await new Promise(r=>setTimeout(r,100));}
      const expected=JSON.parse(fs.readFileSync(path.join(output,'old-database-snapshot.json'),'utf8'));
      check('Native plugin applied additive migrations through '+targetVersion,(await select('SELECT max(version) AS version FROM _sqlx_migrations'))[0].version===targetVersion);
      for(const table of expected.tables)check('Native upgrade preserves every column/byte of '+table.name,JSON.stringify((await select(table.query)).map(row=>JSON.parse(row.row_json)))===JSON.stringify(table.rows));
      check('Pre-existing nonempty resource operations survive',(await select('SELECT count(*) AS total FROM document_resource_operations'))[0].total>0);
      check('Recovery-copy trigger exists',(await select("SELECT name FROM sqlite_master WHERE type='trigger' AND name='note_operation_recovery_copy'")).length===1);
      for(const asset of expected.assets)check('Native upgrade preserves managed file '+asset.name,digest(fs.readFileSync(path.join(process.env.APPDATA,argument,'assets',asset.name)))===asset.sha256);
      check('Upgrade does not prune or backfill legacy records',(await select("SELECT count(*) AS n FROM note_versions WHERE hash_state!='pending-v1' OR content_hash IS NOT NULL OR snapshot_hash IS NOT NULL"))[0].n===0);
      check('Native upgraded SQLite integrity',(await select('PRAGMA integrity_check'))[0].integrity_check==='ok');
    }
    fs.writeFileSync(path.join(output,mode+'-results.json'),JSON.stringify({passed:true,appId:argument,checks},null,2));console.log(JSON.stringify({passed:true,checks:checks.length}));
  }finally{for(const request of pending.values())clearTimeout(request.timer);socket.close();}
}
