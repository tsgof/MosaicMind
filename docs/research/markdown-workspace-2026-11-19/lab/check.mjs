import { gallery } from './gallery.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { start, out } from './server.mjs';
import { chromium } from './browser.mjs';
import { tester } from './tasks.mjs';
import { keys, wrong, stale, chineseFilter, roundtrip } from './negatives.mjs';
const run = process.env.LAB_RUN || new Date().toISOString().replace(/[:.]/g, '-'),
  dir = path.join(out, run);
fs.mkdirSync(dir, { recursive: true });
const external = process.env.LAB_PORT;
const app = external
  ? {
      url: (v, s) =>
        `http://127.0.0.1:${external}/docs/audit/markdown-workspace-lab/fixture/index.html?v=${v}&scene=${s}`,
    }
  : await start();
const browser = await chromium.launch({ channel: 'msedge', args: ['--disable-gpu'] });
const results = [];
console.log(dir, browser.version());
try {
  for (const v of process.env.LAB_VARIANTS || '0ABCD') {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
    const p = await ctx.newPage();
    p.setDefaultTimeout(4200);
    let errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const go = async (scene = 'paragraph') => {
      await p.goto(app.url(v, scene), { waitUntil: 'load', timeout: 45000 });
      await p.locator(`html[data-scene-ready="${scene}"]`).waitFor({ timeout: 16000 });
      await p.evaluate(() => document.fonts.ready);
    };
    await p.goto(app.url(v, 'paragraph'), { waitUntil: 'networkidle', timeout: 45000 });
    errors = [];
    for (const id of (
      process.env.LAB_CASES ||
      'T1 T2 T3 T4 T5 T6 T7 keys wrong roundtrip scenes' +
        (v !== '0' ? ' stale chineseFilter' : '') +
        (v === 'A' ? ' image' : '')
    ).split(' ')) {
      const t = tester(p, v, dir);
      let result = { v, id },
        metrics = null;
      errors = [];
      try {
        await p.setViewportSize({ width: 1440, height: 900 });
        await go();
        await p.evaluate(() => {
          window.trace = [];
          let inside = true;
          document.addEventListener('focusin', (e) => {
            const body = !!e.target.closest('.cm-content,.markdown-native-input');
            if (inside && !body)
              window.trace.push({
                type: 'leave',
                to: e.target.getAttribute('aria-label') || e.target.textContent?.slice(0, 16),
              });
            inside = body;
          });
          document.addEventListener(
            'click',
            (e) => {
              const b = e.target.closest('button,select');
              if (b)
                window.trace.push({
                  type: 'click',
                  name: b.getAttribute('aria-label') || b.textContent,
                  x: e.clientX,
                  y: e.clientY,
                });
            },
            true,
          );
        });
        if (id === 'scenes') {
          for (const scene of ['empty', 'paragraph', 'selection', 'table', 'read', 'narrow']) {
            await p.setViewportSize(
              scene === 'narrow' ? { width: 560, height: 780 } : { width: 1440, height: 900 },
            );
            await go(scene);
            if (['selection', 'table', 'narrow'].includes(scene)) {
              if (v === '0') {
                if (scene === 'selection') await t.key('Alt+F10');
                else if (scene === 'table') await t.key('Control+Alt+Enter');
                else await t.click('插入', p.locator('.markdown-format-toolbar'));
              } else if (v === 'A' && scene !== 'narrow') {
                await p.locator('.lab-gutter').click();
              } else
                await t.click(
                  t.entry(scene === 'table' ? '编辑此表格' : scene === 'narrow' ? '新建表格' : '添加链接'),
                );
            }
            await t.shot(scene);
            const geometry = await p.evaluate(() => {
              const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect(),
                body = rect('.markdown-source'),
                sheet = rect('.lab-sheet,.markdown-selection-toolbar,.markdown-tool-options'),
                header = rect('.lab-chrome,.editor-toolbar');
              return {
                bodyTop: body?.top,
                sheetHeight: sheet?.height,
                headerHeight: header?.height,
                overlayPx2:
                  body && sheet
                    ? Math.max(0, Math.min(body.right, sheet.right) - Math.max(body.left, sheet.left)) *
                      Math.max(0, Math.min(body.bottom, sheet.bottom) - Math.max(body.top, sheet.top))
                    : 0,
                overflow: document.documentElement.scrollWidth - innerWidth,
              };
            });
            (result.details ??= {})[scene] = geometry;
          }
        } else {
          result.details = await ({ keys, wrong, stale, chineseFilter, roundtrip }[id]?.(p, v, t) ?? t[id]());
          await t.shot(id);
        }
        if (errors.length) throw Error(errors.join(';'));
        result.ok = true;
      } catch (e) {
        result.ok = false;
        result.error = String(e.message);
        await t.shot(id + '-failed').catch(() => {});
      }
      metrics = await p.evaluate(() => window.trace || []);
      result.steps = t.steps;
      result.trace = metrics;
      result.leaves = metrics.filter((x) => x.type === 'leave').length;
      result.errors = errors;
      results.push(result);
      fs.writeFileSync(
        path.join(dir, 'results.json'),
        JSON.stringify({ browser: browser.version(), results }, null, 2),
      );
      console.log(v, id, result.ok ? 'PASS' : 'FAIL ' + result.error?.slice(0, 170));
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  await app.server?.close();
}
gallery(dir);
// Known baseline mismatch is a finding, not a broken harness. Any different failure is fatal.
if (
  results.some(
    (r) =>
      !r.ok &&
      !(
        r.v === '0' &&
        ((r.id === 'T5' && r.error.startsWith('Esc 应回查找起点')) ||
          (r.id === 'roundtrip' && r.error.startsWith('scroll ')))
      ),
  )
)
  process.exitCode = 1;
