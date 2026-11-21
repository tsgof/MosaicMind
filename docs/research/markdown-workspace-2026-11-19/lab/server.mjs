import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { fullWorkbenchEntry, syntheticArticle } from '../../../../scripts/ui-workbench-fixture.mjs';
import { note } from './note.mjs';

export const lab = '/docs/research/markdown-workspace-2026-11-19/lab';
export const out = path.resolve('docs/audit/markdown-workspace-lab');
const fixture = '/docs/audit/markdown-workspace-lab/fixture';
const here = path.dirname(fileURLToPath(import.meta.url));
const variants = '0ABCD';
export async function start(port = 0) {
  fs.mkdirSync(path.join(out, 'fixture'), { recursive: true });
  const entry = path.join(out, 'fixture/index.html');
  const html = fs.readFileSync(path.join(here, 'index.html'), 'utf8');
  fs.writeFileSync(
    entry,
    html.replace('<!--application-->', '<div id="root"></div><script type="module" src="./entry.tsx"></script>'),
  );
  const baseEntry = fullWorkbenchEntry();
  if (!baseEntry.includes(JSON.stringify(syntheticArticle))) throw Error('夹具已变，未启动研究会话。');
  const code =
    baseEntry
      .replace(
        JSON.stringify(syntheticArticle),
        `new URLSearchParams(location.search).get('scene')==='empty'?'':${JSON.stringify(note)}`,
      )
      .replace('Cherry Markdown · 合成文档', '写入协议复核') +
    "\nimport('" +
    lab +
    "/scene.js');";
  fs.writeFileSync(path.join(out, 'fixture/entry.tsx'), code);
  const server = await createServer({
    cacheDir: path.join(out, 'vite-cache'),
    plugins: [
      {
        name: 'research-only-chrome',
        enforce: 'pre',
        transform(text, id) {
          if (!id.replaceAll('\\', '/').endsWith('/src/editor/cherry/CherryEditorPanel.tsx')) return;
          const a = text.indexOf('    <VectorBox copy as="div" className="editor-toolbar"'),
            b = text.indexOf("    {mode === 'preview' && model.readingFind", a);
          if (a < 0 || b < 0) throw Error('正文宿主已变；请重新核对基线，而不是猜挂载点。');
          return (
            `import {LabChrome,variant} from '${lab}/Chrome.tsx';\n` +
            text.slice(0, a) +
            '    {variant ? <LabChrome model={model}/> : <>\n' +
            text.slice(a, b) +
            '</>}\n' +
            text
              .slice(b)
              .replace(
                "{(mode === 'source' || mode === 'split')",
                "{!variant && (mode === 'source' || mode === 'split')",
              )
          );
        },
      },
    ],
    optimizeDeps: { entries: [entry], include: ['@floating-ui/react'] },
    server: {
      host: '127.0.0.1',
      port,
      strictPort: true,
      hmr: false,
      watch: { ignored: ['**/docs/audit/**', '**/src-tauri/**'] },
    },
  });
  await server.listen();
  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  return {
    server,
    base,
    url: (v = 'B', scene = 'paragraph') =>
      `${base}${fixture}/index.html?v=${variants.includes(v) ? v : 'B'}&scene=${scene}`,
  };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { base } = await start(Number(process.argv[2] ?? 4179));
  console.log(`研究工作台：${base}${lab}/index.html`);
}
