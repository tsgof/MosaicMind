import { openPageAppearance } from './page-appearance-controls.mjs';

export async function themeSeedPickerCases(page, check, shot) {
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 96;
    const paint = canvas.getContext('2d'); paint.fillStyle = '#421920'; paint.fillRect(0, 0, 128, 96);
    const mode = window.editorAcceptance.settings.getState();
    await mode.change({ backdrop: { ...mode.value.backdrop, kind: 'image', image: canvas.toDataURL(), name: 'seed-picker.png' } });
  });
  const group = await openPageAppearance(page);
  const toggle = group.getByRole('checkbox', { name: '使用指定主题色' });
  await group.getByText('已应用图片配色', { exact: true }).waitFor();
  await toggle.check();
  await group.getByText('已应用指定主题配色', { exact: true }).waitFor();
  const seed = group.locator('input[aria-label="主题种子颜色"]');
  const inspect = () => page.evaluate(() => {
    const { settings } = window.editorAcceptance;
    const state = settings.getState();
    return { version: state.version, seed: state.value.imageTheme.seed, saved: window.glassPersistence.saved.imageTheme.seed,
      source: window.editorAcceptance.view().state.doc.toString(), accent: document.documentElement.style.getPropertyValue('--accent') };
  });
  const before = await inspect();
  const emit = colors => seed.evaluate((input, values) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    for (const color of values) {
      set.call(input, color);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return { value: input.value, version: window.editorAcceptance.settings.getState().version, accent: document.documentElement.style.getPropertyValue('--accent') };
  }, colors);
  const final = '#a53168';
  const active = await emit([...Array.from({ length: 36 }, (_, i) => `#${(0x124500 + i * 256).toString(16)}`), final]);
  check('drag candidates update native input without starting palette or persistence for each value', active.value === final && active.version === before.version && active.accent === before.accent);
  await page.waitForFunction(seed => window.glassPersistence.saved?.imageTheme.seed === seed, final);
  await group.getByText('已应用指定主题配色', { exact: true }).waitFor();
  const after = await inspect();
  check('pausing commits only the final seed and preserves exact source', after.version === before.version + 1 && after.seed === final && after.source === before.source && after.accent !== before.accent);
  check('host swatch shows the final seed', await group.locator('.vector-color-swatch').getAttribute('fill') === final);
  await shot('seed-picker-committed');

  await emit(['#447788']);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.glassPersistence.saved?.imageTheme.seed === '#447788');
  check('leaving the page appearance panel preserves the pending color once', (await inspect()).version === after.version + 1);
  await openPageAppearance(page);
  const previous = await inspect();
  await seed.evaluate(async input => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '#662288');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const { settings, mcp } = window.editorAcceptance;
    const { version, sessionId } = settings.getState();
    const args = { action: 'change', operationId: crypto.randomUUID(), sessionId, expectedVersion: version,
      patch: { kind: 'settings', value: { enabled: true, seed: '#336699' } } };
    const response = await mcp.handle({ jsonrpc: '2.0', id: crypto.randomUUID(), method: 'tools/call', params: { name: 'image_theme_v1', arguments: args } });
    if (!response.result || response.result.isError || response.result.structuredContent?.error) throw Error(JSON.stringify(response));
  });
  await page.waitForTimeout(250);
  const external = await inspect();
  check('a newer MCP seed cancels the local candidate without a stale write', external.version === previous.version + 1 && external.seed === '#336699'
    && external.saved === '#336699' && await seed.inputValue() === '#336699');
  await emit(['#772288']);
  await toggle.uncheck();
  await page.waitForFunction(() => window.glassPersistence.saved?.imageTheme.seed === null);
  const detached = await inspect();
  await page.waitForTimeout(250);
  check('disabling the override discards a pending candidate', detached.version === external.version + 1 && (await inspect()).seed === null);
}
