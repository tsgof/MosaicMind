import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const root = 'docs/audit/markdown-t9-20261017';
const baseline = JSON.parse(fs.readFileSync(`${root}/baseline-hashes.json`, 'utf8'));
const changed = [], missing = [], unchanged = [];
for (const [file, before] of Object.entries(baseline)) {
  if (!fs.existsSync(file)) { missing.push(file); continue; }
  const after = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (before === after) unchanged.push(file); else changed.push({ file, before, after });
}
const protectedFiles = ['package.json', 'package-lock.json', 'src-tauri/Cargo.toml', 'src-tauri/Cargo.lock', 'index.html', 'vite.config.ts', 'src-tauri/tauri.conf.json', 'src/main.tsx', 'src/startup.ts', 'src/editor/documentSession.ts', 'src/editor/saveCoordinator.ts', 'src/services/markdownPreview.worker.ts', 'src/services/markdownPreviewSchema.ts', 'src/repositories/sqliteNoteRepository.ts', ...Object.keys(baseline).filter(f => f.startsWith('src-tauri/migrations/'))];
const protectedChecks = protectedFiles.map(file => ({ file, presentInBaseline: !!baseline[file], unchanged: unchanged.includes(file) }));
for (const file of ['src/ai/providerAdapter.ts', 'src/ai/schema.ts', 'src/ai/schemaDefinitions.ts', 'tooling/aiValidators.ts', 'src/aiValidators.d.ts', 'src/editor/sourceHistory.ts', 'src/services/markdown.ts', 'src/domain/noteContent.ts', 'src/services/prepareNote.ts', 'src/repositories/libraryRepository.ts', 'src/services/assetStorage.ts']) protectedChecks.push({ file, presentInBaseline: !!baseline[file], unchanged: unchanged.includes(file) });
const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const baselineHead = fs.readFileSync(`${root}/baseline-head.txt`, 'utf8').trim();
const stagedUnchanged = execFileSync('git', ['diff', '--cached', '--binary']).equals(fs.readFileSync(`${root}/baseline-staged.txt`));
const result = { baselineCount: Object.keys(baseline).length, unchangedCount: unchanged.length, changed, missing, protectedChecks, headUnchanged: head === baselineHead, stagedUnchanged, head, interpretation: 'Hashes identify untouched original files; intentional changed files are listed for hunk review against the preserved baseline Git diff. No hash report alone proves every original hunk survived.' };
fs.writeFileSync(`${root}/preservation.json`, JSON.stringify(result, null, 2));
fs.writeFileSync(`${root}/final-status.txt`, execFileSync('git', ['status', '--short']));
fs.writeFileSync(`${root}/final-tracked.diff`, execFileSync('git', ['diff', '--binary']));
console.log(JSON.stringify(result, null, 2));
if (missing.length || !result.headUnchanged || !stagedUnchanged || protectedChecks.some(c => !c.presentInBaseline || !c.unchanged)) process.exitCode = 1;
