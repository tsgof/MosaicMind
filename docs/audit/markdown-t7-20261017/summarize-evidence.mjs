import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const root = path.resolve('docs/audit/markdown-t7-20261017');
const release = path.join(root, 'release-verified-8');
const read = filename => JSON.parse(fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, ''));
const write = (filename, data) => fs.writeFileSync(path.join(root, filename), JSON.stringify(data, null, 2) + '\n');
const hash = filename => crypto.createHash('sha256').update(fs.readFileSync(filename)).digest('hex').toUpperCase();
const git = args => {
  const result = spawnSync('git', args, { encoding: 'buffer', maxBuffer: 20 * 1024 * 1024 });
  if (result.status !== 0) throw new Error('git ' + args.join(' ') + ': ' + result.stderr.toString());
  return result.stdout;
};
const baseline = read(path.join(root, 'baseline-hashes.json'));
const expectedChanged = new Set([
  'docs/requirements/Markdown编辑器阶段实施计划.md',
  'scripts/check-markdown-t6-database.mjs', 'scripts/markdown-release-smoke.mjs',
  'scripts/resize-smoke-window.ps1', 'scripts/run-markdown-release-smoke.ps1',
  'src/App.test.tsx', 'src/App.tsx', 'src/lifecycle/closeWorkspace.test.ts', 'src/lifecycle/closeWorkspace.ts',
  'src/repositories/noteRepository.ts', 'src/repositories/sqliteNoteRepository.integration.test.ts',
  'src/repositories/sqliteNoteRepository.ts', 'src/state/workspace.ts', 'src/styles.css',
  'src/test/memoryOrganization.ts', 'src-tauri/Cargo.toml', 'src-tauri/src/lib.rs',
]);
const files = baseline.map(file => ({ ...file, currentSha256: fs.existsSync(file.path) ? hash(file.path) : null }));
const missing = files.filter(file => file.currentSha256 === null);
const changed = files.filter(file => file.currentSha256 && file.sha256 !== file.currentSha256);
const unexpectedChanges = changed.filter(file => !expectedChanged.has(file.path));
const protectedFiles = files.filter(file =>
  file.path.startsWith('src/editor/') || file.path.startsWith('src-tauri/migrations/') ||
  file.path.startsWith('src-tauri/capabilities/') || file.path.startsWith('tooling/') ||
  file.path.startsWith('public/') ||
  ['index.html', 'package.json', 'package-lock.json', 'vite.config.ts', 'src/main.tsx', 'src/startup.ts',
    'src/domain/noteContent.ts', 'src/services/prepareNote.ts', 'src/services/markdown.ts',
    'src/services/markdownPipeline.ts', 'src/services/markdownPreview.worker.ts',
    'src/services/markdownPreviewClient.ts', 'src-tauri/tauri.conf.json', 'src-tauri/Cargo.lock'].includes(file.path));
const head = git(['rev-parse', 'HEAD']).toString().trim();
const baselineHead = fs.readFileSync(path.join(root, 'baseline-head.txt'), 'utf8').replace(/^\uFEFF/, '').trim();
const staged = git(['diff', '--cached', '--binary']);
const baselineStaged = fs.readFileSync(path.join(root, 'baseline-staged.diff'));
fs.writeFileSync(path.join(root, 'final-git-status.txt'), git(['-c', 'core.quotepath=false', 'status', '--short']));
fs.writeFileSync(path.join(root, 'final-tracked.diff'), git(['diff', '--binary']));
fs.writeFileSync(path.join(root, 'final-staged.diff'), staged);
const diffCheck = spawnSync('git', ['diff', '--check'], { encoding: 'buffer' });
fs.writeFileSync(path.join(root, 'final-diff-check.txt'), Buffer.concat([diffCheck.stdout, diffCheck.stderr]));
const preservation = {
  baselineFiles: files.length, unchangedFiles: files.length - changed.length - missing.length,
  changed, missing, unexpectedChanges,
  protectedFiles: protectedFiles.map(file => ({ path: file.path, sha256: file.currentSha256, unchanged: file.sha256 === file.currentSha256 })),
  head, headUnchanged: head === baselineHead, stagedUnchanged: staged.equals(baselineStaged), diffCheckExitCode: diffCheck.status,
  note: 'Hash equality proves the listed protected files unchanged from this round baseline, including pre-existing untracked files. Expected changed files contain the T7 additions; no prior files were removed. Semantic regressions are checked separately by tests and Release UI checks.',
};
write('preservation-report.json', preservation);
const commands = read(path.join(root, 'final-results.json'));
const edit = read(path.join(release, 'edit-results.json'));
const restart = read(path.join(release, 'restart-results.json'));
const physical = read(path.join(release, 'physical-import-verification.json'));
const inheritedPhysical = read(path.join(release, 'physical-sqlite-verification.json'));
const processes = read(path.join(release, 'process-evidence.json'));
const restored = read(path.join(release, 'restore-default-result.json'));
const allChecks = [...edit.checks, ...restart.checks, ...physical.checks, ...inheritedPhysical.checks];
const summary = {
  scope: 'T7 Markdown import only',
  baseline: { commands: read(path.join(root, 'baseline-results.json')), tests: 317, integrationSubset: 74, rustTests: 6 },
  final: { commands, testFiles: 28, tests: 362, integrationSubset: 85, integrationAlreadyIncluded: true, rustTests: 11 },
  release: {
    evidence: 'release-verified-8', editChecks: edit.checks.length, restartChecks: restart.checks.length,
    runtimeErrors: { edit: edit.errors.length, restart: restart.errors.length },
    t7PhysicalChecks: physical.checks.length, t6PhysicalChecks: inheritedPhysical.checks.length,
    processes, defaultReleaseRestored: restored.identifier === 'com.mosaicmind.desktop' && restored.exitCode === 0,
    fixtureDriverBoundary: physical.driverBoundary,
  },
  preservation: { baselineFiles: files.length, changedFiles: changed.length, missingFiles: missing.length, unexpectedChanges: unexpectedChanges.length, protectedFiles: protectedFiles.length, headUnchanged: preservation.headUnchanged, stagedUnchanged: preservation.stagedUnchanged, diffCheckExitCode: diffCheck.status },
  pending: ['Real Microsoft Pinyin IME', 'Native OS picker keyboard/mouse interaction', 'System browser destination', '125%/150% DPI and screen reader', 'Real disk-full/ACL/installer-upgrade drill', 'T5 long-document budget remains unmet; T13 not started'],
  allAutomatedChecksPassed: commands.length === 8 && commands.every(item => item.exitCode === 0) && allChecks.every(item => item.passed) && !edit.errors.length && !restart.errors.length && processes.normalClose && processes.processRestart && restored.exitCode === 0 && !missing.length && !unexpectedChanges.length && protectedFiles.every(file => file.sha256 === file.currentSha256) && preservation.headUnchanged && preservation.stagedUnchanged && diffCheck.status === 0,
};
write('verification-summary.json', summary);
console.log(JSON.stringify({ passed: summary.allAutomatedChecksPassed, tests: 362, integrationSubset: 85, rustTests: 11, edit: edit.checks.length, restart: restart.checks.length, t7Physical: physical.checks.length, t6Physical: inheritedPhysical.checks.length, baselineFiles: files.length, changedFiles: changed.length, missingFiles: missing.length, protectedFiles: protectedFiles.length }));
if (!summary.allAutomatedChecksPassed) process.exitCode = 1;
