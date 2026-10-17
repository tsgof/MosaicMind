import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
const root=process.cwd(), evidence=path.join(root,'docs/audit/markdown-t8-20261017');
const baseline=JSON.parse(fs.readFileSync(path.join(evidence,'baseline-hashes.json'),'utf8').replace(/^\uFEFF/,''));
const changed=[],missing=[];let unchanged=0;
for(const [file,hash] of Object.entries(baseline)){
  if(!fs.existsSync(path.join(root,file))){missing.push(file);continue;}
  const current=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
  if(current===hash) unchanged++;else changed.push(file);
}
const protectedFiles=Object.keys(baseline).filter(file=>/^src-tauri\/migrations\/00(?:0[1-9]|1[01])_/.test(file)||/^docs\/audit\/(?:2026-10-1[567]|markdown-t[0-7]-|release-startup-)/.test(file));
protectedFiles.push('index.html','vite.config.ts','src/ai/providerAdapter.ts','src/ai/schema.ts','src/ai/schemaDefinitions.ts','tooling/aiValidators.ts','src/editor/documentSession.ts','src/editor/saveCoordinator.ts','src/editor/sourceHistory.ts','src/services/markdown.ts');
const violations=protectedFiles.filter(file=>changed.includes(file)||missing.includes(file));
const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const originalHead=fs.readFileSync(path.join(evidence,'baseline-head.txt'),'utf8').replace(/^\uFEFF/,'').trim();
const staged=execFileSync('git',['diff','--cached','--binary'],{encoding:'utf8'}).trim();
const originalStaged=fs.readFileSync(path.join(evidence,'baseline-staged.diff.txt'),'utf8').replace(/^\uFEFF/,'').trim();
const report={baselineFiles:Object.keys(baseline).length,unchanged,changed,missing,protectedFiles:protectedFiles.length,violations,headPreserved:head===originalHead,stagedPreserved:staged===originalStaged,interpretation:'Changed baseline files are listed for review; hashes alone do not prove every hunk is preserved. Original Git status/diffs are retained separately.'};
fs.writeFileSync(path.join(evidence,'preservation-verification.json'),JSON.stringify(report,null,2));
fs.writeFileSync(path.join(evidence,'final-git-status.txt'),execFileSync('git',['status','--short'],{encoding:'utf8'}));
fs.writeFileSync(path.join(evidence,'final-tracked.diff.txt'),execFileSync('git',['diff','--binary'],{encoding:'utf8'}));
console.log(JSON.stringify(report,null,2));
if(missing.length||violations.length||!report.headPreserved||!report.stagedPreserved)process.exitCode=1;
