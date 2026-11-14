// Current application CSS only; never scans archives or dependency trees.
// PostCSS 8.5.29 / MIT is already fixed by Vite in package-lock.json.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import postcss from 'postcss';

const files = execFileSync('rg', ['--files', 'src', '-g', '*.css'], { encoding: 'utf8' }).trim().split(/\r?\n/).sort();
const paint =
  /^(?:background(?:-.+)?|border(?:-(?:color|style|width|top|right|bottom|left).*)?|box-shadow|text-shadow|outline(?:-.+)?|list-style(?:-.+)?|content|-webkit-text-fill-color)$/;
const entries = [];
for (const file of files) {
  const root = postcss.parse(fs.readFileSync(file, 'utf8'), { from: file });
  root.walkRules((rule) => {
    const declarations = [];
    for (const node of rule.nodes ?? [])
      if (node.type === 'decl' && paint.test(node.prop))
        declarations.push({ property: node.prop, value: node.value, important: !!node.important });
    if (!declarations.length) return;
    const conditions = [];
    for (let parent = rule.parent; parent; parent = parent.parent)
      if (parent.type === 'atrule') conditions.unshift(`@${parent.name} ${parent.params}`);
    entries.push({
      file: file.replaceAll('\\', '/'),
      line: rule.source.start.line,
      selector: rule.selector,
      conditions,
      declarations,
      status: 'requires-computed-pixel-review',
    });
  });
}
const out = path.resolve('docs/audit/vector-css-' + Date.now());
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(
  path.join(out, 'candidates.json'),
  JSON.stringify(
    {
      parser: 'PostCSS 8.5.29 (MIT, existing Vite dependency)',
      boundary:
        'Static candidates include SVG style sources, invisible layout/semantics and inactive states. These counts are not remaining/completed drawing counts.',
      entries,
    },
    null,
    2,
  ),
);
const groups = files
  .map((file) => ({
    file: file.replaceAll('\\', '/'),
    candidates: entries.filter((entry) => entry.file === file.replaceAll('\\', '/')).length,
  }))
  .filter((group) => group.candidates);
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(groups, null, 2));
console.info(
  JSON.stringify({
    out,
    files: groups.length,
    selectors: entries.length,
    remainingCount: 'not inferred from CSS alone',
  }),
);
