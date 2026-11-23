import assert from 'node:assert/strict';
import { tabsFixture } from './cherry-tabs-fixture.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

if (process.argv[2]) {
  const result = await runCherryUpstream({ feature: 'tabs', fixture: tabsFixture,
    init: { engine: { syntax: { panel: { enableAlign: true, enableTabs: true } } } },
    withBrowser: withCherryTestBrowser,
    async exercise({ page, address, observations, screenshot }) {
      for (const [theme, width] of [['light', 1200], ['dark', 520]]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${address}?mode=preview&theme=${theme}`);
        const groups = page.locator('.cherry-previewer .cherry-tabs');
        await groups.nth(1).waitFor({ state: 'visible' });
        assert.equal(await groups.count(), 2);
        const first = groups.nth(0), second = groups.nth(1);
        await first.getByText('Run the Windows setup.').waitFor();
        assert.equal(await first.getByText('Open the macOS installer needle.').isVisible(), false);
        assert.equal(await first.locator('label strong').innerText(), 'Windows');
        await screenshot(`${theme}-01-default`);
        await first.locator('label').nth(1).click();
        await first.getByText('Open the macOS installer needle.').waitFor();
        assert.equal(await second.getByText('Quick start instructions.').isVisible(), true);
        await screenshot(`${theme}-02-click`);
        await first.locator('input:checked').press('ArrowRight');
        await first.getByText('Use the package manager.').waitFor();
        assert.equal(await page.evaluate(() => window.cherry.getValue() === window.fixture), true);
        await screenshot(`${theme}-03-keyboard`);
        observations.push({ theme, width, result: 'first selected, click, arrows, independent groups, source unchanged' });
      }
    },
  });
  console.log(JSON.stringify({ out: result.out, observations: result.observations.length }));
}
