import assert from 'node:assert/strict';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQZkAAAAASUVORK5CYII=';
const second = `![Second #120px](${pixel})`;
const fixture = `# Decoration fixture\n\n![First #180px](${pixel})\n\n${second}\n`;
const actions = [['边框', 'border', 'B'], ['阴影', 'shadow', 'S'], ['圆角', 'radius', 'R']];
const result = await runCherryUpstream({ feature: 'image-decoration', fixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address);
    const images = page.locator('.cherry-previewer img');
    const image = images.first();
    const bar = page.locator('.cherry-previewer-img-tool-handler');
    const source = () => page.evaluate(() => window.cherry.getValue());
    const styles = () => image.evaluate(node => {
      const s = getComputedStyle(node);
      return { border: s.borderTopWidth + ' ' + s.borderTopStyle, shadow: s.boxShadow, radius: s.borderTopLeftRadius };
    });
    await image.click();
    const labels = await bar.locator('[title]').evaluateAll(nodes => nodes.map(node => node.title));
    assert.deepEqual(labels.slice(0, 3), actions.map(([label]) => label));
    assert.equal(await bar.locator('.img-tool-divider').count(), 1);
    observations.push({ name: 'toolbar-order', labels });
    await screenshot('01-original-toolbar');
    const original = await styles();
    for (const [label, style, marker] of actions) {
      await bar.locator(`[title="${label}"]`).click();
      await page.waitForFunction(kind => document.querySelector('.cherry-previewer img')?.classList.contains(`cherry-img-deco-${kind}`), style);
      const after = await styles();
      assert.notEqual(after[style], original[style]);
      assert.ok((await source()).split('\n').some(line => line.includes('First') && line.includes(`#${marker}`)));
      assert.ok((await source()).split('\n').includes(second));
      assert.equal(await images.nth(1).evaluate(node => /cherry-img-deco/u.test(node.className)), false);
      assert.equal(await image.getAttribute('src'), pixel);
      observations.push({ name: 'toggle-on', label, style: after[style] });
    }
    await screenshot('02-combined-decorations');
    await bar.locator('[title="阴影"]').click();
    await page.waitForFunction(() => !document.querySelector('.cherry-previewer img')?.classList.contains('cherry-img-deco-shadow'));
    await page.waitForFunction(shadow => getComputedStyle(document.querySelector('.cherry-previewer img')).boxShadow === shadow, original.shadow);
    const afterOff = (await source()).split('\n').find(line => line.includes('First'));
    assert.ok(afterOff.includes('#B') && afterOff.includes('#R') && !afterOff.includes('#S'));
    observations.push({ name: 'toggle-off-preserves-other-marks', style: await styles() });
    await screenshot('03-only-shadow-off');
    await page.goto(address + '?mode=previewOnly');
    await image.click();
    assert.equal(await bar.count(), 0);
    assert.equal(await source(), fixture);
    observations.push({ name: 'preview-only-no-editor' });
  },
});
console.log(`${result.observations.length} upstream image decoration observations; evidence: ${result.out}`);
