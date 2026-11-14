import { percentile, prepareConvergence } from './render-convergence-measure.mjs';

/** Same fixtures and operation for both fixed production builds; no editor API writes. */
export async function measureConvergenceUndo(page, data, check) {
  const { host, cases } = await prepareConvergence(page);
  for (const inputMode of ['standard', 'compatible']) {
    await host.getByRole('button', { name: '设置', exact: true }).click();
    await host.getByRole('dialog', { name: '工作台设置' }).getByRole('combobox').first().selectOption(inputMode);
    await host.getByRole('button', { name: '关闭设置', exact: true }).click();
    for (const c of cases) {
      console.log(`A/B undo ${data.variant} ${inputMode} ${c.title}`);
      await host.getByRole('button', { name: c.title, exact: true }).click();
      await host.getByRole('button', { name: '源码', exact: true }).click();
      const editor = host.locator(inputMode === 'standard' ? '.cm-content' : '.markdown-native-input');
      await editor.waitFor();
      const samples = [];
      for (let repeat = 0; repeat < 6; repeat++) {
        await editor.focus(); await page.keyboard.press('Control+Home');
        await page.keyboard.insertText('undo sample');
        await page.waitForFunction(() => window.vectorPersistentEditors.store.getState().draft.content.source.startsWith('undo sample'));
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const start = performance.now();
        await host.getByRole('button', { name: '撤销编辑', exact: true }).click();
        await page.waitForFunction(title => {
          const s = window.vectorPersistentEditors;
          return s.store.getState().draft.content.source === s.comparison.find(c => c.note.title === title).text;
        }, c.title);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        samples.push(performance.now() - start);
      }
      data.operations.push({ ...c, inputMode, samples, n: samples.length, p50: percentile(samples, .5), p95: percentile(samples, .95) });
      await editor.focus(); await page.keyboard.press('Control+s');
      await page.waitForFunction(() => window.vectorPersistentEditors.store.getState().saveStatus === 'saved');
      check(`${inputMode} ${c.title}: undo restores exact saved Repository source`, await page.evaluate(async title => {
        const s = window.vectorPersistentEditors, c = s.comparison.find(c => c.note.title === title);
        return (await s.repository.get(c.note.id)).content.source === c.text;
      }, c.title));
    }
  }
  await page.evaluate(() => window.unmountPersistentVectorEditors());
}
