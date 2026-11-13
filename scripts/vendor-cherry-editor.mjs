// Reproduce the reviewed source closure from a checkout of the pinned upstream commit.
// No network access or source generation is needed during application builds.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const commit = 'a1ac3ee9026f0ede92b8abc0897f68b1bd787a8c';
const checkout = path.resolve(process.argv[2] ?? 'docs/audit/cherry-source-2026-11-09');
if (execFileSync('git', ['rev-parse', 'HEAD'], { cwd: checkout, encoding: 'utf8' }).trim() !== commit) throw new Error('Cherry source commit mismatch');
const source = path.join(checkout, 'packages/cherry-markdown/src');
const destination = path.resolve('vendor/cherry-editor');
const visited = new Set();
const files = [];
const imports = /((?:from\s*|import\s*\()(['"]))([@.][^'"\n]+)\2/g;
function copy(relative) {
  if (visited.has(relative)) return;
  visited.add(relative);
  const original = fs.readFileSync(path.join(source, relative), 'utf8').replace(/\r\n/g, '\n');
  let content = original.replace(imports, (all, prefix, quote, specifier) => {
    if (!specifier.startsWith('@/') && !specifier.startsWith('.')) return all;
    const dependency = specifier.startsWith('@/') ? specifier.slice(2) : path.posix.join(path.posix.dirname(relative), specifier);
    const resolved = dependency.endsWith('.js') ? dependency : `${dependency}.js`;
    // JSDoc import('../types/editor') is not a runtime dependency.
    if (!fs.existsSync(path.join(source, resolved)) && dependency.includes('types/')) return all;
    copy(resolved);
    let rewritten = path.posix.relative(path.posix.dirname(relative), resolved);
    if (!rewritten.startsWith('.')) rewritten = `./${rewritten}`;
    return `${prefix}${rewritten}${quote}`;
  });
  if (relative === 'Editor.js') {
    const anchor = '  refresh() {';
    if (content.split(anchor).length !== 2) throw new Error('Cherry host patch anchor changed');
    content = content.replace(anchor, `  // MosaicMind modification: install source/IME/security policy before the first transaction.
  // This standalone entry deliberately has no Cherry preview, upload or DOM event callbacks.
  initHost(parent, source, extensions) {
    if (this.isDestroyed || this.editor) throw new Error('Cherry editor already initialized or disposed');
    const view = new EditorView({
      parent,
      state: EditorState.create({ doc: source, extensions: [extensions, Prec.lowest(cachedCherryHighlighting)] }),
    });
    this.editor = new CM6Adapter(view, this.vimCompartment, this.readOnlyCompartment, this.historyCompartment);
    return view;
  }

${anchor}`);
  }
  const target = path.join(destination, 'src', relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  files.push({ path: `src/${relative}`, upstreamSha256: crypto.createHash('sha256').update(original).digest('hex'), sha256: crypto.createHash('sha256').update(content).digest('hex') });
}
copy('Editor.js');
fs.copyFileSync(path.join(checkout, 'LICENSE'), path.join(destination, 'LICENSE'));
fs.writeFileSync(path.join(destination, 'upstream.json'), JSON.stringify({ repository: 'https://github.com/Tencent/cherry-markdown', commit, version: '0.11.11', files: files.sort((a,b) => a.path.localeCompare(b.path)) }, null, 2) + '\n');
console.info(`Vendored ${files.length} Cherry source files at ${commit}`);
