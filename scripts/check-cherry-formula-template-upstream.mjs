import assert from 'node:assert/strict';
import path from 'node:path';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';

const fixture = 'Start\n\nEnd';
const result = await runCherryUpstream({
  feature: 'formula-template', fixture, withBrowser: withCherryTestBrowser,
  init: {
    toolbars: { toolbar: ['formula'], config: { formula: { showLatexLive: false } } },
    engine: { syntax: { inlineMath: { engine: 'katex' }, mathBlock: { engine: 'katex' } } },
  },
  async exercise({ page, address, observations, screenshot }) {
    await page.addInitScript({ path: path.resolve('node_modules/katex/dist/katex.min.js') });
    await page.route(/\/fonts\/KaTeX_[A-Za-z0-9-]+\.woff2$/u, route => route.fulfill({
      path: path.resolve('node_modules/katex/dist/fonts', path.basename(new URL(route.request().url()).pathname)),
      contentType: 'font/woff2',
    }));
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address);
    await page.addStyleTag({ path: path.resolve('node_modules/katex/dist/katex.min.css') });
    const editor = page.locator('.cm-content').first();
    const opener = page.locator('.cherry-toolbar-insertFormula');
    const panel = page.locator('.cherry-insert-formula-wrappler');
    const main = panel.locator('.cherry-formula-main-tab');
    const sub = panel.locator('.cherry-formula-sub-tab');
    const items = panel.locator('.cherry-formula-item');
    const source = () => page.evaluate(() => window.cherry.getMarkdown());
    await editor.click();
    await editor.press('Control+End');
    await opener.click();
    await panel.waitFor();
    const inventory = { main: await main.allTextContents(), sub: await sub.allTextContents(), items: await items.count() };
    assert.deepEqual(inventory.main, ['快捷工具', '公式模板', '文本样式']);
    assert.deepEqual(inventory.sub, ['常用符号', '根式角标', '极限对数', '三角函数', '代数', '矩阵', '几何', '三角', '颜色', '字号']);
    assert.equal(inventory.items, 78);
    observations.push({ name: 'inventory', ...inventory });
    await screenshot('01-symbols');
    await main.nth(1).click();
    await screenshot('02-algebra');
    assert.equal(await source(), fixture);
    const root = String.raw`\sqrt{a^2+b^2}`;
    await items.locator('visible=true').first().click();
    await panel.waitFor({ state: 'hidden' });
    await page.waitForFunction(expected => window.cherry.getMarkdown() === expected, `${fixture} $ ${root} $ `);
    observations.push({ name: 'inline', source: await source() });
    await screenshot('03-inserted');
    await opener.click();
    await main.nth(1).click();
    await sub.getByText('矩阵', { exact: true }).click();
    await screenshot('04-matrix');
    const matrix = items.locator('visible=true').first();
    const latex = await matrix.getAttribute('data-formula-code');
    assert.match(latex, /\n/u);
    const before = await source();
    await matrix.click();
    await panel.waitFor({ state: 'hidden' });
    await page.waitForFunction(previous => window.cherry.getMarkdown() !== previous, before);
    assert.ok((await source()).includes(`$$${latex}\n$$`));
    observations.push({ name: 'block', latex, source: await source() });
    await opener.click();
    await page.keyboard.press('Escape');
    assert.equal(await panel.isVisible(), true);
    observations.push({ name: 'original-escape-does-not-dismiss' });
  },
});
console.log(`${result.observations.length} upstream formula template observations; evidence: ${result.out}`);
