import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const bundles=fs.readdirSync('dist/assets').filter(name=>/^layout\.worker-.*\.js$/.test(name));
// Explorer and standalone workers share a basename, so identify by the standalone measurement envelope.
const bundle=bundles.find(name=>fs.readFileSync('dist/assets/'+name,'utf8').includes('measurementVersion'));
assert.ok(bundle,'standalone production layout Worker exists');
const messages=[],self={postMessage:m=>messages.push(m)},context=vm.createContext({self,performance},{codeGeneration:{strings:false,wasm:false}});
vm.runInContext(fs.readFileSync('dist/assets/'+bundle,'utf8'),context,{timeout:5000});
const input={mapId:'map',sessionId:'session',localVersion:7,measurementVersion:4,requestId:9,layout:'bilateral',gap:32,topics:Array.from({length:5000},(_,i)=>({id:String(i),parentId:i?String(Math.floor((i-1)/6)):null,order:i?(i-1)%6:0,width:180,height:48,collapsed:false,locked:false,side:'auto',x:0,y:0}))};
self.onmessage({data:input});assert.equal(messages.length,1);assert.equal(messages[0].error,undefined);const r=messages[0].result;for(const k of['mapId','sessionId','localVersion','measurementVersion','requestId'])assert.equal(r[k],input[k]);assert.equal(r.positions.length,5000);console.log(JSON.stringify({passed:true,bundle,topics:r.positions.length,workerMs:r.elapsed,runtimeCodeGeneration:false},null,2));
