import assert from 'node:assert/strict';

export const publicVideo = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
export const externalVideoDesktopFixture = `# 外链视频合成文档\n\n!video[公开视频测试](${publicVideo}){poster=https://unused.example.invalid/never.png}\n`;

export async function verifyExternalVideo({ run, click, key, wait, shot, mark }) {
  const trigger = '.markdown-inline-media > button';
  const review = '.workspace-dialog[aria-label="加载外链视频"]';
  await wait('external video entry', () => run(trigger => !!document.querySelector(trigger), trigger));
  assert.equal(await run(() => document.querySelector('video') !== null), false);
  await click(trigger);
  await wait('review shows exact source', () => run((review, source) => document.querySelector(review)?.textContent.includes(source), review, publicVideo));
  await shot('remote-video-confirm');
  await key('Escape', 27);
  await wait('no player after cancellation', () => run(review => !document.querySelector(review) && !document.querySelector('video'), review));
  const denied = await run(async () => {
    try { await window.__TAURI_INTERNALS__.invoke('download_external_video', { id: crypto.randomUUID(), url: 'https://127.0.0.1/x.mp4' }); }
    catch (error) { return String(error); }
    return '';
  });
  assert.match(denied, /公网 HTTPS/u);
  mark('preview and cancellation mount no video; native command refuses loopback URL');
  await click(trigger);
  await click(`${review} button`, 1);
  try {
    await wait('public HTTPS MP4 decoded', () => run(() => {
      const video = document.querySelector('video');
      const response = document.querySelector('.markdown-inline-media [role=status]')?.textContent;
      if (response && !response.includes('正在加载')) throw new Error(response);
      return video?.videoWidth > 0;
    }), 200);
  } catch (error) {
    await shot('remote-video-failure');
    throw new Error(`${error.message}: ${await run(() => document.querySelector('.markdown-inline-media [role=status]')?.textContent)}`);
  }
  const media = await run(() => {
    const video = document.querySelector('video');
    const initial = [video.paused, video.controls, video.autoplay, video.poster, video.src.startsWith('blob:')];
    video.currentTime = Math.min(video.duration / 2, 1);
    return initial;
  });
  assert.deepEqual(media, [true, true, false, '', true]);
  await wait('seek succeeds', () => run(() => {
    const video = document.querySelector('video');
    return video.currentTime > 0 && !video.seeking;
  }));
  await shot('remote-video-ready');
  await click(trigger);
  assert.equal(await run(() => document.querySelector('video') !== null), false);
  mark('public fixture loaded over verified native HTTPS, decoded and seeked in WebView2, then released');
}
