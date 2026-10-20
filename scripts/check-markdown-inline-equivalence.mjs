// Compare full analysis (including exact positions) against untouched dependencies.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build } from 'vite';
import { markdownVisitor } from '../tooling/markdownVisitor.ts';
const out=process.argv[2];if(!out||fs.existsSync(out))throw Error('Fresh output required');fs.mkdirSync(out,{recursive:true});
const parsers=[];
for(const patched of [false,true]) {
 const target=path.resolve(out,patched?'patched':'upstream');
 await build({configFile:false,plugins:patched?[markdownVisitor()]:[],build:{ssr:true,outDir:target,rolldownOptions:{input:'src/services/markdownPipeline.ts',output:{format:'es'}}},ssr:{noExternal:true},resolve:{alias:patched?Object.fromEntries(['edit-map','chunked'].map((n,i)=>['micromark-util-'+n,fileURLToPath(new URL('../src/services/'+['micromarkEditMap.ts','micromarkChunked.ts'][i],import.meta.url))])):{}}});
 parsers.push((await import(pathToFileURL(path.join(target,'markdownPipeline.js')))).analyzeMarkdown);
}
let checks=0;const rows=[];
const compare=source=>{const analyses=parsers.map(p=>p(source));for(const a of analyses)delete a.timings;assert.deepEqual(analyses[1],analyses[0]);checks++;};
const atoms=['[x][ref]','![i][ref]','\r\n\r\n[ref]: /url "标题"\r\n','**a *b* c**','*a**b***','~~a *b*~~','~sub~','www.example.com','https://a.com/a_(b)','a+b@c.com','`**code**`','\\*a\\*','🧩e\u0301\ufeff','  \r\n','|a|b|\n|-|-|\n|x|y|\n','> a\n> - [ ] **b**\n','~~~\n*raw*\n~~~\n','*','_','~~','[',']','\\',' ','\n'];
let seed=81932;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
for(let i=0;i<1200;i++){
 const text=Array.from({length:10+random(35)},()=>atoms[random(atoms.length)]).join('');compare(text);
 const at=random(text.length+1),insert=atoms[random(atoms.length)];compare(text.slice(0,at)+insert+text.slice(at+Math.min(3,text.length-at)));
}
for(const [shape,unit] of Object.entries({longSyntax:'超长正文 🧩 e\u0301 **加粗** 与 *强调* ~~删除~~ 和 `代码`。 ',longLink:'超长链接正文 [文字](https://example.com/a_(b)) 与 www.example.com 和 中文 🧩 e\u0301。 ',longIncomplete:'超长未完成正文 🧩 e\u0301 中文 English '.repeat(200)+'**未闭合 [链接](https://example.com/'})){
 const b=Buffer.from(unit.repeat(Math.ceil(1048576/unit.length)+2));let end=1048576;while((b[end]&0xc0)===0x80)end--;
 const text=b.subarray(0,end).toString()+' '.repeat(1048576-end);
 for(const at of [null,20,text.length]){const source=at===null?text:text.slice(0,at)+'x'+text.slice(at);const start=performance.now();compare(source);rows.push({shape,editAt:at,utf8:Buffer.byteLength(source),bothParsersMs:performance.now()-start});}
}
fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({passed:true,checks,rows,boundary:'Complete AST/HAST, source positions, derived data, references, signatures; timing fields excluded. Untouched dependencies bundled separately. Random edits fully reinterpreted.'},null,2));console.log({checks,passed:true});
