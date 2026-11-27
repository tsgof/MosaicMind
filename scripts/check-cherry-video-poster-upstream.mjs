import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { cherryVideoFixture, makeInlineMediaFiles } from './markdown-media-fixtures.mjs';

const { origin: mediaOrigin, movie, cover, source: fixture } = cherryVideoFixture;
const poster = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#234766"/><circle cx="160" cy="90" r="42" fill="#ffc872"/></svg>';

const { out, observations } = await runCherryUpstream({ feature: 'video-poster', fixture,
  async exercise({ page, address, screenshot, observations, out }) {
    const video = makeInlineMediaFiles(out)[1];
    const requests = [];
    await page.route(`${mediaOrigin}/**`, async route => {
      const url = route.request().url();
      requests.push(url);
      if (url === cover) return route.fulfill({ body: poster, contentType: 'image/svg+xml' });
      assert.equal(url, movie);
      return route.fulfill({ body: video.bytes, contentType: video.mime });
    });
    await page.route('**/images/demo-dog.png*', route => route.fulfill({ body: poster, contentType: 'image/svg+xml' }));
    await page.setViewportSize({ width: 1200, height: 760 });
    const player = page.locator('.cherry-previewer video');
    for (const [mode, theme, width] of [['edit&preview', 'light', 1200], ['previewOnly', 'dark', 500]]) {
      const start = requests.length;
      const params = new URLSearchParams({ mode, theme });
      await page.setViewportSize({ width, height: 760 });
      await page.goto(`${address}?${params}`);
      await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
      const beforePlay = await player.evaluate(el => ({ src: el.src, poster: el.poster, controls: el.controls,
        paused: el.paused, autoplay: el.autoplay, preload: el.preload, currentTime: el.currentTime }));
      assert.deepEqual(beforePlay, { src: movie, poster: cover, controls: true, paused: true,
        autoplay: false, preload: 'metadata', currentTime: 0 });
      const beforePlayRequests = [...new Set(requests.slice(start))];
      assert.deepEqual(beforePlayRequests.sort(), [movie, cover].sort());
      await screenshot(`${mode === 'previewOnly' ? '02' : '01'}-${theme}-before-play`);
      await player.evaluate(el => el.play());
      await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.15);
      await player.evaluate(el => el.pause());
      assert.equal(await page.evaluate(() => window.cherry.getValue()), fixture);
      observations.push({ mode, theme, width, beforePlay, beforePlayRequests, playback: true });
    }
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address);
    const insertion = page.locator('.cherry-dropdown-item').filter({ has: page.locator('.cherry-menu-video') });
    await page.locator('.cm-content').click();
    await page.locator('.cm-content').press('End');
    await page.locator('.cm-content').press('Enter');
    await page.locator('.cherry-toolbar-insert').click();
    await screenshot('03-insert-menu');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), insertion.click()]);
    assert.equal(await chooser.element().getAttribute('accept'), 'video/*');
    assert.equal(chooser.isMultiple(), false);
    await chooser.setFiles({ name: 'synthetic.mp4', mimeType: video.mime, buffer: video.bytes });
    await page.waitForFunction(() => window.cherry.getValue().includes('{poster=images/demo-dog.png?poster=true}'));
    const inserted = await page.evaluate(() => window.cherry.getValue());
    assert.match(inserted, /!video\[synthetic[^\]]*\]\(images\/demo-dog\.png\)\{poster=images\/demo-dog\.png\?poster=true\}/u);
    await page.waitForFunction(() => document.querySelectorAll('video')[1]?.error?.code === 4);
    observations.push({ action: 'default-file-chooser', accept: 'video/*', multiple: false, inserted,
      demoVideoError: await player.nth(1).evaluate(el => el.error.code) });
    await screenshot('04-default-insertion');
  },
});
console.log(`${observations.length} upstream video observations; evidence: ${out}`);
