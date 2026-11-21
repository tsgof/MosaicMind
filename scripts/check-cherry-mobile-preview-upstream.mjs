import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { mobilePreviewFixture as fixture } from './cherry-mobile-preview-fixture.mjs';

const upstream = path.resolve('docs/audit/cherry-source-gap-2026-11-20/upstream');
const pinned = '3a5868d51ce28634cafbf4259e4ff6e3eb36fb57';
assert.equal(execFileSync('git', ['-C', upstream, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), pinned);
const clientStyles = ['global.css', 'app.css'].map(file => {
  const rel = `packages/client/src/styles/${file}`;
  const style = readFileSync(path.join(upstream, rel), 'utf8');
  assert.equal(style.replaceAll('\r\n', '\n'), execFileSync('git', ['-C', upstream, 'show', `${pinned}:${rel}`], { encoding: 'utf8' }));
  return style;
});

const { out, observations } = await runCherryUpstream({
  feature: 'mobile-preview', fixture, withBrowser: withCherryTestBrowser,
  init: { toolbars: { sidebar: ['mobilePreview'], toc: false } },
  async exercise({ page, address, screenshot, observations: notes }) {
    page.setDefaultTimeout(8000);
    const useDesktopShell = async () => {
      await page.evaluate(() => {
        const cherry = document.getElementById('cherry');
        const shell = document.createElement('div');
        shell.id = 'markdown-editor';
        cherry.before(shell);
        shell.append(cherry);
      });
      for (const content of clientStyles) await page.addStyleTag({ content });
    };
    const phone = page.locator('.cherry-sidebar .cherry-toolbar-phone');
    const preview = page.locator('.cherry-previewer');
    const mobile = preview.locator('.cherry-mobile-previewer-content');
    const capture = () => page.evaluate(() => {
      const button = document.querySelector('.cherry-sidebar .cherry-toolbar-phone');
      const desktop = document.querySelector('.cherry-previewer');
      const body = desktop?.querySelector('.cherry-mobile-previewer-content') ?? null;
      const rect = node => node?.getBoundingClientRect();
      const target = desktop?.querySelector('h2:nth-of-type(5)');
      const data = {
        source: window.cherry.getMarkdown(), phoneTitle: button?.getAttribute('title'), icon: button?.firstElementChild?.className,
        phoneVisible: !!button?.getClientRects().length, phoneTabIndex: button?.tabIndex, phoneWidth: rect(button)?.width,
        rightInset: button ? innerWidth - rect(button).right : null,
        desktopWidth: rect(desktop)?.width, viewportWidth: innerWidth,
        mobileWidth: rect(body)?.width ?? null, mobileHeight: rect(body)?.height ?? null,
        padding: body ? getComputedStyle(body).padding : null,
        overflow: body ? getComputedStyle(body).overflowY : null,
        y: desktop?.scrollTop, mobileY: body?.scrollTop ?? null,
        landmarkOffset: target ? rect(target).top - rect(body ?? desktop).top : null,
        previousLandmarkStillConnected: window.r07Landmark?.isConnected ?? null,
      };
      return data;
    });
    const record = async name => {
      const result = await capture();
      assert.equal(result.source, fixture);
      const { source: _source, ...evidence } = result;
      notes.push({ name, ...evidence });
      await screenshot(name);
      return evidence;
    };
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(address);
    await phone.waitFor();
    await preview.getByRole('heading', { name: /第 5 节/u }).waitFor();
    const wide = await record('01-split-wide');
    assert.equal(wide.phoneTitle, '移动端预览');
    assert.equal(wide.phoneWidth, 30);
    assert.equal(wide.phoneTabIndex, -1);
    assert.equal(wide.mobileWidth, null);
    await phone.click();
    await mobile.waitFor();
    const enabled = await record('02-split-mobile');
    assert.equal(enabled.mobileWidth, 375);
    assert.equal(enabled.padding, '25px 30px');
    assert.equal(enabled.overflow, 'scroll');
    assert.equal(enabled.desktopWidth, wide.desktopWidth);

    await page.evaluate(() => {
      const scroller = document.querySelector('.cherry-mobile-previewer-content');
      const heading = [...scroller.querySelectorAll('h2')].find(node => node.textContent.includes('锚点检查'));
      window.r07Landmark = heading;
      scroller.scrollTop += heading.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 30;
    });
    await page.waitForFunction(() => document.querySelector('.cherry-mobile-previewer-content')?.scrollTop > 300);
    const scrolled = await record('03-mobile-at-landmark');
    assert.ok(scrolled.mobileY > 300);
    await phone.click();
    await mobile.waitFor({ state: 'detached' });
    const returned = await record('04-return-wide');
    assert.equal(returned.previousLandmarkStillConnected, false);
    assert.equal(returned.mobileWidth, null);

    await page.goto(address + '?mode=previewOnly');
    await preview.getByRole('heading', { name: /第 5 节/u }).waitFor();
    const reading = await record('05-reading-wide');
    assert.equal(reading.phoneVisible, false, 'bare library hides configured sidebar in previewOnly');
    await useDesktopShell();
    await phone.waitFor();
    const desktopReading = await record('06-desktop-reading-wide');
    assert.equal(desktopReading.phoneWidth, 30);
    await phone.click();
    await mobile.waitFor();
    const desktopMobile = await record('07-desktop-reading-mobile');
    assert.equal(desktopMobile.mobileWidth, 375);
    await page.evaluate(() => window.cherry.switchModel('edit&preview'));
    await mobile.waitFor();
    assert.equal((await record('08-desktop-back-to-split')).mobileWidth, 375);

    await page.setViewportSize({ width: 560, height: 720 });
    await page.goto(address + '?theme=dark');
    await useDesktopShell();
    await phone.click();
    await mobile.waitFor();
    const narrow = await record('09-desktop-dark-narrow-split');
    assert.equal(narrow.mobileWidth, 375);
    assert.ok(narrow.mobileWidth > narrow.desktopWidth);
  },
});
console.log(`${observations.length} upstream mobile preview observations; evidence: ${out}`);
