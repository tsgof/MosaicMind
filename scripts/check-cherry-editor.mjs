// Detect accidental upstream/source drift before producing a desktop artifact.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const root = path.resolve('vendor/cherry-editor');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'upstream.json'), 'utf8'));
if (manifest.commit !== 'a1ac3ee9026f0ede92b8abc0897f68b1bd787a8c' || manifest.version !== '0.11.11') throw new Error('Unreviewed Cherry baseline');
for (const file of manifest.files) {
  const target = path.resolve(root, file.path);
  if (!target.startsWith(root + path.sep)) throw new Error('Invalid Cherry manifest path');
  const content = fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n');
  if (crypto.createHash('sha256').update(content).digest('hex') !== file.sha256) throw new Error(`Cherry source drift: ${file.path}`);
}
const host = createRequire(path.resolve('package.json'));
const cherry = createRequire(path.join(root, 'package.json'));
const vim = createRequire(host.resolve('@replit/codemirror-vim'));
for (const name of ['@codemirror/state', '@codemirror/view', '@codemirror/language', '@lezer/common', '@lezer/highlight']) {
  if ([cherry, vim].some(resolve => fs.realpathSync(resolve.resolve(name)) !== fs.realpathSync(host.resolve(name)))) throw new Error(`Duplicate Cherry runtime: ${name}`);
}
console.info(`Cherry ${manifest.version}: ${manifest.files.length} source hashes and shared CodeMirror runtime verified`);
