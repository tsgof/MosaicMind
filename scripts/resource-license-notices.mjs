// Native raster decoding and existing SQL/hash crates, including the selected runtime closure.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const metadata = JSON.parse(execFileSync('cargo', ['metadata', '--manifest-path', 'src-tauri/Cargo.toml', '--format-version', '1', '--offline', '--filter-platform', 'x86_64-pc-windows-msvc'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
const nodes = new Map(metadata.resolve.nodes.map(node => [node.id, node]));
const selected = new Set();
function visit(id) { if (selected.has(id)) return; selected.add(id); for (const dependency of nodes.get(id)?.deps ?? []) if (dependency.dep_kinds.some(kind => kind.kind === null)) visit(dependency.pkg); }
for (const pkg of metadata.packages) if (['image', 'sha2', 'sqlx', 'base64'].includes(pkg.name)) visit(pkg.id);
const reviewed = new Set(['0BSD OR MIT OR Apache-2.0', 'MIT OR Apache-2.0', 'MIT', 'Apache-2.0 OR MIT', 'Apache-2.0', 'Zlib OR Apache-2.0 OR MIT', 'Unlicense OR MIT', 'Apache-2.0/MIT', 'Zlib', 'Unicode-3.0', 'MIT OR Zlib OR Apache-2.0', 'BSD-3-Clause OR Apache-2.0', 'MIT/Apache-2.0', 'MIT OR Apache-2.0 OR LGPL-2.1-or-later', 'Apache-2.0 OR BSL-1.0', 'BSD-3-Clause', '(MIT OR Apache-2.0) AND Unicode-3.0', 'Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT', 'Apache-2.0 OR BSL-1.0 OR MIT', 'BSD-2-Clause OR Apache-2.0 OR MIT', 'MIT OR Apache-2.0 OR Zlib']);
const packages = metadata.packages.filter(pkg => selected.has(pkg.id)).sort((a, b) => a.name.localeCompare(b.name)).map(pkg => {
  if (!reviewed.has(pkg.license)) throw new Error(`Unreviewed native resource license: ${pkg.name} ${pkg.license}`);
  const directory = path.dirname(pkg.manifest_path);
  let licenses = fs.readdirSync(directory).filter(file => /^(?:licen[sc]e|copying)(?:[-_.].*)?$/i.test(file) && fs.statSync(path.join(directory, file)).isFile());
  if (fs.existsSync(path.join(directory, 'LICENSES'))) licenses.push(...fs.readdirSync(path.join(directory, 'LICENSES')).filter(file => fs.statSync(path.join(directory, 'LICENSES', file)).isFile()).map(file => path.join('LICENSES', file)));
  if (pkg.license_file && !licenses.includes(pkg.license_file)) licenses.push(pkg.license_file);
  if (!licenses.length) throw new Error(`Missing native resource license text: ${pkg.name}`);
  return { name: pkg.name, version: pkg.version, license: pkg.license, text: licenses.map(file => fs.readFileSync(path.join(directory, file), 'utf8')).join('\n\n') };
});
fs.mkdirSync('public', { recursive: true });
fs.writeFileSync('public/RESOURCE-THIRD-PARTY-NOTICES.txt', 'MosaicMind managed images and attachments — native third-party notices\nFor multi-licensed crates we use the MIT/Apache/BSD permissive option; Unicode data retains Unicode terms.\n\n' + packages.map(pkg => `${pkg.name} ${pkg.version} (${pkg.license})\n${pkg.text}`).join('\n\n'));
if (!process.argv.includes('--quiet')) console.log(JSON.stringify(packages.map(({ text: _text, ...pkg }) => pkg), null, 2));
