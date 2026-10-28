// Strong reference paths, not dominator/exclusive retained sizes. Snapshots GC.
import fs from 'node:fs';
const [file, output] = process.argv.slice(2);
if (!output || fs.existsSync(output)) throw Error('Fresh output required');
const s = JSON.parse(fs.readFileSync(file, 'utf8')), m = s.snapshot.meta;
const nw=m.node_fields.length, ew=m.edge_fields.length, n=s.nodes, e=s.edges, strings=s.strings;
const ni=k=>m.node_fields.indexOf(k), ei=k=>m.edge_fields.indexOf(k);
const nt=ni('type'), nn=ni('name'), id=ni('id'), ec=ni('edge_count');
const et=ei('type'), en=ei('name_or_index'), to=ei('to_node');
const nodeTypes=m.node_types[nt], edgeTypes=m.edge_types[et], count=n.length/nw;
const offsets=new Uint32Array(count+1), targets=[], histories=[], mindmapSessions=[], measurementCaches=[];
const label=i=>({id:n[i*nw+id],name:strings[n[i*nw+nn]],type:nodeTypes[n[i*nw+nt]],detachedness:n[i*nw+ni('detachedness')]});
const edgeLabel=j=>({kind:edgeTypes[e[j+et]],name:['element','hidden'].includes(edgeTypes[e[j+et]])?e[j+en]:strings[e[j+en]]});
for(let i=0;i<count;i++){
  const start=offsets[i],end=start+n[i*nw+ec]*ew;offsets[i+1]=end;
  let ast=false,tree=false,done=false,undone=false,session=false,document=false,history=false,future=false,valuesMap=false;
  for(let j=start;j<end;j+=ew) if(edgeTypes[e[j+et]]==='property') {
    const name=strings[e[j+en]];ast ||= name==='ast';tree ||= name==='tree';done ||= name==='done';undone ||= name==='undone';
    session ||= name==='sessionId';document ||= name==='document';history ||= name==='history';future ||= name==='future';
    valuesMap ||= name==='values'&&strings[n[e[j+to]+nn]]==='Map';
  }
  if(ast&&tree) targets.push(i);if(done&&undone) histories.push(i);
  if(session&&document&&history&&future)mindmapSessions.push(i);
  // Numeric Smi fields (bytes/maxBytes) may be absent from snapshot edges.
  if(valuesMap)measurementCaches.push(i);
}
const parent=new Int32Array(count);parent.fill(-1);parent[0]=0;
const via=new Uint32Array(count),queue=new Uint32Array(count);queue[0]=0;let head=0,tail=1;
while(head<tail){const i=queue[head++];for(let j=offsets[i];j<offsets[i+1];j+=ew){
  if(edgeTypes[e[j+et]]==='weak')continue;
  const t=e[j+to]/nw;if(parent[t]!==-1)continue;parent[t]=i;via[t]=j;queue[tail++]=t;
}}
const path=i=>{const a=[];for(let k=0;i&&parent[i]>=0&&k<80;k++){a.push({from:label(parent[i]),edge:edgeLabel(via[i]),to:label(i)});i=parent[i];}return a.reverse();};
// Capture all immediate owners and their owners. This distinguishes a current
// result, alternate React state/effect closure, and CodeMirror history paths.
const owners=new Map(),wanted=new Set(targets);
for(let depth=0;depth<4;depth++){
 const next=new Set();
 for(let i=0;i<count;i++)for(let j=offsets[i];j<offsets[i+1];j+=ew){const t=e[j+to]/nw;
  if(wanted.has(t)&&edgeTypes[e[j+et]]!=='weak'){
   const rows=owners.get(t)??[];if(rows.length<80)rows.push({owner:label(i),edge:edgeLabel(j)});owners.set(t,rows);
   if(!owners.has(i))next.add(i);
  }
 }
 wanted.clear();for(const i of next)wanted.add(i);
}
const property=(i,name)=>{if(i===null)return null;for(let j=offsets[i];j<offsets[i+1];j+=ew)if(edgeTypes[e[j+et]]==='property'&&strings[e[j+en]]===name)return e[j+to]/nw;return null;};
const children=i=>{const a=[];if(i!==null)for(let j=offsets[i];j<offsets[i+1];j+=ew)if(edgeTypes[e[j+et]]==='element')a.push(e[j+to]/nw);return a;};
const shape=i=>{const ast=property(i,'ast'),items=children(property(ast,'children'));return {astTopLevelChildren:items.length};};
const result={file,gcDiagnostic:true,nodeCount:count,analyses:targets.map(i=>({...label(i),...shape(i),rootPath:path(i),owners:owners.get(i)})),ownerGraph:[...owners].map(([i,rows])=>({node:label(i),owners:rows})),history:histories.map(i=>({...label(i),rootPath:path(i)})),boundary:'Strong reachability and shortest paths only; not exclusive retained size. Alternate React trees and ordinary undo history are not by themselves leaks.'};
result.mindmapSessions=mindmapSessions.map(i=>({...label(i),historyEntries:children(property(i,'history')).length,futureEntries:children(property(i,'future')).length,topics:children(property(property(i,'document'),'topics')).length,rootPath:path(i)}));
result.measurementCaches=measurementCaches.map(i=>({...label(i),rootPath:path(i)}));
fs.writeFileSync(output,JSON.stringify(result,null,2),{flag:'wx'});
console.log(JSON.stringify({file,analyses:result.analyses,history:result.history},null,2));
