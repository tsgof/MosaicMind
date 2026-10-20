// Instrument only the isolated Node parser; counts are diagnostic, not latency.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { TreeFragment } from '@lezer/common';
import { markdownPlainRuns } from '../src/editor/markdownPlainRuns.ts';
const [moduleFile,target]=process.argv.slice(2);if(!target||fs.existsSync(target))throw Error('Fresh result required');
const m=await import(pathToFileURL(path.resolve(moduleFile))),p=m.parser.configure([m.GFM,m.Subscript,m.Superscript,m.Emoji,markdownPlainRuns]);
let counts;
const inline=p.parseInline;p.parseInline=function(text,offset){counts.sections.push({utf16:text.length,offset});return inline.call(this,text,offset);};
p.inlineParsers=p.inlineParsers.map(fn=>{
 if(!fn||!fn.toString().includes('autolinkRE'))return fn;
 return function(cx,next,position){
  counts.autolinkCalls++;
  const possible=next>=65&&next<=90||next>=97&&next<=122||next>=48&&next<=57||[95,46,43,45].includes(next);
  if(!possible)counts.impossibleFirstCharacters++;
  else {const pos=position-cx.offset;if(!pos||! /\w/.test(cx.text[pos-1]))counts.stickyRegexAttempts++;}
  return fn(cx,next,position);
 };
});
const rows=[];
for(const [shape,unit] of Object.entries({longSyntax:'超长正文 🧩 e\u0301 **加粗** 与 *强调* ~~删除~~ 和 `代码`。 ',longLink:'超长链接正文 [文字](https://example.com/a_(b)) 与 www.example.com 和 中文 🧩 e\u0301。 ',longIncomplete:'超长未完成正文 🧩 e\u0301 中文 English '.repeat(200)+'**未闭合 [链接](https://example.com/'})){
 const b=Buffer.from(unit.repeat(Math.ceil(1048576/unit.length)+2));let end=1048576;while((b[end]&0xc0)===0x80)end--;
 const source=b.subarray(0,end).toString()+' '.repeat(1048576-end);
 counts={sections:[],autolinkCalls:0,impossibleFirstCharacters:0,stickyRegexAttempts:0};const tree=p.parse(source);
 rows.push({shape,editAt:null,sourceUtf16:source.length,...counts});
 for(const at of [20,source.length]){
  const next=source.slice(0,at)+'x'+source.slice(at);counts={sections:[],autolinkCalls:0,impossibleFirstCharacters:0,stickyRegexAttempts:0};
  p.parse(next,TreeFragment.applyChanges(TreeFragment.addTree(tree),[{fromA:at,toA:at,fromB:at,toB:at+1}]));
  rows.push({shape,editAt:at,sourceUtf16:next.length,...counts});
 }
}
fs.writeFileSync(target,JSON.stringify({rows,boundary:'Instrumented parser counts only. Sticky-regexp count uses the unchanged preceding-word condition after the exact first-character guard. Full sections and both edit positions retained; no incremental reuse is claimed.'},null,2),{flag:'wx'});console.log(JSON.stringify(rows));
