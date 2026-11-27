import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { blockLatex, inlineLatex, unknownLatex } from './cherry-formula-fixture.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';

// Research only; do not add either the probe or its engine to the production bundle.
const assetPath = process.argv[2];
assert.ok(assetPath, 'Pass the local mathjax@3.2.2/es5/mml-svg.js asset.');
const asset = fs.readFileSync(assetPath);
const sha256 = createHash('sha256').update(asset).digest('hex');
assert.equal(sha256, 'f6db1c8582ca54695c5f2c8d9f0f99d33102c2f20b1c80a49ab1ac605e030cdc');
const out = path.resolve(`docs/audit/cherry-formula-svg-probe-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const html = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>Formula SVG probe</title>
<style>body{font:16px system-ui;margin:32px}section{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:10px;border-bottom:1px solid #ddd}h1{font-size:20px}img{max-width:100%}</style>
<link rel="stylesheet" href="/katex.min.css"><h1>KaTeX preview / offline MathJax SVG</h1>
<script>window.MathJax={startup:{typeset:false},options:{enableMenu:false},svg:{fontCache:'none'}};</script>
<script src="/katex.min.js"></script><script src="/mml-svg.js"></script><main></main>`;
const katex = path.resolve('node_modules/katex/dist');
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1').pathname;
  if (url === '/') res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  else if (url === '/mml-svg.js') res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(asset);
  else if (/^\/(?:katex\.min\.(?:js|css)|fonts\/KaTeX_[\w-]+\.woff2)$/u.test(url)) {
    const type = url.endsWith('.js') ? 'text/javascript' : url.endsWith('.css') ? 'text/css' : 'font/woff2';
    res.writeHead(200, { 'Content-Type': type }).end(fs.readFileSync(path.join(katex, url.slice(1))));
  } else res.writeHead(404).end();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const address = `http://127.0.0.1:${server.address().port}/`;
const requests = [];
try {
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    page.on('request', request => requests.push(request.url()));
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address);
    const cases = [
      ['inline', inlineLatex, false], ['block', blockLatex, true],
      ['matrix', String.raw`\begin{pmatrix}a & b\\c & d\end{pmatrix}`, true],
      ['text', String.raw`x+\text{中文}`, false],
      ['href', String.raw`\href{https://example.invalid/private}{x}`, false],
      ['image', String.raw`\includegraphics{https://example.invalid/private.png}`, false],
      ['unknown', unknownLatex, false],
    ];
    const results = await page.evaluate(async cases => {
      await window.MathJax.startup.promise;
      const results = [];
      for (const [id, latex, displayMode] of cases) {
        const options = { throwOnError: true, trust: false, strict: 'warn', maxExpand: 1000, maxSize: 20, displayMode };
        let mathml;
        try { mathml = window.katex.renderToString(latex, { ...options, output: 'mathml' }); }
        catch (error) { results.push({ id, rejected: error.name }); continue; }
        const math = new DOMParser().parseFromString(mathml, 'text/html').querySelector('math');
        const output = window.MathJax.mathml2svg(math.outerHTML, { display: displayMode });
        const svg = output.querySelector('svg');
        const active = svg.querySelector('script, a, image, foreignObject, [href], [onload]') !== null || /https?:\/\/example\.invalid/u.test(svg.outerHTML);
        const xml = new XMLSerializer().serializeToString(svg);
        const section = document.createElement('section');
        const preview = document.createElement('div');
        preview.innerHTML = window.katex.renderToString(latex, options);
        const image = new Image();
        const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
        const painted = data.some((value, index) => index % 4 === 3 && value > 0);
        section.append(preview, image);
        document.querySelector('main').append(section);
        URL.revokeObjectURL(url);
        results.push({ id, paths: svg.querySelectorAll('path').length, text: svg.querySelector('text')?.textContent,
          errors: svg.querySelectorAll('[data-mml-node="merror"]').length, active, painted, xml });
      }
      return results;
    }, cases);
    await page.evaluate(() => document.fonts.ready);
    await screenshot('katex-and-svg');
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ asset: { sha256, bytes: asset.length,
      gzipBytes: gzipSync(asset).length }, results }, null, 2));
    for (const result of results) {
      if (result.xml) fs.writeFileSync(path.join(out, `${result.id}.svg`), result.xml);
      if (result.id === 'unknown') { assert.equal(result.rejected, 'ParseError'); continue; }
      assert.equal(result.active, false, result.id);
      // Unsupported HTML extensions may be rendered as an inert error instead of a link/image.
      if (result.id === 'href' || result.id === 'image') continue;
      assert.equal(result.errors, 0, result.id);
      assert.ok(result.paths > 0 && result.painted, result.id);
    }
    assert.ok(requests.every(url => new URL(url).origin === new URL(address).origin || url.startsWith('blob:')), 'Only local requests permitted');
  });
  console.log(`Offline SVG probe passed; evidence: ${out}`);
} finally {
  fs.writeFileSync(path.join(out, 'requests.json'), JSON.stringify(requests, null, 2));
  await new Promise(resolve => server.close(resolve));
}
