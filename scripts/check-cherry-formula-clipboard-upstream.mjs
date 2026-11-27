import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { formulaFixture, inlineLatex } from './cherry-formula-fixture.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';

const engine = process.argv[3] ?? 'katex';
assert.ok(['katex', 'mathjax'].includes(engine));
const isSvg = engine === 'mathjax';
const checkDownload = process.argv.includes('--svg-download');
assert.ok(!checkDownload || isSvg, 'SVG download baseline requires MathJax.');
const config = { engine: isSvg ? 'MathJax' : 'katex' };
const { out, observations } = await runCherryUpstream({
  feature: `formula-clipboard-${engine}`, fixture: formulaFixture, withBrowser: (options, exercise) => withCherryTestBrowser(options, context => exercise({ ...context, out: options.out })),
  init: { engine: { syntax: { inlineMath: config, mathBlock: config } } },
  async exercise({ page, address, out, observations: records, screenshot }) {
    await page.addInitScript(() => {
      // Capture real ClipboardItem types and bytes, never the Windows clipboard.
      window.clipboardWrites = [];
      Object.defineProperty(navigator, 'clipboard', { value: { async write(items) {
        for (const item of items) {
          const pairs = await Promise.all(item.types.map(async type => [type, await (await item.getType(type)).text()]));
          window.clipboardWrites.push(Object.fromEntries(pairs));
        }
      } } });
      document.execCommand = () => { throw new Error('Uncaptured legacy clipboard operation'); };
    });
    const script = isSvg ? process.argv[4] : 'node_modules/katex/dist/katex.min.js';
    assert.ok(script, 'Pass the local MathJax 3.2.2 tex-svg-full.js asset.');
    if (isSvg) {
      // Vetted local asset; defer Cherry construction until MathJax is ready.
      await page.route(address, async route => {
        const response = await route.fetch();
        const html = (await response.text()).replace('window.cherry = new Cherry(',
          'window.MathJax.startup.promise.then(() => window.cherry = new Cherry(')
          .replace("mainTheme:params.get('theme') || 'light'}});", "mainTheme:params.get('theme') || 'light'}}));")
          .replace('<div id="cherry">', '<script>window.MathJax={options:{enableMenu:false,enableAssistiveMml:true},startup:{typeset:false},svg:{fontCache:"local"}};</script><script src="/mathjax-local.js"></script><div id="cherry">');
        await route.fulfill({ response, body: html });
      });
      await page.route('**/mathjax-local.js', route => route.fulfill({ path: path.resolve(script), contentType: 'text/javascript' }));
    } else {
      await page.addInitScript({ path: path.resolve(script) });
      await page.route(/\/fonts\/KaTeX_[A-Za-z0-9-]+\.woff2$/u, route => route.fulfill({
        path: path.resolve('node_modules/katex/dist/fonts', path.basename(new URL(route.request().url()).pathname)), contentType: 'font/woff2',
      }));
    }
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address);
    if (!isSvg) await page.addStyleTag({ path: 'node_modules/katex/dist/katex.min.css' });
    const bubble = page.locator('.formula-utils-bubble-container');
    const formula = page.locator(`.cherry-previewer .Cherry-InlineMath ${isSvg ? 'mjx-container > svg' : '.katex-html'}`).first();
    for (const [group, label, key] of [
      ['输出代码', 'latex', 'latex'], ['输出代码', 'html', 'html'], ['输出代码', 'svgcode', 'svgcode'],
      ['转义', '反斜杠', 'backslash'], ['转义', '$包裹', 'inline-dollar'], ['转义', '$$包裹', 'block-dollar'],
    ]) {
      await formula.click();
      await bubble.getByRole('button', { name: group, exact: true }).hover();
      if (key === 'latex' || key === 'inline-dollar') await screenshot(key);
      await page.evaluate(() => { window.clipboardWrites.length = 0; });
      await bubble.getByRole('button', { name: label, exact: true }).click();
      await bubble.waitFor({ state: 'hidden' });
      const expectedType = key === 'html' ? 'text/html' : key === 'svgcode' && isSvg ? 'text/plain' : undefined;
      if (expectedType) await page.waitForFunction(type => !!window.clipboardWrites[0]?.[type], expectedType);
      const writes = await page.evaluate(() => window.clipboardWrites);
      if (key === 'html') assert.match(writes[0]['text/html'], /<math\b[^>]*xmlns="http:\/\/www.w3.org\/1998\/Math\/MathML"/u);
      else if (key === 'svgcode' && isSvg) {
        assert.match(writes[0]['text/plain'], /<svg\b/u);
        assert.match(writes[0]['text/plain'], /<path\b/u);
      } else assert.deepEqual(writes, []);
      assert.match(await page.evaluate(() => window.cherry.getMarkdown()), /\$x\^2\+1\$/u);
      records.push({ key, formula: inlineLatex, writes });
    }
    if (checkDownload) {
      await formula.click();
      await bubble.getByRole('button', { name: '输出图片', exact: true }).hover();
      await screenshot('svg-download');
      const [download] = await Promise.all([
        page.waitForEvent('download'), bubble.getByRole('button', { name: 'svg', exact: true }).click(),
      ]);
      const file = path.join(out, 'upstream-formula.svg');
      await download.saveAs(file);
      const xml = fs.readFileSync(file, 'utf8');
      assert.match(xml, /<svg\b/u);
      assert.match(xml, /<path\b/u);
      assert.doesNotMatch(xml, /<image\b/u);
      assert.equal(await page.evaluate(() => window.cherry.getMarkdown()), formulaFixture);
      records.push({ key: 'svg-download', filename: download.suggestedFilename(), xml });
    }
  },
});
console.log(`${observations.length} upstream ${engine} clipboard observations; evidence: ${out}`);
