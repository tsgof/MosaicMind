// Reproducible narrow patch of the npm artifact, never the upstream web app.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const upstream = 'docs/audit/drawnix-upstream';
fs.mkdirSync(upstream, { recursive: true });
const tarball = upstream + '/drawnix-drawnix-0.4.0-0.tgz';
const integrity = 'sha512-mR3XbWbGy+nU1vD5iQhgM8bUsTQAaoQXK5+kT1gbY5WLegQxOnjC9wQfdBfsKqQU+deP+ieMEDQAy7riW/CIoA==';
if (!fs.existsSync(tarball)) {
  const response = await fetch('https://registry.npmjs.org/@drawnix/drawnix/-/drawnix-0.4.0-0.tgz');
  if (!response.ok) throw Error('Pinned Drawnix artifact download failed');
  fs.writeFileSync(tarball, Buffer.from(await response.arrayBuffer()));
}
if ('sha512-' + createHash('sha512').update(fs.readFileSync(tarball)).digest('base64') !== integrity) throw Error('Drawnix artifact integrity mismatch');
execFileSync('tar', ['-xf', tarball, '-C', upstream]);
const source = 'docs/audit/drawnix-upstream/package/index.mjs';
let code = fs.readFileSync(source, 'utf8');
function replace(from, to) {
  if (!code.includes(from)) throw Error(`Drawnix upstream changed: ${from.slice(0, 70)}`);
  code = code.replace(from, to);
}
replace('  tutorial: u = !1\n', '  tutorial: u = !1,\n  hostPlugins = [],\n  hostOptions = {},\n  hostManaged = false\n');
replace('    themeColors: an\n', '    themeColors: an,\n    ...hostOptions\n');
replace('    Ya(f)\n', '    Ya(f),\n    ...hostPlugins\n');
// Upstream menu includes browser file IO, destructive clear and external links.
// The host supplies equivalent file controls with native grants and receipts.
replace('/* @__PURE__ */ o(ka, {})', 'hostManaged ? null : /* @__PURE__ */ o(ka, {})');
replace('}, Bn = async (e) => {\n  const t = await fn({', '}, Bn = async (e) => {\n  if (e.hostSelectImage) return e.hostSelectImage();\n  const t = await fn({');
replace('const e = N(), { t } = D(), n = b.getBoardContainer(e), [r, i] = M(!1);', 'const e = N(), { t } = D(), n = b.getBoardContainer(e), [r, i] = M(!1);\n  if (e.hostManaged) return null;');
replace('/* @__PURE__ */ o($a, { container: k.current })', 'hostManaged ? null : /* @__PURE__ */ o($a, { container: k.current })');
replace('await import("@plait-board/mermaid-to-drawnix")', 'await Promise.reject(new Error("Mermaid conversion is not part of the hosted editor"))');
replace('await import("@plait-board/markdown-to-drawnix")', 'await Promise.reject(new Error("Markdown conversion requires a separate host import workflow"))');
fs.writeFileSync('vendor/drawnix/index.mjs', code);

const css = fs.readFileSync('docs/audit/drawnix-upstream/package/index.css', 'utf8');
if (!css.includes('var(-default-button-size)')) throw Error('Drawnix CSS upstream changed');
fs.writeFileSync('vendor/drawnix/index.css', css.replaceAll('var(-default-button-size)', 'var(--default-button-size)').replace(/:export\{[^}]*\}/g, ''));
fs.writeFileSync('vendor/drawnix/react-board.css', fs.readFileSync('node_modules/@plait-board/react-board/index.css'));
