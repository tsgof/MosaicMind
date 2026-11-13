import { execFileSync } from 'node:child_process';

const limit = 20_000;
const generatedReports = new Set([
  // Reproduced byte-for-byte by scripts/mcp-capabilities.py --check.
  'docs/mcp/capabilities.csv',
  'docs/verification/checks.json',
  'docs/verification/t14-checks.json',
  'docs/verification/performance-summary.json',
  'docs/verification/verification-summary.json',
  'docs/verification/package-final-result.json',
]);

function exempt(name) {
  return (
    /^(?:vendor|dist|output|coverage|docs\/audit|src-tauri\/(?:target|gen))\//.test(name) ||
    /(?:^|\/)node_modules\//.test(name) ||
    /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|Cargo\.lock)$/.test(
      name,
    ) ||
    /^public\/(?:EDITOR|RESOURCE)-THIRD-PARTY-NOTICES\.txt$/.test(name) ||
    // Vitest writes these golden serialization baselines; handwritten tests are checked.
    /^src\/.*\/__snapshots__\/[^/]+\.test\.tsx?\.snap$/.test(name) ||
    /^docs\/verification\/[^/]+-results\.json$/.test(name) ||
    generatedReports.has(name)
  );
}

function git(args, input) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    ...(input === undefined ? {} : { input }),
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function check() {
  // NUL delimiters preserve spaces, tabs and newlines in Git filenames.
  const changes = git([
    'diff',
    '--cached',
    '--numstat',
    '--no-renames',
    '--no-ext-diff',
    '--no-textconv',
    '--diff-filter=ACMT',
    '-z',
    '--',
  ]);
  const names = changes
    .split('\0')
    .filter(Boolean)
    .flatMap((record) => {
      const first = record.indexOf('\t');
      const second = record.indexOf('\t', first + 1);
      if (first < 0 || second < 0) throw new Error('无法读取暂存区文件列表。');
      const name = record.slice(second + 1);
      return record.slice(0, first) === '-' || exempt(name) ? [] : [name];
    });
  if (!names.length) return;

  const entries = new Map(
    git(['ls-files', '--stage', '-z', '--'])
      .split('\0')
      .filter(Boolean)
      .map((record) => {
        const tab = record.indexOf('\t');
        const [mode, oid, stage] = record.slice(0, tab).split(' ');
        if (tab < 0 || !oid || stage !== '0') throw new Error('暂存区包含无法确认的文件或未解决冲突。');
        return [record.slice(tab + 1), { mode, oid }];
      }),
  );
  const files = names.flatMap((name) => {
    const entry = entries.get(name);
    if (!entry) throw new Error(`暂存区文件已改变：${JSON.stringify(name)}，请重新暂存后重试。`);
    return entry.mode === '100644' || entry.mode === '100755' ? [{ name, oid: entry.oid }] : [];
  });
  if (!files.length) return;

  // Query index blob sizes so unstaged edits cannot hide an oversized commit.
  const oids = [...new Set(files.map((file) => file.oid))];
  const sizes = new Map(
    git(['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], oids.join('\n') + '\n')
      .trim()
      .split('\n')
      .map((line) => {
        const [oid, type, rawSize] = line.trim().split(' ');
        const size = Number(rawSize);
        if (!oid || type !== 'blob' || !Number.isSafeInteger(size) || size < 0)
          throw new Error('无法核实暂存区 blob 大小。');
        return [oid, size];
      }),
  );
  let rejected = false;
  for (const file of files) {
    const size = sizes.get(file.oid);
    if (size === undefined) throw new Error(`无法核实文件大小：${JSON.stringify(file.name)}`);
    if (size <= limit) continue;
    rejected = true;
    console.error(
      `[file-size] ${JSON.stringify(file.name)}：${size} 字节（约 ${Math.ceil(size / 4)} token），上限 ${limit} 字节。请按功能拆成多个文件，再重新暂存并提交。`,
    );
  }
  if (rejected) process.exitCode = 1;
}

try {
  check();
} catch (error) {
  console.error(`[file-size] 检查失败：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
