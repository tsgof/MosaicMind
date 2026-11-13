import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.mkdirSync(path.join(root, 'docs/audit'), { recursive: true });
const evidence = fs.mkdtempSync(path.join(root, 'docs/audit/file-size-hook-'));
const emptyConfig = path.join(evidence, 'empty-git-config');
fs.writeFileSync(emptyConfig, '');
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('GIT_'))),
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: emptyConfig,
  GIT_TERMINAL_PROMPT: '0',
};
let sequence = 0;
console.info(`Hook evidence: ${evidence}`);

function fixture(seed = {}) {
  const directory = path.join(evidence, String(++sequence).padStart(2, '0'));
  fs.mkdirSync(directory);
  let command = 0;
  function git(args, expected = 0) {
    const result = spawnSync('git', args, { cwd: directory, env, encoding: 'utf8', timeout: 30_000 });
    if (result.error) throw result.error;
    const log = String(++command).padStart(2, '0');
    fs.writeFileSync(path.join(evidence, `${sequence}-${log}.log`), JSON.stringify({ args, ...result }, null, 2));
    if (expected !== null) assert.equal(result.status, expected, result.stdout + result.stderr);
    return result;
  }
  function write(name, content) {
    const target = path.join(directory, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  git(['init', '--quiet']);
  git(['config', '--local', 'user.name', 'MosaicMind hook fixture']);
  git(['config', '--local', 'user.email', 'hook-fixture@example.invalid']);
  git(['config', '--local', 'commit.gpgsign', 'false']);
  git(['config', '--local', 'core.autocrlf', 'false']);
  git(['config', '--local', 'core.hooksPath', '.unused-hooks']);
  for (const [name, content] of Object.entries(seed)) write(name, content);
  git(['add', '--all']);
  git(['commit', '--quiet', '--allow-empty', '-m', 'Synthetic fixture baseline']);
  for (const name of ['.githooks/pre-commit', '.githooks/.gitattributes', 'scripts/check-file-size.mjs']) {
    write(name, fs.readFileSync(path.join(root, name)));
  }
  fs.chmodSync(path.join(directory, '.githooks/pre-commit'), 0o755);
  git(['config', '--local', 'core.hooksPath', '.githooks']);
  git(['add', '--', '.githooks', 'scripts/check-file-size.mjs']);
  git(['commit', '--quiet', '-m', 'Enable actual file size hook']);
  function commit(expected = 0) {
    return git(['commit', '--quiet', '--allow-empty', '-m', 'Synthetic hook verification'], expected);
  }
  function rejected(result, name) {
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.ok(result.stderr.includes('[file-size]'), result.stderr);
    assert.ok(result.stderr.includes(JSON.stringify(name)), result.stderr);
    assert.match(result.stderr, /20000/);
    assert.match(result.stderr, /拆/);
  }
  return { directory, git, write, commit, rejected };
}

test('actual commit allows 20,000 bytes and rejects 20,001 bytes', () => {
  const f = fixture();
  f.write('boundary.ts', 'x'.repeat(20_000));
  f.git(['add', '--', 'boundary.ts']);
  f.commit();
  f.write('boundary.ts', 'x'.repeat(20_001));
  f.git(['add', '--', 'boundary.ts']);
  const before = f.git(['rev-parse', 'HEAD']).stdout;
  const result = f.commit(null);
  f.rejected(result, 'boundary.ts');
  assert.match(result.stderr, /20001/);
  assert.equal(f.git(['rev-parse', 'HEAD']).stdout, before);
});

test('splitting a rejected file makes the real commit pass', () => {
  const f = fixture();
  f.write('large.ts', 'x'.repeat(20_001));
  f.git(['add', '--', 'large.ts']);
  f.rejected(f.commit(null), 'large.ts');
  fs.unlinkSync(path.join(f.directory, 'large.ts'));
  f.write('first.ts', 'x'.repeat(10_000));
  f.write('second.ts', 'x'.repeat(10_001));
  f.git(['add', '--all']);
  f.commit();
});

test('a smaller unstaged version cannot hide a large staged blob', () => {
  const f = fixture();
  f.write('staged.ts', 'x'.repeat(20_001));
  f.git(['add', '--', 'staged.ts']);
  f.write('staged.ts', 'small');
  f.rejected(f.commit(null), 'staged.ts');
});

test('an oversized unstaged version does not block a small staged blob', () => {
  const f = fixture();
  f.write('staged.ts', 'small');
  f.git(['add', '--', 'staged.ts']);
  f.write('staged.ts', 'x'.repeat(20_001));
  f.commit();
  assert.equal(f.git(['show', 'HEAD:staged.ts']).stdout, 'small');
  assert.equal(fs.statSync(path.join(f.directory, 'staged.ts')).size, 20_001);
});

test('unchanged legacy large files do not block unrelated commits', () => {
  const f = fixture({ 'legacy.ts': 'x'.repeat(20_001) });
  f.write('small.ts', 'small');
  f.git(['add', '--', 'small.ts']);
  f.commit();
});

test('modifying an existing oversized file is rejected', () => {
  const f = fixture({ 'legacy.ts': 'x'.repeat(20_001) });
  f.write('legacy.ts', 'y'.repeat(20_001));
  f.git(['add', '--', 'legacy.ts']);
  f.rejected(f.commit(null), 'legacy.ts');
});

test('renaming an oversized file is rejected, including spaces and Unicode', () => {
  const f = fixture({ 'legacy.ts': 'x'.repeat(20_001) });
  const target = '目录 renamed file.ts';
  f.git(['mv', '--', 'legacy.ts', target]);
  f.rejected(f.commit(null), target);
});

test('renaming a small file is allowed', () => {
  const f = fixture({ 'old.ts': 'small' });
  f.git(['mv', '--', 'old.ts', 'new name.ts']);
  f.commit();
});

test('deleting a legacy oversized file is allowed', () => {
  const f = fixture({ 'legacy.ts': 'x'.repeat(20_001) });
  f.git(['rm', '--', 'legacy.ts']);
  f.commit();
});

test('Git binary blobs are exempt', () => {
  const f = fixture();
  f.write('image.bin', Buffer.alloc(30_000));
  f.git(['add', '--', 'image.bin']);
  f.commit();
});

test('vendor, lockfiles and explicitly generated artifacts are exempt', () => {
  const f = fixture();
  const names = [
    'vendor/upstream/index.ts',
    'tooling/lint/package-lock.json',
    'Cargo.lock',
    'dist/bundle.js',
    'src-tauri/gen/schema.json',
    'docs/verification/synthetic-results.json',
    'docs/verification/checks.json',
    'public/EDITOR-THIRD-PARTY-NOTICES.txt',
    'docs/mcp/capabilities.csv',
    'src/application/__snapshots__/markdownTocTool.test.ts.snap',
  ];
  for (const name of names) f.write(name, 'x'.repeat(20_001));
  f.git(['add', '--all']);
  f.commit();
});

test('handwritten Markdown and JSON are still checked', () => {
  for (const name of ['docs/plan.md', 'docs/development-tasks.json', 'docs/mcp/handwritten.csv', 'src/application/__snapshots__/handwritten.ts']) {
    const f = fixture();
    f.write(name, 'x'.repeat(20_001));
    f.git(['add', '--', name]);
    f.rejected(f.commit(null), name);
  }
});

test('an empty staged diff ignores untracked large files', () => {
  const f = fixture();
  f.write('untracked.ts', 'x'.repeat(20_001));
  f.commit();
});

test('filenames starting with a dash are checked as filenames', () => {
  const f = fixture();
  f.write('--large.ts', 'x'.repeat(20_001));
  f.git(['add', '--', '--large.ts']);
  f.rejected(f.commit(null), '--large.ts');
});

test('the limit counts UTF-8 bytes rather than characters', () => {
  const f = fixture();
  f.write('unicode.ts', '中'.repeat(6_667));
  f.git(['add', '--', 'unicode.ts']);
  const result = f.commit(null);
  f.rejected(result, 'unicode.ts');
  assert.match(result.stderr, /20001/);
});

test('partial commits honor the commit-specific index and preserve other staging', () => {
  const f = fixture({ 'small.ts': 'before' });
  f.write('large.ts', 'x'.repeat(20_001));
  f.git(['add', '--', 'large.ts']);
  f.write('small.ts', 'after');
  f.git(['commit', '--quiet', '-m', 'Commit only selected file', '--only', '--', 'small.ts']);
  assert.equal(f.git(['show', 'HEAD:small.ts']).stdout, 'after');
  assert.equal(f.git(['diff', '--cached', '--name-only']).stdout.trim(), 'large.ts');
  f.rejected(f.commit(null), 'large.ts');
});
