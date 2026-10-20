import fs from 'node:fs';
import path from 'node:path';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
const [root, mapRoot, target] = process.argv.slice(2);
if (fs.existsSync(target)) throw Error('Fresh allocation summary required');
const maps = fs.readdirSync(path.join(mapRoot,'assets')).filter(f=>f.endsWith('.js.map')).map(f=>({file:f.slice(0,-4),map:new TraceMap(JSON.parse(fs.readFileSync(path.join(mapRoot,'assets',f),'utf8')))}));
const rows=[];
for (const name of ['main','worker']) {
  const data=JSON.parse(fs.readFileSync(path.join(root,name+'-allocation.json'),'utf8'));
  const sources={}, functions={}; let total=0;
  const visit=(node,parent)=>{
    const frame=node.callFrame, mapping=maps.find(m=>frame.url.endsWith('/'+m.file));
    const location=mapping?originalPositionFor(mapping.map,{line:frame.lineNumber+1,column:frame.columnNumber}):null;
    const owner=location?.source??parent??'unmapped/native';
    const size=node.selfSize??0; total+=size;
    sources[owner]=(sources[owner]??0)+size;
    const key=owner+':'+frame.functionName;
    functions[key]=(functions[key]??0)+size;
    for(const child of node.children??[])visit(child,owner);
  };
  visit(data.profile.head);
  rows.push({name,sampledSelfBytes:total,topSources:Object.entries(sources).sort((a,b)=>b[1]-a[1]).slice(0,15),topFunctions:Object.entries(functions).sort((a,b)=>b[1]-a[1]).slice(0,15)});
}
fs.writeFileSync(target,JSON.stringify({rows,boundary:'Sampling interval 32768 bytes, two ordinary edit transactions after natural observations. Default sampling excludes objects already collected; sizes estimate surviving sampled allocations at stop, NOT total allocation traffic, peak bytes, exclusive dominator retained size, or native allocations. Main/Worker snapshots and process private bytes are separate.'},null,2),{flag:'wx'});
console.log(rows.map(r=>({name:r.name,sampledSelfBytes:r.sampledSelfBytes,topSources:r.topSources.slice(0,4)})));
