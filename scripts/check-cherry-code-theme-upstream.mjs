import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { codeThemeFixture as fixture } from './cherry-code-theme-fixture.mjs';

const themes = ['light', 'dark', 'one light', 'one dark', 'vs light', 'vs dark', 'solarized light', 'tomorrow dark', 'okaidia', 'twilight', 'coy'];
const host = async (toolbars, exercise) => runCherryUpstream({ feature: toolbars ? 'code-theme-enabled' : 'code-theme-default',
  fixture, init: toolbars ? { toolbars } : {}, withBrowser: withCherryTestBrowser, exercise });

const baseline = await host(null, async ({ page, address, observations, screenshot }) => {
  await page.goto(address);
  await page.locator('.cherry-previewer pre').first().waitFor();
  assert.equal(await page.locator('.cherry-toolbar-code-theme').count(), 0);
  observations.push({ name: 'default-toolbar-has-no-code-theme' });
  await screenshot('01-default-toolbar');
});
const configured = await host({ toolbar: ['bold', 'codeTheme'] }, async ({ page, address, observations, screenshot }) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto(`${address}?theme=light`);
  const trigger = page.locator('.cherry-toolbar-code-theme');
  const block = page.locator('.cherry-previewer pre').first();
  const read = () => page.evaluate(() => {
    const wrapper = document.querySelector('.cherry');
    const preview = wrapper.querySelector('.cherry-previewer');
    const pre = preview.querySelector('pre');
    const color = el => getComputedStyle(el).color;
    const palette = Object.fromEntries(['keyword', 'string', 'number', 'comment', 'function', 'operator', 'punctuation', 'class-name', 'property'].map(name => {
      const token = document.createElement('span');
      token.className = `token ${name}`;
      const code = pre.querySelector('code');
      code.append(token);
      const value = color(token);
      token.remove();
      return [name, value];
    }));
    return { source: window.cherry.getMarkdown(), theme: wrapper.dataset.codeBlockTheme, wrap: wrapper.dataset.codeWrap,
      blocks: [...preview.querySelectorAll('pre')].map(el => ({ background: getComputedStyle(el).backgroundColor, color: color(el) })),
      token: color(pre.querySelector('.token.keyword') ?? pre), inline: color(preview.querySelector('p code')),
      prose: color(preview.querySelector('h1')), sourceColor: color(wrapper.querySelector('.cm-content')),
      preSize: [pre.clientWidth, pre.scrollWidth, pre.clientHeight], palette };
  });
  const shot = async (name, state) => { observations.push({ name, ...state }); await screenshot(name); };
  const item = name => page.getByText(name, { exact: true }).filter({ visible: true });
  const open = async () => { if (!await item('one dark').count()) await trigger.click(); await item('one dark').waitFor(); };
  const pick = async name => { await open(); await item(name).click(); };
  await block.waitFor();
  assert.equal(await page.locator('.cherry-previewer pre').count(), 2);
  const initial = await read();
  assert.equal(initial.source, fixture);
  await open();
  for (const name of themes) assert.equal(await item(name).count(), 1, name);
  await shot('01-original-menu', initial);
  const assertIndependent = value => assert.deepEqual([value.source, value.prose, value.inline, value.sourceColor],
    [fixture, initial.prose, initial.inline, initial.sourceColor]);
  const expected = ['default', 'dark', 'one-light', 'one-dark', 'vs-light', 'vs-dark', 'solarized-light', 'tomorrow-night', 'okaidia', 'twilight', 'coy'];
  for (const [index, theme] of themes.entries()) {
    await pick(theme);
    const actual = await read();
    assert.equal(actual.theme, expected[index]);
    assertIndependent(actual);
    observations.push({ name: `theme-${theme}`, ...actual });
  }
  await pick('one dark');
  const dark = await read();
  assert.notDeepEqual(dark.blocks, initial.blocks);
  assert.notEqual(dark.token, initial.token);
  await shot('02-dark-code-light-page', dark);

  await open();
  const dropdown = page.locator('.cherry-dropdown:visible').filter({ has: item('one dark') });
  const wrap = dropdown.locator('.cherry-dropdown-item').first();
  const before = await read();
  await wrap.click();
  const after = await read();
  assert.notEqual(after.wrap, before.wrap);
  assert.notDeepEqual(after.preSize, before.preSize);
  assert.equal(after.theme, before.theme);
  assertIndependent(after);
  await shot('03-wrap-toggle', after);

  await page.reload();
  await block.waitFor();
  const reloaded = await read();
  assert.equal(reloaded.theme, dark.theme);
  assert.equal(reloaded.wrap, after.wrap);
  assertIndependent(reloaded);
  await shot('04-reload', reloaded);
  await page.setViewportSize({ width: 520, height: 740 });
  await page.goto(`${address}?theme=dark`);
  await block.waitFor();
  await open();
  await shot('05-narrow-dark-menu', await read());
});
console.log(`Default: ${baseline.out}\nConfigured (${configured.observations.length} observations): ${configured.out}`);
