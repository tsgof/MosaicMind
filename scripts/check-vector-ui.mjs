// Current rendering acceptance: native text/editing plus retained SVG graphics.
import { spawnSync } from 'node:child_process';
const args=process.argv.slice(2).map(arg=>arg==='--negative-control'?'--native-text-negative-control':arg);
const result=spawnSync(process.execPath,['scripts/render-convergence-browser.mjs','native','--functional-only',...args],{stdio:'inherit',windowsHide:true});
process.exit(result.status??1);
