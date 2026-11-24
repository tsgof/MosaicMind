import { openPageAppearance } from './page-appearance-controls.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml, cherryWorkbenchSource } from './cherry-workbench-source.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { checkMarkdownAppearance } from './check-markdown-appearance.mjs';
import { checkReadingPlate } from './check-reading-plate.mjs';
import { checkTextHalo } from './check-text-halo.mjs';
import { checkReadingEnhancement } from './check-reading-enhancement.mjs';
import { checkLocalBlurScroll } from './check-local-blur-scroll.mjs';
import { checkTitleBackdrop } from './check-title-backdrop.mjs';

const cases = { scroll: (page, check, screenshot, { artifact }) => checkLocalBlurScroll(page, check, screenshot, artifact),
  appearance: checkMarkdownAppearance, title: checkTitleBackdrop, plate: checkReadingPlate, halo: checkTextHalo, reading: checkReadingEnhancement };
const requested = process.argv[2], exercise = cases[requested];
assert.ok(exercise, `Pass one case: ${Object.keys(cases).join(', ')}`);
const out = path.resolve(`docs/audit/paper-${requested}-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(cherryWorkbenchSource + '\n\n' + Array.from({ length: 45 }, (_, i) => `Paragraph ${i + 1}`).join('\n\n'), { title: true, writing: true, appearanceSettings: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: { host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
await server.listen();
const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
const checks = [];
try {
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    await page.setViewportSize({ width: 1280, height: 850 });
    await page.goto(address);
    await page.getByRole('button', { name: '页面与阅读', exact: true }).waitFor();
    if (requested === 'halo') {
      const group = await openPageAppearance(page);
      await group.getByRole('button', { name: '图片', exact: true }).click();
      const image = await page.evaluate(() => {
        const canvas = document.createElement('canvas'); canvas.width = 800; canvas.height = 400;
        const ctx = canvas.getContext('2d'); ctx.fillStyle = '#a4b6ae'; ctx.fillRect(0, 0, 800, 400);
        return canvas.toDataURL().split(',')[1];
      });
      await group.getByLabel('上传背景图片').setInputFiles({ name: '合成柔光背景.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') });
      await group.getByText('合成柔光背景.png', { exact: true }).waitFor();
      await page.keyboard.press('Escape');
    }
    await exercise(page, (name, pass) => checks.push({ name, pass: !!pass }), screenshot, {
      artifact: (name, bytes, ext = 'png') => fs.writeFileSync(path.join(out, `${name}.${ext}`), bytes),
    });
    const failed = checks.filter(item => !item.pass);
    assert.deepEqual(failed, []);
  });
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  console.log(`${requested}: ${checks.filter(item => item.pass).length}/${checks.length} — ${out}`);
  await server.close();
}
