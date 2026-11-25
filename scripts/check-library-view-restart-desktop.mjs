import assert from 'node:assert/strict';
import path from 'node:path';
import { glassDesktopContext } from './glass-desktop-context.mjs';

const phase = process.argv[3];
assert.ok(['library-view-restart', 'library-list-restart'].includes(phase));
const { m, page, browser } = await glassDesktopContext(process.argv[2]);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
try {
  await page.setViewportSize({ width: 1280, height: 900 });
  const toggle = page.getByRole('button', { name: '目录视图', exact: true });
  const navigation = page.locator('button[aria-controls="workspace-navigation"]');
  await navigation.waitFor();
  if (await navigation.getAttribute('aria-expanded') === 'false') await navigation.click();
  const tree = page.getByRole('region', { name: '项目文档树' });
  const rows = page.getByRole('region', { name: '笔记列表' });
  await toggle.waitFor();
  if (phase === 'library-view-restart') {
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    await tree.getByRole('button', { name: '隔离目录', exact: true }).waitFor();
    await page.screenshot({ path: path.join(m.out, `${phase}.png`) });
    await toggle.press('Space');
    await rows.waitFor();
  } else {
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    await rows.waitFor();
    await page.screenshot({ path: path.join(m.out, `${phase}.png`) });
  }
  assert.deepEqual(errors, []);
  console.log(`${phase}: persisted view visible after normal app restart; no console errors`);
} finally {
  await browser.close();
}
