import path from 'node:path';
import assert from 'node:assert/strict';

export function tester(p, v, dir) {
  const body = p.getByRole('textbox', { name: '笔记正文', exact: true }),
    button = (name) => p.getByRole('button', { name, exact: true }),
    steps = [];
  const shot = async (name) => {
    await p.screenshot({ path: path.join(dir, v + '-' + name + '.png'), animations: 'disabled' });
  };
  const key = async (k) => {
    steps.push(k);
    await p.keyboard.press(k);
  };
  const fill = async (label, value) => {
    steps.push('输入:' + label);
    await p.getByRole('textbox', { name: label, exact: true }).fill(value);
  };
  const click = async (name, where = p) => {
    steps.push(name);
    await where.getByRole('button', { name, exact: true }).click();
  };
  const text = () => p.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
  const range = () => p.evaluate(() => window.editorAcceptance.view().state.selection.toJSON());
  const place = async (needle, selection = false, end = false) => {
    await p.evaluate(
      ([s, sel, end]) => {
        const v = window.editorAcceptance.view(),
          a = v.state.doc.toString().indexOf(s);
        if (a < 0) throw Error('missing ' + s);
        v.dispatch({
          selection: { anchor: a + (end ? s.length : 0), head: a + (sel || end ? s.length : 0) },
          scrollIntoView: true,
        });
        v.focus();
      },
      [needle, selection, end],
    );
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  };
  const mode = async (id) => {
    if (v === 'C') {
      await click({ source: '写作', split: '校对', preview: '阅读' }[id]);
    } else if (v === '0') {
      const s = p.getByRole('combobox', { name: 'Markdown 显示方式' });
      if (await s.isVisible()) {
        steps.push('显示:' + id);
        await s.selectOption(id);
      } else await click({ source: '源码', split: '分栏', preview: '阅读预览' }[id]);
    } else {
      steps.push('显示:' + id);
      await p.getByLabel('正文显示', { exact: true }).selectOption(id);
    }
    await p.locator(`[data-mode="${id}"].markdown-panes`).waitFor();
  };
  const entry = (act) =>
    v === 'A'
      ? '写作动作'
      : v === 'B'
        ? '正文动作'
        : v === 'D'
          ? '选择动作'
          : ['新建表格', '插入图片'].includes(act)
            ? '插入对象'
            : act.startsWith('编辑此') || act.startsWith('修改此')
              ? '当前对象'
              : '段落与文字';
  const act = async (a, local = false) => {
    if (v === '0') {
      if (a === '编辑此表格') {
        await click('可视表格');
        return;
      }
      const toolbar = p.getByRole('toolbar', { name: 'Markdown 格式' });
      await click(a === '二级标题 H2' ? '文字格式' : '插入', toolbar);
      await click({ '二级标题 H2': '2 级标题', 新建表格: '插入表格', 添加链接: '插入链接' }[a] || a, toolbar);
      return;
    }
    if (local && v === 'A') {
      steps.push('行旁动作');
      await p.locator('.lab-gutter').click();
    } else await click(entry(a));
    await click(a, p.locator('.lab-sheet'));
  };
  return {
    steps,
    shot,
    body,
    place,
    button,
    mode,
    entry,
    act,
    key,
    click,
    fill,
    text,
    range,
    async T1() {
      await place('事务边界');
      await act('二级标题 H2');
      await place('核对原始回执');
      await act('任务列表');
      assert.match(await text(), /## 事务边界/);
      assert.match(await text(), /- \[ \] 核对原始回执/);
    },
    async T2() {
      await place('固定快照', true);
      await act('添加链接', true);
      if (v === '0') {
        assert.match(await text(), /\[固定快照\]\(https:\/\/example.com\)/);
        await mode('split');
        const links = p.getByRole('button', { name: '链接操作', exact: true });
        steps.push('新增链接操作');
        await links.first().click();
        await click('编辑链接');
        await fill('链接地址', 'https://example.test/new');
        await key('Enter');
        assert.match(await text(), /固定快照\]\(<https:\/\/example.test\/new>/);
      } else {
        await fill('链接地址', 'https://example.test/new');
        await click('应用链接');
        assert.match(await text(), /\[固定快照\]\(<https:\/\/example.test\/new>\)/);
      }
      if (v === '0')
        await p
          .locator('.markdown-preview[aria-busy="false"] [title="https://example.test/new"]')
          .first()
          .waitFor();
      await place('协议说明', true);
      const before = await text(),
        r = await range();
      const edit = async () => {
        if (v === '0') {
          const link = p.locator('.markdown-preview-pane [title="https://example.test/old"]').first();
          await link.waitFor();
          const b = p.getByRole('button', { name: '链接操作', exact: true }).last();
          steps.push('已有链接操作');
          await b.click();
          await click('编辑链接');
        } else await act('修改此链接', true);
      };
      await edit();
      await fill('链接地址', 'https://example.test/cancel');
      await key('Escape');
      assert.deepEqual(await range(), r);
      assert.equal(await text(), before);
      if (v === '0' && (await button('编辑链接').isVisible())) {
        await key('Escape');
      }
      await edit();
      await fill('链接地址', 'https://example.test/fixed');
      await key('Enter');
      assert.match(await text(), /\[协议说明\]\(<https:\/\/example.test\/fixed>\)/);
      if (v === '0') await mode('source');
    },
    async T3() {
      await place('追加记录：', false, true);
      await act('新建表格');
      const before = await text();
      assert.match(before, /列 1/);
      await place('阶段');
      await act('编辑此表格', true);
      assert.equal(await p.getByLabel('表头 第1列', { exact: true }).inputValue(), '阶段');
      await click('右侧插入列');
      assert.equal(await text(), before);
      await click('应用到正文');
      assert.match(await text(), /\| 阶段 \|[^\n]*\| 检查点 \|/);
      assert.match(await text(), /\| 列 1 \| 列 2 \|/);
      await click('关闭表格编辑');
    },
    async T4() {
      const vals = ['回归范围', '并发检查', '恢复条件'];
      for (const [i, s] of vals.entries()) {
        await place(s);
        if (v === 'D') {
          if (!i) {
            await click(entry(''));
            await click('固定二级标题 H2');
          }
          await key('Alt+Enter');
        } else await act('二级标题 H2', true);
      }
      const before = await text();
      assert.match(before, /## 回归范围\n## 并发检查\n## 恢复条件/);
      await key('Control+z');
      assert.equal(await text(), before.replace('## 恢复条件', '恢复条件'));
      if (v === 'D') await key('Escape');
    },
    async T5() {
      assert(
        (await p.locator('#object-inspector').isVisible()) &&
          (await p.locator('#workspace-navigation').isVisible()),
      );
      await place('事务边界', false, true);
      const r = await range(),
        before = await text();
      await key('Control+f');
      await fill('查找文本', '回执');
      await key('Enter');
      assert.notDeepEqual(await range(), r);
      await key('Escape');
      assert.deepEqual(await range(), r, 'Esc 应回查找起点而非命中处');
      steps.push('续写');
      await p.keyboard.insertText('续');
      assert.equal(await text(), before.replace('事务边界', '事务边界续'));
    },
    async T6() {
      await place('事务边界', false, true);
      const before = await text(),
        cdp = await p.context().newCDPSession(p);
      try {
        await cdp.send('Input.imeSetComposition', { text: '候', selectionStart: 1, selectionEnd: 1 });
        const pending = await text();
        await click(v === '0' ? '文字格式' : entry(''));
        await key('Alt+F10');
        if (v === 'C') await click('阅读');
        else if (v === '0') await click('阅读预览');
        else {
          steps.push('点击显示');
          await p.getByLabel('正文显示', { exact: true }).click();
        }
        assert.equal(await text(), pending);
        assert.equal(await p.locator('.markdown-panes').getAttribute('data-mode'), 'source');
        assert.equal(await p.locator('.lab-sheet,.markdown-tool-options,.markdown-selection-toolbar').count(), 0);
        assert.ok(await body.evaluate((n) => n === document.activeElement), '候选焦点离开正文');
        await cdp.send('Input.insertText', { text: '候选' });
        await p.waitForFunction(() =>
          window.editorAcceptance.view().state.doc.toString().includes('事务边界候选'),
        );
        assert.equal(await text(), before.replace('事务边界', '事务边界候选'));
      } finally {
        await cdp.detach();
      }
    },
    async T7() {
      await p.setViewportSize({ width: 560, height: 780 });
      await p.evaluate(() => (document.documentElement.style.zoom = '1.5'));
      await place('核对原始回执');
      await key('Home');
      if (v === '0') {
        steps.push('输入语法');
        await p.keyboard.insertText('## ');
      } else {
        await key('Alt+F10');
        steps.push('输入 H2');
        await p.keyboard.insertText('H2');
        await key('Enter');
      }
      assert.match(await text(), /## 核对原始回执/);
      await key('Control+z');
      const before = await text(),
        r = await range();
      await p.evaluate(() => (window.originalView = window.editorAcceptance.view()));
      const size = await p.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: innerWidth }));
      await shot('zoom150');
      await mode('preview');
      const pane = p.locator('.markdown-preview-pane');
      await pane.focus();
      await key('Control+b');
      await key('Alt+F10');
      await key('Control+Alt+Enter');
      assert.equal(await text(), before);
      assert.equal(
        await p
          .locator('.lab-primary,.lab-sheet,.lab-sub,.markdown-format-toolbar,.markdown-table-editor')
          .count(),
        0,
      );
      await key('Control+f');
      await fill('查找阅读正文', '回执');
      await key('Escape');
      await mode('source');
      assert.deepEqual(await range(), r);
      assert(await p.evaluate(() => window.originalView === window.editorAcceptance.view()));
      return size;
    },
    async image() {
      await place('事务边界');
      await click(entry('插入图片'));
      await click('插入图片', p.locator('.lab-sheet'));
      const before = await text();
      assert(!before.includes('mosaicmind-resource:'));
      await click('插入就绪项到当前光标');
      assert.match(await text(), /!\[合成示意图.png\]\(mosaicmind-resource:/);
    },
  };
}
