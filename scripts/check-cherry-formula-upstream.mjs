import assert from 'node:assert/strict';
import path from 'node:path';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';

import { formulaFixture as fixture } from './cherry-formula-fixture.mjs';
const { out, observations } = await runCherryUpstream({
  feature: 'formula-katex', fixture, withBrowser: withCherryTestBrowser,
  init: { engine: { syntax: { inlineMath: { engine: 'katex' }, mathBlock: { engine: 'katex' } } } },
  async exercise({ page, address, observations, screenshot }) {
    page.setDefaultTimeout(9000);
    await page.addInitScript({ path: path.resolve('node_modules/katex/dist/katex.min.js') });
    await page.route(/\/fonts\/KaTeX_[A-Za-z0-9-]+\.woff2$/u, route =>
      route.fulfill({ path: path.resolve('node_modules/katex/dist/fonts', path.basename(new URL(route.request().url()).pathname)),
        contentType: 'font/woff2' }));
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(address).origin });
    const bubble = page.locator('.formula-utils-bubble-container');
    const formula = page.locator('.cherry-previewer .katex-html');
    const open = async index => { await formula.nth(index).click(); await bubble.waitFor(); };
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address);
    await page.addStyleTag({ path: 'node_modules/katex/dist/katex.min.css' });
    await open(1);
    const groups = await bubble.locator('.formula-utils-btn').evaluateAll(nodes => nodes.map(node => ({
      label: node.firstElementChild.textContent, options: [...node.querySelectorAll('[data-name]')].map(option => option.dataset.name),
    })));
    assert.deepEqual(groups.map(group => group.label), ['输出图片', '输出代码', '输出mathml', '转义']);
    observations.push({ name: '01-inline-four-groups', groups });
    await screenshot('01-inline-four-groups');
    await bubble.getByRole('button', { name: '输出代码', exact: true }).hover();
    await screenshot('02-code-submenu');
    await page.evaluate(() => navigator.clipboard.writeText('隔离探针初值'));
    await bubble.getByRole('button', { name: 'latex', exact: true }).click();
    await bubble.waitFor({ state: 'hidden' });
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(clipboard, '隔离探针初值');
    observations.push({ name: '03-latex-action-leaves-clipboard-unchanged', clipboard });
    await open(2);
    await bubble.getByRole('button', { name: '转义', exact: true }).hover();
    await screenshot('04-block-formula-wrap-menu');
    await bubble.getByRole('button', { name: '$$包裹', exact: true }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '隔离探针初值');
    observations.push({ name: '05-wrap-action-leaves-clipboard-unchanged' });
  },
});
console.log(`${observations.length} upstream KaTeX formula observations; evidence: ${out}`);
