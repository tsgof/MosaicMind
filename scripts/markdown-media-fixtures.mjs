import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const cherryVideoOrigin = 'https://cherry-media.example.invalid';
const movie = `${cherryVideoOrigin}/sample.mp4`;
const cover = `${cherryVideoOrigin}/sample.svg`;
export const cherryVideoFixture = { origin: cherryVideoOrigin, movie, cover, source: `!video[合成影片](${movie}){poster=${cover}}` };

export function makeInlineMediaFiles(out) {
  const pcm = Buffer.alloc(8000 * 2 * 5 + 44);
  pcm.write('RIFF', 0); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write('WAVEfmt ', 8);
  pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(8000, 24); pcm.writeUInt32LE(16000, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36); pcm.writeUInt32LE(pcm.length - 44, 40);
  for (let i = 44; i < pcm.length; i += 2) pcm.writeInt16LE(Math.sin((i - 44) / 16) * 100, i);
  const video = path.join(out, '合成视频.mp4');
  execFileSync(process.env.MOSAICMIND_FFMPEG ?? 'ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=12', '-t', '5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', video]);
  return [{ name: '合成音频.wav', mime: 'audio/wav', bytes: pcm }, { name: '合成视频.mp4', mime: 'video/mp4', bytes: fs.readFileSync(video) }];
}

export async function loadAndPlayInlineMedia(page, kind, { play = true } = {}) {
  const label = kind === 'video' ? '视频' : '音频';
  const player = page.locator(`.markdown-inline-media ${kind}`);
  await page.getByRole('button', { name: `加载${label}`, exact: true }).press('Enter');
  await page.waitForFunction(tag => {
    const el = document.querySelector(`.markdown-inline-media ${tag}`);
    return el?.readyState >= 1 && el.duration > 0 && (tag === 'audio' || el.videoWidth > 0);
  }, kind);
  assert.deepEqual(await player.evaluate(el => [el.paused, el.currentTime, el.autoplay, el.controls, el.src.startsWith('blob:')]), [true, 0, false, true, true]);
  if (play) {
    await player.evaluate(async el => { el.currentTime = 1.5; await el.play(); });
    await page.waitForFunction(tag => document.querySelector(`.markdown-inline-media ${tag}`)?.currentTime > 1.6, kind);
    await player.evaluate(el => el.pause());
    assert.equal(await player.evaluate(el => el.paused), true);
  }
  return player;
}

export function makeInlineVideoPoster(out, color = '0x234766') {
  const filename = path.join(out, `poster-${color}.png`);
  execFileSync(process.env.MOSAICMIND_FFMPEG ?? 'ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
    '-i', `color=c=${color}:s=320x180`, '-frames:v', '1', '-threads', '1', filename]);
  return { name: `合成封面-${color}.png`, mime: 'image/png', bytes: fs.readFileSync(filename) };
}
