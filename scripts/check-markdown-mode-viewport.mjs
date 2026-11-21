import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

// Hold CM's visibility notification at the hidden state after a mode switch.
// Actual scroll and layout remain native; this models a late observer callback.
async function delayEditorVisibility(page) {
  await page.addInitScript(() => {
    const NativeObserver = window.IntersectionObserver;
    const observers = [];
    let delayed = false;
    window.IntersectionObserver = class extends NativeObserver {
      constructor(callback, options) {
        super((entries, observer) => {
          if (!delayed || !entries.some(entry => entry.target.closest('.cm-editor'))) callback(entries, observer);
        }, options);
        if (options?.threshold?.includes?.(.001)) observers.push(callback);
      }
    };
    window.delayEditorVisibility = () => {
      delayed = true;
      for (const callback of observers) callback([{ intersectionRatio: 0 }]);
    };
  });
}

async function prepareModeViewport(page) {
  await delayEditorVisibility(page);
  const negative = process.argv.includes('--live-scroll-negative-control');
  let intercepted = false;
  if (negative) await page.route(/\/src\/editor\/markdownLive\.ts(?:\?|$)/, async route => {
    const response = await route.fetch(), body = await response.text();
    const refresh = /(?:this\.)?view\.requestMeasure\(\)/g;
    intercepted = [...body.matchAll(refresh)].length === 2;
    await route.fulfill({ response, body: body.replace(refresh, 'void 0') });
  });
  return () => { if (negative) assert.ok(intercepted, 'negative control removed both explicit viewport measurements'); };
}

const frames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));

export async function checkModeViewport(page, check, shot, {
  setInput = inputMode => page.evaluate(inputMode => window.editorAcceptance.settings.getState().change({ inputMode, sync: false }), inputMode),
  staleObserver = false,
} = {}) {
  const sections = Array.from({ length: 90 }, (_, n) => `## Section ${n}\n\nReading marker ${n}. ${'Text with **emphasis** and a link. '.repeat(6)}\n\n`);
  const active = '```text\n' + Array.from({ length: 110 }, (_, n) => `Active code line ${n}`).join('\n') + '\n```\n\n';
  const source = active + sections.join('');
  const mode = name => selectMarkdownDisplay(page, name);
  const seek = (position, pane = 'source') => page.evaluate(({ position, pane }) => {
    const v = document.querySelector('.cm-content').cmTile.root.view;
    const notes = document.querySelector('.markdown-preview-pane');
    if (pane === 'preview') {
      const node = [...notes.querySelectorAll('h2')].find(el => el.textContent === `Section ${position}`);
      if (!node) throw Error('Fixture heading missing');
      notes.scrollTop += node.getBoundingClientRect().top - notes.getBoundingClientRect().top;
      return;
    }
    v.scrollDOM.scrollTop = (v.scrollDOM.scrollHeight - v.scrollDOM.clientHeight) * position;
  }, { position, pane });
  const viewport = () => page.evaluate(() => {
    const v = document.querySelector('.cm-content').cmTile.root.view;
    const pane = document.querySelector('.markdown-panes').dataset.mode;
    const input = v.dom.querySelector('.markdown-native-input');
    const box = (pane === 'preview' ? document.querySelector('.markdown-preview-pane') : v.scrollDOM).getBoundingClientRect();
    const rows = pane === 'preview' ? document.querySelectorAll('.markdown-preview-pane h2') : v.contentDOM.querySelectorAll('.cm-line');
    const visible = [...rows].filter(el => {
      const r = el.getBoundingClientRect();
      return el.textContent.trim() && r.bottom > box.top + 6 && r.top < box.bottom - 6;
    }).map(el => el.textContent);
    const slot = v.contentDOM.querySelector('.cm-native-live-slot')?.getBoundingClientRect();
    return { visible, top: v.scrollDOM.scrollTop, preview: document.querySelector('.markdown-preview-pane').scrollTop,
      slot: slot ? [slot.top - box.top, slot.bottom - box.top] : null,
      input: input ? [input.getBoundingClientRect().top - box.top, input.clientHeight, input.scrollTop] : null };
  });
  await page.evaluate(source => {
    const v = document.querySelector('.cm-content').cmTile.root.view; window.modeViewportView = v;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: source }, selection: { anchor: 18, head: 10 } });
  }, source);
  await setInput('compatible');
  await mode('即时编辑');
  await seek(.08); await frames(page);
  const activeOffset = (await viewport()).input?.[2];
  await mode('源码'); await frames(page);
  await mode('即时编辑'); await frames(page);
  const returnedOffset = (await viewport()).input?.[2];
  check(`round-trip within a tall active native block (${activeOffset} to ${returnedOffset})`,
    activeOffset > 400 && Math.abs(returnedOffset - activeOffset) <= 35);
  for (const point of [.04, .86, .16, .7, .02, 1, .3]) {
    await seek(point); await frames(page);
    const view = await viewport();
    const visibleInput = view.slot?.[0] < 100 && view.slot[1] > 100 && view.input?.[0] < 100 && view.input[0] + view.input[1] > 100;
    check(`fast native live scroll ${point} leaves visible text`, view.visible.length > 0 || visibleInput);
  }
  await shot('live-after-fast-scroll');
  await mode('源码'); await frames(page);
  const sourceInput = page.locator('.markdown-native-input');
  check('live to native source keeps viewport away from old selection', await sourceInput.evaluate(el => el.scrollTop > 1500));
  await mode('阅读预览'); await frames(page);
  await page.locator('.markdown-preview-pane h2').filter({ hasText: /^Section 55$/ }).waitFor({ state: 'attached' });
  await seek(55, 'preview'); await frames(page);
  await seek(55, 'preview'); await frames(page); await shot('reading-at-section-55');
  await mode('即时编辑'); await frames(page);
  check('reading to live follows section 55, not the old selection', (await viewport()).visible.some(line => line.includes('Section 55')));
  await shot('live-at-section-55');
  await mode('分栏'); await frames(page);
  await shot('split-at-section-55');
  check('split preview stays at the same section', await page.locator('.markdown-preview-pane h2').filter({ hasText: /^Section 55$/ }).evaluate(node => {
    const top = node.getBoundingClientRect().top, pane = node.closest('.markdown-preview-pane').getBoundingClientRect();
    return top >= pane.top - 30 && top < pane.top + 100;
  }));
  await page.locator('.markdown-preview-pane').focus();
  await seek(38, 'preview'); await frames(page);
  await seek(38, 'preview'); await frames(page);
  await shot('split-preview-at-section-38');
  await mode('即时编辑'); await frames(page);
  const fromSplit = await viewport();
  check(`leaving split follows the pane the reader last used: ${fromSplit.visible[0]}`, fromSplit.visible.some(line => line.includes('Section 38')));
  await shot('live-from-split-preview');
  await setInput('standard');
  await mode('即时编辑'); await frames(page);
  if (staleObserver) await page.evaluate(() => window.delayEditorVisibility());
  const scroller = page.locator('.cm-scroller');
  await scroller.hover();
  for (const delta of [-6250, 9000, -12400, 10800]) {
    await page.mouse.wheel(0, delta); await frames(page);
    const view = await viewport();
    check(`standard live wheel (${delta}) leaves text in the viewport, not a virtual gap`, view.visible.length >= 2);
  }
  await shot(staleObserver ? 'live-with-delayed-observer' : 'standard-live-after-wheel');
  check('same editor and backward selection, with byte-identical source', await page.evaluate(source => {
    const v = document.querySelector('.cm-content').cmTile.root.view, selection = v.state.selection.main;
    return v === window.modeViewportView && selection.anchor === 18 && selection.head === 10 && v.state.doc.toString() === source;
  }, source));
}

export async function prepareViewportProbe(page) {
  if (process.argv.includes('--fractional-live-width')) {
    const { checkFractionalLiveWidth, rejectFractionalWidthFix } = await import('./check-markdown-fractional-live-width.mjs');
    const verify = process.argv.includes('--fractional-negative') ? await rejectFractionalWidthFix(page) : undefined;
    return (check, shot) => checkFractionalLiveWidth(page, check, shot,
      inputMode => page.evaluate(inputMode => window.editorAcceptance.settings.getState().change({ inputMode }), inputMode), verify);
  }
  const verify = await prepareModeViewport(page);
  return (check, shot) => { verify(); return checkModeViewport(page, check, shot, { staleObserver: true }); };
}
