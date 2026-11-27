import assert from 'node:assert/strict';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { checkWordShortcuts, readWordState, wordCases, wordFixture } from './cherry-word-shortcut-cases.mjs';

const { out } = await runCherryUpstream({ feature: 'word-shortcuts', fixture: wordFixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    await page.goto(address);
    await page.locator('.cherry-toolbar-command').click();
    await page.locator('.shortcut-tab[data-tab="static"]').click();
    const rows = await page.locator('.shortcut-panel[data-panel="static"] .shortcut-key-item').allTextContents();
    for (const { label } of wordCases) assert.ok(rows.some(row => row.trim().startsWith(label)), label);
    await screenshot('builtin');
    observations.push({ name: 'builtin', rows: rows.map(row => row.trim()) });
    await page.goto(address);
    await checkWordShortcuts(page.locator('.cm-content').first(), () => readWordState(page, true), async name => {
      observations.push({ name, ...await readWordState(page, true) });
      await screenshot(name);
    }, 'word');
  },
});
console.log(`4 upstream observations; evidence: ${out}`);
