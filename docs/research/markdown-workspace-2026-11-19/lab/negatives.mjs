import assert from 'node:assert/strict';
export async function keys(p, v, t) {
  // Fixed task start only. Every subsequent focus/selection/action is a real keyboard event.
  await t.place('事务边界');
  const before = await t.text();
  await t.key('Home');
  const type = async (s) => {
    t.steps.push('输入：' + s);
    await p.keyboard.insertText(s);
  };
  const choose = async (s) => {
    await t.key('Alt+F10');
    await type(s);
    await t.key('Enter');
  };
  if (v === '0') await type('## ');
  else await choose('H2');
  await t.key('ArrowDown');
  await t.key('ArrowDown');
  await t.key('ArrowDown');
  await t.key('Home');
  if (v === '0') await type('- [ ] ');
  else await choose('任务列表');
  assert.equal(
    await t.text(),
    before.replace('事务边界', '## 事务边界').replace('核对原始回执', '- [ ] 核对原始回执'),
  );
  await t.key('Control+z');
  assert.equal(await t.text(), before.replace('事务边界', '## 事务边界'));
  // Roundtrip to the existing table's panel. Start at the task's specified object, no synthetic focus inside panel.
  await t.place('阶段');
  await t.key('Control+Alt+Enter');
  await p.getByRole('region', { name: '可视表格编辑' }).waitFor();
  const tabTo = async (name) => {
    for (let i = 0; i < 130; i++) {
      if (
        await p.evaluate(
          (n) =>
            (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim()) ===
            n,
          name,
        )
      )
        return;
      await t.key('Tab');
    }
    throw Error('键盘未到达 ' + name);
  };
  // CM treats Tab as indentation by default. Use the workbench's focus mode before invoking the panel, not Tab in the body.
  if (await t.body.evaluate((n) => document.activeElement === n)) {
    await t.key('Escape');
    await t.key('Tab');
  }
  await tabTo('右侧插入列');
  await t.key('Enter');
  await t.key('Control+Enter');
  assert.match(await t.text(), /\| 阶段 \|[^\n]*\| 检查点 \|/);
}
export async function wrong(p, v, t) {
  await t.place('阶段');
  const before = await t.text();
  if (v === '0') {
    await t.click('插入', p.locator('.markdown-format-toolbar'));
    assert.ok(await t.button('插入表格').isEnabled());
    await t.key('Escape');
    assert.equal(await t.text(), before);
    return '表内仍可新建；试错未确认，Esc 返回';
  }
  await t.click(t.entry('新建表格'));
  assert.ok(await t.button('新建表格').isDisabled());
  await t.key('Escape');
  assert.equal(await t.text(), before);
  if (v === 'C') await t.click('当前对象');
  else await t.click(t.entry('编辑此表格'));
  assert.ok(await t.button('编辑此表格').isEnabled());
  await t.key('Escape');
  return '错误目标不能执行';
}
export async function stale(p, v, t) {
  if (v === '0') return;
  await t.place('固定快照', true);
  await t.act('添加链接');
  await t.fill('链接地址', 'https://example.test/overtaken');
  const before = await t.text();
  await p.evaluate(() => {
    let v = window.editorAcceptance.view();
    v.dispatch({ changes: { from: v.state.doc.length, insert: '新输入' } });
  });
  await t.click('应用链接');
  assert.equal(await t.text(), before + '新输入');
}
export async function chineseFilter(p, v, t) {
  await t.place('事务边界');
  const before = await t.text();
  await t.key('Alt+F10');
  const f = p.getByRole('textbox', { name: '筛选正文动作' });
  const c = await p.context().newCDPSession(p);
  try {
    await c.send('Input.imeSetComposition', { text: '标', selectionStart: 1, selectionEnd: 1 });
    assert(await f.evaluate((n) => n === document.activeElement));
    await c.send('Input.insertText', { text: '标题' });
    assert.equal(await f.inputValue(), '标题');
    assert.equal(await t.text(), before);
    await t.key('Escape');
    assert.equal(await t.text(), before);
  } finally {
    await c.detach();
  }
}
export async function roundtrip(p, v, t) {
  await p.setViewportSize({ width: 560, height: 500 });
  await t.place('追加记录：', false, true);
  await p.keyboard.insertText('锚');
  await t.key('Shift+ArrowLeft');
  await p.waitForFunction(() => window.editorAcceptance.view().scrollDOM.scrollTop > 10);
  const snap = () =>
    p.evaluate(() => {
      const v = window.editorAcceptance.view(),
        s = window.editorAcceptance.store.getState().session;
      return {
        sel: v.state.selection.toJSON(),
        top: v.scrollDOM.scrollTop,
        id: s.sessionId,
        version: s.localVersion,
      };
    });
  const original = await snap();
  await t.mode('preview');
  await p.locator('.markdown-preview[aria-busy="false"]').waitFor();
  if (v === '0' || v === 'C') await t.mode('source');
  else await t.click('继续写作');
  await p.waitForTimeout(150);
  const next = await snap();
  assert.deepEqual(next.sel, original.sel);
  assert.equal(next.id, original.id);
  assert.equal(next.version, original.version);
  assert(Math.abs(next.top - original.top) <= 3, `scroll ${original.top} → ${next.top}`);
  await t.body.focus();
  await t.key('Control+z');
  assert(!(await t.text()).includes('锚'));
  return [original.top, next.top];
}
