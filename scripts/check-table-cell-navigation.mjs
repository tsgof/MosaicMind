export async function checkTableCellNavigation(page, check, shot, { cell, input, open, source, fixture, closed, button }) {
  const selected = (value) => page.waitForFunction((value) => {
    const field = document.activeElement;
    return field?.matches('.preview-inline-cell textarea') && field.value === value &&
      field.selectionStart === 0 && field.selectionEnd === value.length;
  }, value);
  const focus = (control) => control.evaluate((node) => node === document.activeElement);
  const apply = button('应用单元格修改');
  await open(cell(1, 0, 1));
  await input.press('Tab');
  await selected('目标');
  await shot('t03-tab-second-table');
  await input.press('Tab');
  await selected('**加粗**');
  await input.press('Shift+Tab');
  await selected('目标');
  check('T03 clean Tab and Shift+Tab traverse rows and select the original input without writing', (await source()) === fixture);

  await input.dispatchEvent('compositionstart', { data: '候选' });
  const composingTab = await input.evaluate((node) => node.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Tab', bubbles: true, cancelable: true, isComposing: true,
  })));
  await input.dispatchEvent('keydown', { key: 'Enter', ctrlKey: true, shiftKey: true, isComposing: true, cancelable: true });
  check('T03 composition does not intercept Tab and cannot apply-and-advance',
    composingTab && (await input.inputValue()) === '目标' && (await source()) === fixture);
  await input.dispatchEvent('compositionend');

  await input.fill('连续编辑');
  await input.press('Tab');
  check('T03 dirty Tab focuses Apply without switching cells or writing',
    (await focus(apply)) && (await input.inputValue()) === '连续编辑' && (await source()) === fixture);
  await page.keyboard.press('Control+Shift+Enter');
  await selected('**加粗**');
  const split = fixture.indexOf('| 字段', fixture.indexOf('| 字段') + 1);
  check('T03 explicit apply-and-advance changes only the intended repeated table',
    (await source()) === fixture.slice(0, split) + fixture.slice(split).replace('| 普通 | 目标 |', '| 普通 | 连续编辑 |'));
  await shot('t03-apply-and-advance');
  await input.press('Escape');
  await closed();
  await button('撤销编辑').click();
  await cell(1, 1, 1).filter({ hasText: '目标' }).waitFor();
  check('T03 the explicit write is one undo; switching never writes', (await source()) === fixture);

  await open(cell(3, 1));
  await input.press('Tab');
  check('T03 last cell lets Tab reach Apply and does not add a row or cross tables',
    (await focus(apply)) && (await input.inputValue()) === '甲\\|乙' && (await source()) === fixture);
  await page.keyboard.press('Escape');
  await closed();
  await open(cell(0, 0));
  await input.press('Shift+Tab');
  check('T03 Shift+Tab at first cell does not trap focus or edit the other table',
    !(await focus(input)) && (await input.inputValue()) === '字段' && (await source()) === fixture);
  await input.press('Escape');
  await closed();

  const at = await cell(1, 0).evaluate((node) => {
    const range = document.createRange();
    range.setStart(node.firstChild, 0);
    range.setEnd(node.firstChild, 1);
    const box = range.getBoundingClientRect();
    return { x: box.right - 1, y: box.top + box.height / 2 };
  });
  await page.mouse.click(at.x, at.y);
  await input.waitFor();
  await page.keyboard.type('X');
  check('T03 plain-text click inserts at the clicked caret, not at the end',
    (await input.inputValue()) === '普X通' && (await source()) === fixture);
  await input.press('Escape');
  await closed();

  const first = cell(1, 1);
  await open(first);
  await input.fill('已应用');
  // Race a newer source transaction against the asynchronous preview, in the same task.
  await input.evaluate((node) => {
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: view.state.doc.length, insert: '并发尾注' } });
  });
  await page.getByRole('alert').filter({ hasText: '无法定位下一格' }).waitFor({ timeout: 2000 });
  check('T03 a newer source version cancels pending navigation without rolling back either edit',
    (await source()) === fixture.replace('| 普通 | 目标 |', '| 普通 | 已应用 |') + '并发尾注' && !(await input.count()));
  await shot('t03-advance-version-changed');
  await first.filter({ hasText: '已应用' }).waitFor();
  await page.evaluate((fixture) => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: fixture } });
  }, fixture);
  await first.filter({ hasText: '目标' }).waitFor();
  await open(first);
  await input.fill('应用后移开焦点');
  await input.evaluate((node) => {
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    document.querySelector('.editor-toolbar button[aria-label="页面与阅读"]').focus();
  });
  await first.filter({ hasText: '应用后移开焦点' }).waitFor();
  check('T03 continuation does not take back focus after the user moves it elsewhere',
    (await focus(button('页面与阅读'))) && !(await input.count()) &&
    (await source()) === fixture.replace('| 普通 | 目标 |', '| 普通 | 应用后移开焦点 |'));
  await button('撤销编辑').click();
  await first.filter({ hasText: '目标' }).waitFor();
}

export async function checkWideTableCellNavigation(page, check, shot, { input, setDoc, source }) {
  await page.setViewportSize({ width: 760, height: 560 });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  const headers = Array.from({ length: 12 }, (_, i) => `column-${i + 1}`);
  const wide = `| ${headers.join(' | ')} |\n| ${headers.map(() => '---').join(' | ')} |\n| ${headers.join(' | ')} |\n`;
  await setDoc(wide);
  const scroller = page.locator('.preview-table-scroll');
  await scroller.getByText('column-12', { exact: true }).first().waitFor({ state: 'attached' });
  const penultimate = scroller.locator('thead th').nth(10);
  await penultimate.press('F2');
  // F2 is the ordinary single-cell entry: make the anchor visible before consuming its input.
  await penultimate.scrollIntoViewIfNeeded();
  await input.waitFor();
  await input.press('Tab');
  await page.waitForFunction(() => document.activeElement?.matches('.preview-inline-cell textarea') && document.activeElement.value === 'column-12');
  check('T03 narrow wide-table navigation scrolls the target into view without editing in forced colors/reduced motion',
    (await scroller.evaluate((node) => node.scrollWidth > node.clientWidth && node.scrollLeft > 0)) &&
    (await source()) === wide && (await page.evaluate(() => matchMedia('(forced-colors: active)').matches && matchMedia('(prefers-reduced-motion: reduce)').matches)));
  await shot('t03-wide-table-forced-colors');
  await input.press('Escape');
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
}
