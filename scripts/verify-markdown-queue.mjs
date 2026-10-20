import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=process.argv[2],target=path.join(root,'queue-verification.json');
if(fs.existsSync(target))throw Error('Fresh queue evidence required');
const read=name=>JSON.parse(fs.readFileSync(path.join(root,name+'.json'),'utf8').replace(/^\uFEFF/,''));
const phase=read('live-observations'),live=read('live-results'),requests=phase.requests;
assert.ok(requests?.length);
const posts=phase.workers.filter(x=>x.kind==='post'&&x.noteId!=='synthetic-complete-consumer');
const joined=posts.map(p=>{const q=requests.findLast(q=>q.noteId===p.noteId&&q.version===p.version&&q.time<=p.time);return {id:p.id,noteId:p.noteId,version:p.version,enqueuedAt:q?.time,postedAt:p.time,queueMs:q?p.time-q.time:null,before:q?.before,outcome:q?.outcome};});
for(const group of live.samples){
 const latest=group.workerTraffic.findLast(x=>x.kind==='post'&&x.noteId!=='synthetic-complete-consumer');
 if(latest)assert.ok(joined.some(x=>x.id===latest.id&&x.noteId===latest.noteId&&x.version===latest.version&&Number.isFinite(x.queueMs)));
}
assert.ok(joined.some(x=>x.before?.active>0&&x.queueMs>0));
assert.ok(requests.every(x=>x.length>=0&&!('source' in x)&&!('analysis' in x)));
const result={passed:true,requests:requests.length,posted:posts.length,supersededWithoutPost:requests.filter(q=>q.outcome==='superseded'&&!posts.some(p=>p.noteId===q.noteId&&p.version===q.version)).length,unmatchedPosts:joined.filter(x=>x.enqueuedAt===undefined),joined,boundary:'Test-only analyzer invocation metadata. Enqueue-to-post includes the existing single in-flight/latest queue, independent of parse/message/decode and final DOM commit.'};
fs.writeFileSync(target,JSON.stringify(result,null,2),{flag:'wx'});console.log(JSON.stringify({passed:true,requests:result.requests,posted:result.posted,queued:joined.filter(x=>x.before?.active>0),unmatched:result.unmatchedPosts.length}));
