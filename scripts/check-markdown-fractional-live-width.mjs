import fs from 'node:fs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const source = fs.readFileSync(new URL('../markdown-test-suite.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n') +
  '\n```text\n' + Array.from({ length: 90 }, (_, i) => `long active code line ${i}`).join('\n') + '\n```\n';
const frame = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

export async function rejectFractionalWidthFix(page) {
  let intercepted = false;
  await page.route(/\/src\/editor\/nativeMarkdownSession\.ts(?:\?|$)/, async route => {
    const response = await route.fetch(), body = await response.text();
    const fixed = 'const resized = this.liveWidth !== value.width;';
    intercepted = body.includes(fixed);
    await route.fulfill({ response, body: body.replace(fixed, 'const resized = parseFloat(this.input.style.width) !== value.width;') });
  });
  return () => { if (!intercepted) throw Error('Fractional width negative control did not reach the production code'); };
}

export async function checkFractionalLiveWidth(page, check, shot, setInput, verifyProbe = () => {}) {
  await setInput('compatible');
  verifyProbe();
  await selectMarkdownDisplay(page, '即时编辑');
  const style = await page.addStyleTag({ content: '.cm-live-markdown .cm-content { max-width: 743.34375px !important; }' });
  try {
    await frame(page);
    await page.locator('.cm-content').evaluate((node, source) => {
      const view = node.cmTile.root.view;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source },
        selection: { anchor: source.indexOf('long active code line 30') }, scrollIntoView: true });
    }, source);
    await frame(page);
    const slot = page.locator('.cm-native-live-slot');
    const initial = await slot.evaluate(el => {
      const input = el.closest('.cm-editor').querySelector('textarea');
      const box = el.getBoundingClientRect();
      return { width: box.width, height: box.height, value: input.value.includes('long active code line 30') };
    });
    check(`the native block at fractional width retains its full measured height: ${JSON.stringify(initial)}`,
      initial.width % 1 !== 0 && initial.height > 1000 && initial.value);
    await slot.evaluate(el => {
      const pane = el.closest('.cm-scroller');
      pane.scrollTop += el.getBoundingClientRect().top - pane.getBoundingClientRect().top + 950;
    });
    await frame(page);
    check('scrolling inside the tall block shows its native textarea', await page.locator('.markdown-native-input').evaluate(input => {
      const box = input.getBoundingClientRect(), pane = input.closest('.cm-scroller').getBoundingClientRect();
      return input.scrollTop > 700 && box.top < pane.top + 10 && box.bottom > pane.top + 250;
    }));
    await shot('fractional-width-inside-active-block');
    for (const top of [468, 3600, 700]) {
      await page.locator('.cm-scroller').evaluate((pane, top) => { pane.scrollTop = top; }, top);
      await frame(page);
      check(`scroll to ${top} renders actual document rows, not a blank virtual region`, await page.locator('.cm-content').evaluate(node => {
        const pane = node.closest('.cm-scroller').getBoundingClientRect();
        return [...node.querySelectorAll('.cm-line')].filter(row => {
          const box = row.getBoundingClientRect();
          return box.bottom > pane.top && box.top < pane.bottom && row.innerText.trim();
        }).length >= 3;
      }));
    }
    await shot('fractional-width-after-fast-scroll');
    check('scroll preserves document and selection', await page.locator('.cm-content').evaluate((node, source) => {
      const { state } = node.cmTile.root.view;
      return state.doc.toString() === source && state.selection.main.head === source.indexOf('long active code line 30');
    }, source));
  } finally { await style.evaluate(node => node.remove()); }
}
