import fs from 'node:fs';
import path from 'node:path';

// Canvas resolves modern CSS colors into the same sRGB space as screenshot decoding.
export function previewForeground(page) {
  return page.locator('.markdown-preview-body').evaluate(node => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = getComputedStyle(node).color;
    ctx.fillRect(0, 0, 1, 1);
    return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  });
}

export async function captureGlyphs(page, out, name) {
  const root = page.locator('.markdown-document');
  const measure = () => root.evaluate(async node => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const origin = node.getBoundingClientRect();
    const pane = node.querySelector('.markdown-preview-pane').getBoundingClientRect();
    const ctx = document.createElement('canvas').getContext('2d');
    return [...node.querySelectorAll('.markdown-preview-body > h1:first-child, .markdown-preview-body > h1:first-child + p')].map(text => {
      const range = document.createRange();
      range.selectNodeContents(text);
      const css = getComputedStyle(text).color;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return { css, rgb: [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)], text: text.textContent,
        boxes: [...range.getClientRects()].map(r => [Math.max(r.left, pane.left) - origin.left,
          Math.max(r.top, pane.top) - origin.top, Math.min(r.right, pane.right) - origin.left,
          Math.min(r.bottom, pane.bottom) - origin.top]) };
    });
  });
  const shot = suffix => root.screenshot({ scale: 'css', path: path.join(out, `${name}${suffix}.png`) });
  for (let attempt = 0; attempt < 5; attempt++) {
    const samples = await measure();
    const visible = await shot('');
    const hidden = await page.addStyleTag({ content: '.markdown-preview-body > h1:first-child,.markdown-preview-body > h1:first-child + p{visibility:hidden!important}' });
    let backing;
    try { backing = await shot('-glyph-backing'); }
    finally { await hidden.evaluate(node => node.remove()); }
    // Adaptive foreground may settle while the first screenshot is being taken.
    if (JSON.stringify(samples) === JSON.stringify(await measure())) return { samples, visible, backing };
  }
  throw Error('Glyph colors or geometry did not settle during capture');
}

export async function compareGlyphs(page, reference, candidate, out, name, { requireExactHeading = false } = {}) {
  const encode = shot => [shot.visible, shot.backing].map(bytes => bytes.toString('base64'));
  const metrics = await page.evaluate(async ({ images, samples, actual }) => {
    const decoded = await Promise.all(images.map(async bytes => {
      const image = new Image(); image.src = 'data:image/png;base64,' + bytes; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    }));
    const { width, height } = decoded[0];
    if (decoded.some(image => image.width !== width || image.height !== height)) throw Error('Glyph screenshot geometry changed');
    const [ref, refBg, next, nextBg] = decoded.map(image => image.data);
    const channels = [0, 1, 2];
    function coverage(paint, bg, rgb, k) {
      const delta = rgb.map((v, c) => v - bg[k + c]);
      const energy = delta.reduce((sum, v) => sum + v * v, 0);
      if (energy < 40 ** 2) return 0;
      return delta.reduce((sum, v, c) => sum + v * (paint[k + c] - bg[k + c]), 0) / energy;
    }
    return samples.map((sample, i) => {
      const candidate = actual[i];
      if (candidate?.text !== sample.text) throw Error('Glyph sample text changed');
      let cores = 0, changedCore = 0, solid = 0, changedSolid = 0;
      const matches = (frame, rgb, k) => channels.every(c => frame[k + c] === rgb[c]);
      for (const [left, top, right, bottom] of sample.boxes) {
        for (let y = Math.max(0, Math.ceil(top)); y < Math.min(height, Math.floor(bottom)); y++) {
          for (let x = Math.max(0, Math.ceil(left)); x < Math.min(width, Math.floor(right)); x++) {
            const k = (y * width + x) * 4;
            // Exclude flat backdrop matches. Test the interior of a solid stroke against each frame's own ink.
            if (x > 0 && x < width - 1 && y > 0 && y < height - 1 &&
                [0, -4, 4, -width * 4, width * 4].every(offset => matches(ref, sample.rgb, k + offset)) &&
                !matches(refBg, sample.rgb, k) && !matches(nextBg, candidate.rgb, k)) {
              solid++;
              if (!matches(next, candidate.rgb, k)) changedSolid++;
            }
            const base = coverage(ref, refBg, sample.rgb, k);
            if (base < .90 || channels.some(c => Math.abs(ref[k + c] - sample.rgb[c]) > 22)) continue;
            cores++;
            // Reading enhancement can resolve a different foreground on the new backing.
            const after = coverage(next, nextBg, candidate.rgb, k);
            if (after < base - .08 || channels.some(c => Math.abs(next[k + c] - candidate.rgb[c]) > 25)) changedCore++;
          }
        }
      }
      return { ...sample, candidateCss: candidate.css, candidateRgb: candidate.rgb, cores, changedCore, solid, changedSolid };
    });
  }, { images: [...encode(reference), ...encode(candidate)], samples: reference.samples, actual: candidate.samples });
  fs.writeFileSync(path.join(out, `${name}-glyphs.json`), JSON.stringify(metrics, null, 2));
  // A small fraction of antialiased boundary pixels may composite differently on
  // opposite sides of the high-contrast fixture; judge each real text run separately.
  return metrics.length === 2 && metrics.every(sample => sample.cores > 100 && sample.changedCore <= sample.cores * .05) &&
    (!requireExactHeading || (metrics[0].solid > 100 && metrics[0].changedSolid === 0));
}
