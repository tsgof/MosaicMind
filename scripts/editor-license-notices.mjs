// Collect the exact installed runtime dependency closure of source editing AND preview.
import fs from 'node:fs';
import path from 'node:path';
const roots = ['@material/material-color-utilities', '@mosaicmind/cherry-editor', '@codemirror/state', '@codemirror/view', '@codemirror/commands', '@codemirror/language', '@codemirror/lang-markdown', '@codemirror/search', '@codemirror/autocomplete', '@lezer/highlight',
  'unified', 'remark-parse', 'remark-gfm', 'remark-math', 'remark-directive', 'micromark-util-types', 'mdast-util-from-markdown', '@lezer/markdown', 'remark-rehype', 'mdast-util-to-hast', 'rehype-katex', 'rehype-sanitize', 'katex', 'mermaid', 'viewerjs', 'lowlight', 'highlight.js', 'decode-named-character-reference', 'jspdf', 'html2canvas', 'docx', 'epub-gen-memory', 'react-colorful', 'turndown', 'turndown-plugin-gfm',
  '@mosaicmind/drawnix', '@plait-board/react-board', '@plait-board/react-text', '@plait/core', '@plait/common', '@plait/draw', '@plait/mind', '@plait/layouts', '@plait/text-plugins', 'slate', 'slate-dom', 'slate-react', 'slate-history', 'mobile-detect', 'classnames', '@floating-ui/react', 'lodash', 'laser-pen', 'diff'];
const seen = new Map();
function collect(name, from = process.cwd()) {
  let parent = path.resolve(from);
  let directory;
  while (true) {
    const candidate = path.join(parent, 'node_modules', name);
    if (fs.existsSync(path.join(candidate, 'package.json'))) { directory = fs.realpathSync(candidate); break; }
    const next = path.dirname(parent);
    if (next === parent) throw new Error(`Cannot resolve license dependency ${name} from ${from}`);
    parent = next;
  }
  if (seen.has(directory)) return;
  const pkg = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
  // khroma 2.1.0 ships the complete MIT license as lowercase "license" but omits SPDX metadata.
  // Both npm artifacts identify Drawnix commit 63584f8; their missing package
  // metadata is covered by that monorepo's preserved root MIT license.
  const drawnixRuntime = ['@plait-board/react-board', '@plait-board/react-text'].includes(name) && pkg.version === '0.4.0-0';
  const declaredLicense = pkg.license ?? (name === 'khroma' || drawnixRuntime ? 'MIT' : undefined);
  // EJS lists Jake for its test script; the browser bundle contains package metadata only.
  if (name === 'jake') return;
  if (!['MIT', 'ISC', '0BSD', 'BSD-3-Clause', 'BSD-2-Clause', '(MIT AND Zlib)', 'Apache-2.0', '(MIT OR GPL-3.0-or-later)', 'Unlicense', '(MPL-2.0 OR Apache-2.0)', 'EPL-2.0 OR GPL-3.0-or-later'].includes(declaredLicense)) throw new Error(`Review license for ${name}: ${declaredLicense}`);
  const license = fs.readdirSync(directory).find(file => /^licen[sc]e(?:\.(?:md|markdown|txt))?$/i.test(file));
  if (!license && !['MIT', 'ISC'].includes(declaredLicense)) throw new Error(`Missing license: ${name}`);
  const copyright = `Copyright (c) ${typeof pkg.author === 'string' ? pkg.author : `${pkg.author?.name ?? name} <${pkg.author?.email ?? ''}>`}`;
  let text = drawnixRuntime ? fs.readFileSync('vendor/drawnix/LICENSE', 'utf8') : license ? fs.readFileSync(path.join(directory, license), 'utf8') : declaredLicense === 'ISC'
    ? `${copyright}\n\nPermission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`
    : `${copyright}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.`;
  if (name === '@mosaicmind/cherry-editor') text += '\n\nAdditional Apache-2.0 source adaptation: Tencent Cherry Markdown 0.11.13 paste bubble, search panel, table size grid and inline cell overlay, commit 3a5868d51ce28634cafbf4259e4ff6e3eb36fb57 (utils/pasteHelper.js, sass/components/bubble.scss, toolbars/searcher/panel-dom.js, sass/components/searcher.scss, toolbars/BubbleTable.js, sass/cherry.scss, utils/tableContentHandler.js, sass/previewer.scss and theme variables). Copyright (C) 2021 Tencent. MosaicMind adapts focus, lifetime, multiline fields, narrow layout, and host positioning; no additional runtime package, fonts or artwork for those adaptations. The preview code folding mask and controls also reuse the 0.11.13 sass/cherry.scss geometry and sass/icons/uEA75-expand.svg and uEA76-unExpand.svg paths. MosaicMind uses host theme colors, semantic keyboard buttons and local view state; no upstream runtime or icon font is added. The footnote preview card adapts the 0.11.13 footnoteHoverHandler.js and sass/previewer.scss card structure and styling. It uses the host sanitized preview, positioning and keyboard lifecycle instead of the upstream HTML-copying handler. Whole-document clipboard copy adapts the 0.11.13 toolbars/hooks/Copy.js toolbar state sequence and sass/icons/uEA51-copy.svg and uEA46-ok.svg paths. It uses the host snapshot and safe HTML serialization without the upstream image conversion or live preview HTML. The code language selector adapts utils/code-preview-language-setting.js option order and sass/cherry.scss native select styling, including the chevron. MosaicMind binds the selection to a fixed source range instead of using the upstream DOM write-back. Code body editing adapts the original CodeMirror overlay from utils/codeBlockContentHandler.js, sass/previewer.scss and the sass/icons/uEA5C-edit.svg pencil path. MosaicMind preserves source delimiters and uses its own checked typing and composition lifecycle. Mermaid read-only tabs adapt CodeBlock.js $buildMermaidSourceToolbarContainer and the sass/markdown.scss switch geometry and semantic theme values; MosaicMind retains its sanitized image pipeline and adds keyboard tab semantics. The formula copy bubble adapts the LaTeX branch of utils/formulaUtilsHandler.js and sass/formula_utils_bubble.scss; the host supplies parsed source, clipboard handling and keyboard focus. No image export or MathJax dependency is included. History line-diff rows, preview border and addition/removal summary styles adapt packages/client/src/components/ui/VersionHistoryDialog.tsx from desktop 0.5.3 at the same commit. MosaicMind uses existing snapshot and restore semantics, a bounded line comparison, responsive article and accessible text labels; no Vue or upstream file/history runtime is included. The mobile preview adapts Cherry Markdown 0.11.13 sass/cherry.scss sidebar and mobile canvas geometry and sass/icons/uEA52-phone.svg. The host keeps its preview tree, scroll owner and local mode controls.';
  if (name === 'jszip') text = text.split('GPL version 3')[0];
  text = text.replace(/[ \t]+$/gm, '').trimEnd();
  if (name === 'pako') text += '\n\n' + fs.readFileSync(path.join(directory, 'lib/zlib/deflate.js'), 'utf8').split('const {')[0];
  seen.set(directory, { name, version: pkg.version, license: declaredLicense, text });
  Object.keys(pkg.dependencies ?? {}).forEach(dependency => collect(dependency, directory));
}
roots.forEach(name => collect(name));
const packages = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
fs.mkdirSync('public', { recursive: true });
fs.writeFileSync('public/EDITOR-THIRD-PARTY-NOTICES.txt', 'MosaicMind Markdown source editor, safe preview and mindmap export — third-party notices\nGenerated by node scripts/editor-license-notices.mjs\n\n' + packages.map(pkg => `${pkg.name} ${pkg.version} (${pkg.license})\n${pkg.text}`).join('\n\n'));
if (!process.argv.includes('--quiet')) console.log(JSON.stringify(packages.map(({ text: _text, ...metadata }) => metadata), null, 2));
