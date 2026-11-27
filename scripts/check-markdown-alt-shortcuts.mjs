import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const sizes = [12, 18, 24, 32];
const button = (page, name) => page.getByRole('button', { name, exact: true });
const chord = index => `Alt+Digit${index + 1}`;
const label = size => `选区字号 ${size}px`;
const keycap = (size, key) => `录入${label(size)}快捷键：${key}`;

export async function checkAltBrowser(page, shot, chooseInput, check) {
  await selectMarkdownDisplay(page, '源码');
  const standard = page.locator('.markdown-source .cm-content');
  await checkAltSizeActions(page, standard, check, { disabled: true });
  await checkAltBindings(page, shot);
  await checkAltSizeActions(page, standard, check, { shot });
  await chooseInput('compatible'); await selectMarkdownDisplay(page, '分栏');
  const native = page.locator('.markdown-native-input');
  await checkAltSizeActions(page, native, (name, run) => check(`compatible-${name}`, run));
  await button(page, '快捷键帮助').click();
  await button(page, '禁用自定义快捷键').click();
  await page.keyboard.press('Escape');
  await checkAltSizeActions(page, native, (name, run) => check(`disabled-${name}`, run), { disabled: true });
}

export async function checkAltBindings(page, shot, { restart = false } = {}) {
  const help = button(page, '快捷键帮助');
  await help.click();
  for (const [index, size] of sizes.entries()) {
    if (!restart) {
      await button(page, keycap(size, '未绑定')).press('Enter');
      const field = button(page, `正在录入${label(size)}快捷键`);
      if (index === 1) {
        await field.press(chord(0));
        await page.getByText(`Alt+1 已用于${label(12)}。`, { exact: true }).waitFor();
        await field.press('Enter');
      }
      await field.press(chord(index));
      await shot(`alt-candidate-${size}`);
      await field.press('Enter');
    }
    await button(page, keycap(size, `Alt+${index + 1}`)).waitFor();
  }
  await page.keyboard.press('Escape');
  assert.equal(await help.evaluate(node => node === document.activeElement), true);
}

export async function checkAltSizeActions(page, editor, check, { disabled = false, shot } = {}) {
  const read = () => page.locator('.cm-content').evaluate(node => {
    const { doc, selection } = node.cmTile.root.view.state;
    return { source: doc.toString(), range: [selection.main.from, selection.main.to] };
  });
  for (const [index, size] of sizes.entries()) {
    await check(`alt-size-${size}${disabled ? '-inactive' : ''}`, async () => {
      await editor.focus();
      await page.keyboard.press('Control+a');
      const before = { source: 'alpha', range: [0, 5] };
      assert.deepEqual(await read(), before);
      for (const extra of [{ isComposing: true }, { modifierAltGraph: true }]) {
        await editor.dispatchEvent('keydown', { key: String(index + 1), altKey: true,
          ...extra, bubbles: true, cancelable: true });
        assert.deepEqual(await read(), before);
      }
      await page.keyboard.press(chord(index));
      assert.equal((await read()).source, disabled ? before.source : `!${size} alpha!`);
      if (shot) await shot(`alt-applied-${size}`);
      if (!disabled) await page.keyboard.press('Control+z');
      assert.deepEqual(await read(), before);
    });
  }
}
