import fs from 'node:fs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const fixture = fs.readFileSync(new URL('../markdown-test-suite.md', import.meta.url), 'utf8').replace(/\r\n/gu, '\n');
const tail = '末尾回归锚点';
const source = `${fixture.trimEnd()}\n\n## ${tail}\n\n滚回此处时，标题附近也要正常绘制。\n`;
const frame = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

// DOM boxes alone would accept an unpainted projection (the textarea is a separate layer).
async function painted(page, text, screenshot) {
  return page.locator('.cm-content').evaluate(async (node, { text, png }) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let run;
    while ((run = walker.nextNode()) && !(run.textContent ?? '').includes(text)) { /* find the text run */ }
    if (!run) return false;
    const from = run.textContent.indexOf(text), range = document.createRange();
    range.setStart(run, from); range.setEnd(run, from + text.length);
    const rect = range.getBoundingClientRect(), clip = node.parentElement.getBoundingClientRect();
    const image = new Image(); image.src = 'data:image/png;base64,' + png; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext('2d'), scale = image.width / innerWidth;
    ctx.drawImage(image, 0, 0);
    const left = Math.ceil(Math.max(clip.left, rect.left) * scale), top = Math.ceil(Math.max(clip.top, rect.top) * scale);
    const right = Math.floor(Math.min(clip.right, rect.right) * scale), bottom = Math.floor(Math.min(clip.bottom, rect.bottom) * scale);
    if (right <= left || bottom <= top) return false;
    const pixels = ctx.getImageData(left, top, right - left, bottom - top).data;
    ctx.fillStyle = getComputedStyle(run.parentElement).color; ctx.fillRect(0, 0, 1, 1);
    const rgb = ctx.getImageData(0, 0, 1, 1).data;
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (Math.abs(pixels[i] - rgb[0]) + Math.abs(pixels[i + 1] - rgb[1]) + Math.abs(pixels[i + 2] - rgb[2]) < 50) ink++;
    }
    return ink >= 15;
  }, { text, png: screenshot.toString('base64') });
}

export async function checkLiveReturn(page, check, shot) {
  const mode = name => selectMarkdownDisplay(page, name);
  await page.evaluate(async text => {
    const v = window.editorAcceptance.view();
    window.liveReturnView = v;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text } });
    const heading = text.indexOf('## 1. 标题');
    v.dispatch({ selection: { anchor: heading + 7, head: heading + 3 } });
    const settings = window.editorAcceptance.settings;
    const canvas = document.createElement('canvas'); canvas.width = 40; canvas.height = 30;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#788597'; ctx.fillRect(0, 0, 40, 30);
    ctx.fillStyle = '#c9b8ad'; ctx.fillRect(20, 0, 20, 30);
    await settings.getState().change({ inputMode: 'compatible', sync: false, readingEnhancement: { mode: 'glass' },
      backdrop: { ...settings.getState().value.backdrop, kind: 'image', image: canvas.toDataURL() } });
  }, source);
  const original = await page.evaluate(() => JSON.stringify(window.liveReturnView.state.selection.toJSON()));
  const input = page.locator('.markdown-native-input');
  const visible = (text) => page.locator('.cm-content').evaluate((node, text) => {
    const viewBox = node.parentElement.getBoundingClientRect();
    const lines = [...node.querySelectorAll('.cm-line')].filter(line => {
      const box = line.getBoundingClientRect();
      return box.top < viewBox.bottom && box.bottom > viewBox.top && line.textContent?.trim();
    });
    return lines.length >= 2 && lines.some(line => line.textContent.includes(text));
  }, text);
  await mode('源码');
  await frame(page);
  await input.evaluate(node => node.scrollTop = node.scrollHeight);
  await frame(page);
  await shot('compatible-before-live-return');
  await mode('即时编辑');
  await frame(page);
  const blankProjection = process.argv.includes('--live-projection-negative-control');
  if (blankProjection) await page.addStyleTag({ content: '.cm-native-live .cm-content { visibility: hidden !important; }' });
  const tailShot = await shot('compatible-live-at-tail');
  check('returning from compatible source reveals the region that was just scrolled into view', await visible(tail));
  check('projected heading paints real glyphs over the glass background', await painted(page, tail, tailShot));

  await mode('分栏');
  await frame(page);
  await input.evaluate(node => node.scrollTop = 0);
  await frame(page);
  await mode('即时编辑');
  await frame(page);
  check('returning from compatible split displays the projected text near the top, not only the active source slot', await visible('文档元数据'));
  await shot('compatible-live-at-top');
  for (const channel of ['compatible', 'standard']) {
    await page.evaluate(channel => window.editorAcceptance.settings.getState().change({ inputMode: channel }), channel);
    for (let i = 0; i < 4; i++) {
      await mode('阅读预览');
      await page.locator('.markdown-preview-pane').evaluate(node => node.scrollTop = 0);
      await mode('即时编辑');
      await frame(page);
      check(`${channel} reading round trip ${i + 1} displays projected document content`, await visible('文档元数据'));
    }
    await shot(`${channel}-live-reading-return`);
  }
  check('returning to live mode preserves the exact source, reverse selection and editor instance', await page.evaluate(({ original, source }) => {
    const v = window.editorAcceptance.view();
    return v === window.liveReturnView && JSON.stringify(v.state.selection.toJSON()) === original && v.state.doc.toString() === source &&
      window.editorAcceptance.store.getState().draft.content.source === source;
  }, { original, source }));
  const undo = page.getByRole('button', { name: '撤销编辑', exact: true });
  await undo.click();
  check('the original undo entry is still available after mode switches', !await page.evaluate(tail => window.editorAcceptance.view().state.doc.toString().includes(tail), tail));
}
