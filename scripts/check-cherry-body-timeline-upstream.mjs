import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { statusOrder, timelineFixture, timelineSnapshot } from './markdown-timeline-fixture.mjs';

const result = await runCherryUpstream({
  feature: 'body-timeline', fixture: timelineFixture,
  init: { engine: { syntax: { panel: { enableTimeline: true } } }, toolbars: { toolbar: ['timeline'] } },
  withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    await page.setViewportSize({ width: 1100, height: 820 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(address + '?mode=previewOnly');
    const preview = page.locator('.cherry-previewer .cherry-timeline');
    await preview.waitFor();
    const baseline = await timelineSnapshot(preview);
    assert.deepEqual(baseline.states, statusOrder);
    assert.equal(baseline.nodes, 5);
    assert.equal(baseline.aligned, true);
    assert.equal(baseline.reducedMotion, true);
    observations.push(baseline);
    await screenshot('reference-timeline');
    await page.goto(address);
    await page.evaluate(() => window.cherry.setValue(''));
    await page.locator('.cherry-toolbar .cherry-toolbar-button').first().click();
    const source = await page.evaluate(() => window.cherry.getValue());
    assert.match(source, /::: timeline 时间线\n:: \[done\] 2024-01-15 项目立项/u);
    await preview.waitFor();
    observations.push({ source });
    await screenshot('reference-insert');
  },
});
console.log(JSON.stringify(result, null, 2));
