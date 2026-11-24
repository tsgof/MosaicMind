import { openPageEditorOptions } from './page-appearance-controls.mjs';
export async function checkNavigationKeyboard(page, check, shot) {
  const button = name => page.getByRole('button', { name, exact: true });
  const rail = page.getByRole('navigation', { name: '文档左侧快速导航' });
  const items = rail.locator('[data-quick-id]');
  const list = rail.getByRole('group', { name: /^标题和段落/ });
  const focus = node => node.evaluate(el => el === document.activeElement);
  const replace = source => page.evaluate(source => {
    const v = window.editorAcceptance.view();
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: source }, selection: { anchor: 0 } });
  }, source);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForFunction(() => document.querySelectorAll('[data-quick-id]:enabled').length === 2);
  // Observe every state during a real edit; a 150ms debounce must not look empty.
  await page.evaluate(() => {
    window.navigationStates = [];
    const rail = document.querySelector('.quick-navigation');
    const sample = () => window.navigationStates.push({ status: rail.querySelector('[role="status"]')?.textContent,
      busy: rail.querySelector('[role="group"]')?.getAttribute('aria-busy') });
    new MutationObserver(sample).observe(rail, { subtree: true, attributes: true, childList: true, characterData: true });
    window.transientNavigationErrors = [];
    new MutationObserver(() => {
      const notice = document.querySelector('.markdown-notice')?.textContent;
      if (notice?.includes('快速导航不可用')) window.transientNavigationErrors.push(notice);
    }).observe(rail.closest('.cherry-markdown-panel'), { subtree: true, childList: true, characterData: true });
  });
  await replace(`# 第一章\n\n${Array.from({ length: 159 }, (_, i) => `段落 ${i + 1}。`).join('\n\n')}`);
  await page.waitForFunction(() => document.querySelectorAll('[data-quick-id]:enabled').length === 160);
  const states = await page.evaluate(() => [...new Set(window.navigationStates.map(state => JSON.stringify(state)))].map(state => JSON.parse(state)));
  check(`analysis announces updating, never empty, before the 160-entry result (${JSON.stringify(states)})`,
    states.some(s => s.busy === 'true' && s.status === '导航更新中…') && !states.some(s => s.status === '没有可导航的标题或段落') &&
    await page.evaluate(() => window.transientNavigationErrors.length === 0));
  check('160 live marks expose exactly one sequential Tab stop', await items.evaluateAll(nodes => nodes.filter(node => node.tabIndex === 0).length === 1));
  await button('查看书签').focus(); await page.keyboard.press('Tab');
  check('Tab from bookmark trigger enters the mark group', await focus(items.first()));
  await page.keyboard.press('ArrowDown');
  check('ArrowDown moves keyboard focus rather than body selection', await focus(items.nth(1)) && await page.evaluate(() => window.editorAcceptance.view().state.selection.main.head === 0));
  await page.keyboard.press('End');
  check('End reveals the last mark using the real scroll viewport', await items.last().evaluate(node => node === document.activeElement && node.matches(':focus-visible') && node.getBoundingClientRect().bottom <= node.parentElement.getBoundingClientRect().bottom + 1));
  await page.keyboard.press('ArrowRight');
  const summary = page.getByRole('dialog', { name: '段落摘要' });
  check('Right enters the selected mark summary', await focus(summary.getByRole('button', { name: '定位此处' })));
  await page.keyboard.press('Escape');
  check('summary Escape restores the mark and closes the card', await focus(items.last()) && await summary.count() === 0);
  await page.keyboard.press('Home');
  check('Home returns to the first mark', await focus(items.first()));
  await shot('keyboard-wide');
  await page.keyboard.press('Tab');
  check('Tab exits the mark group without walking the remaining 159 entries', await list.evaluate(el => !el.contains(document.activeElement)));
  await button('展开文档目录').press('Enter');
  check('opening the directory focuses its close control', await focus(button('收起文档目录')));
  await page.keyboard.press('Escape');
  check('directory Escape restores its opener, not the editor', await focus(button('展开文档目录')));
  await button('展开文档目录').press('Enter'); await page.keyboard.press('Enter');
  check('directory close button restores the same opener', await focus(button('展开文档目录')));
  await button('查看书签').press('Enter'); await page.keyboard.press('Escape');
  check('bookmark Escape still restores its opener', await focus(button('查看书签')));
  await page.setViewportSize({ width: 760, height: 560 });
  const expand = button('展开快速导航'), collapse = button('收起快速导航');
  await expand.press('Enter');
  check('narrow expanded toggle title, name and expanded state agree', await collapse.getAttribute('title') === '收起快速导航' && await collapse.getAttribute('aria-expanded') === 'true');
  await button('展开文档目录').press('Enter'); await page.keyboard.press('Escape');
  check('closing a narrow directory restores its visible drawer opener', await focus(button('展开文档目录')));
  await shot('keyboard-narrow');
  await collapse.press('Enter');
  check('collapsed narrow control name and state agree', await expand.getAttribute('aria-expanded') === 'false' && await focus(expand));
  await openPageEditorOptions(page); await page.getByRole('checkbox', { name: '左侧快速导航' }).uncheck();
  await button('展开文档目录').press('Enter'); await page.keyboard.press('Escape');
  check('temporary directory restores focus to Appearance with the rail hidden', await focus(button('页面与阅读')) && await rail.count() === 0);
  await openPageEditorOptions(page); await page.getByRole('checkbox', { name: '左侧快速导航' }).check(); await button('页面与阅读').click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await replace('');
  await page.waitForFunction(() => document.querySelector('.quick-navigation [role="status"]')?.textContent === '没有可导航的标题或段落');
  check('genuine empty state is not busy and renders one icon, not stacked text', await list.getAttribute('aria-busy') === 'false' && await rail.getByRole('status').evaluate(el => el.offsetHeight < 24 && !!el.querySelector('svg')));
  await shot('keyboard-empty');
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, ...args) {
      if (message.source === '# Synthetic worker failure') throw new Error('Synthetic worker failure');
      return post.call(this, message, ...args);
    };
  });
  await replace('# Synthetic worker failure');
  await page.locator('.markdown-notice').filter({ hasText: '快速导航不可用：Synthetic worker failure' }).waitFor();
  check('analysis errors appear in the document notice instead of rail loading or empty state', await list.getAttribute('aria-busy') === 'false' && await rail.getByRole('status').count() === 0);
  await replace('# 已恢复');
  await page.waitForFunction(() => document.querySelectorAll('[data-quick-id]:enabled').length === 1);
  check('a fresh successful analysis clears its old error notice', await page.locator('.markdown-notice').filter({ hasText: 'Synthetic worker failure' }).count() === 0);
}
