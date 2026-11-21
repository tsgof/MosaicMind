// Screenshot pixels are decoded only by the acceptance harness, never by product paint.
export async function glassPixels(page, bytes, before = null, foreground = [29, 41, 39]) {
  const regions = await page.locator('.markdown-adaptive-glass').evaluate(layer => {
    const host = layer.parentElement, origin = host.getBoundingClientRect();
    return [...layer.children].filter(n => !n.hidden).map(n => { const r = n.getBoundingClientRect(); return { name: n.dataset.region,
      x: r.x - origin.x, y: r.y - origin.y, width: r.width, height: r.height,
      target: Number(n.dataset.target), alpha: Number(n.dataset.opacity), blur: Number(n.dataset.blur) }; });
  });
  return page.evaluate(async ({ bytes, before, regions, foreground }) => {
    const decode = async b64 => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      return { pixels: x.getImageData(0, 0, c.width, c.height).data, width: c.width, height: c.height }; };
    const image = await decode(bytes), original = before ? await decode(before) : null;
    const lum = rgb => rgb.reduce((s, v, i) => { const c = v / 255; return s + (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i]; }, 0);
    const contrast = c => { const a = lum(c), b = lum(foreground); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
    let cores = 0, changedCore = 0, outside = 0, outsideChanged = 0, outsideMax = 0;
    const results = regions.map(r => {
      let min = 30, failed = 0, count = 0, energy = 0, changed = 0; const sum = [0, 0, 0];
      for (let y = Math.ceil(r.y + 24); y < Math.min(image.height - 1, Math.floor(r.y + r.height - 24)); y++) {
        for (let x = Math.ceil(r.x + 24); x < Math.min(image.width - 1, Math.floor(r.x + r.width - 24)); x++) {
          const k = (y * image.width + x) * 4;
          const ratio = contrast([image.pixels[k], image.pixels[k + 1], image.pixels[k + 2]]);
          min = Math.min(min, ratio); if (ratio < 4.5) failed++; count++;
          for (let c = 0; c < 3; c++) sum[c] += image.pixels[k + c];
          energy += Math.abs(image.pixels[k] - image.pixels[k + 4]);
          if (original && [0, 1, 2].some(c => image.pixels[k + c] !== original.pixels[k + c])) changed++;
        }
      }
      return { ...r, min, failed, count, energy: energy / count, changed, mean: sum.map(v => v / count) };
    });
    if (original) {
      const opaque = k => foreground.every((v, c) => original.pixels[k + c] === v);
      for (let y = 1; y < image.height - 1; y++) for (let x = 1; x < image.width - 1; x++) {
        const k = (y * image.width + x) * 4;
        if ([0, -4, 4, -image.width * 4, image.width * 4].every(o => opaque(k + o))) {
          cores++; if (foreground.some((v, c) => image.pixels[k + c] !== v)) changedCore++;
        }
        // Exclude the independent 50px navigation rail (hover/focus/scroll state).
        if (x > 64 && (y < 24 || y > 180) && !regions.some(r => x >= r.x - 2 && x <= r.x + r.width + 2 && y >= r.y && y < r.y + r.height)) {
          outside++;
          const delta = Math.max(...[0, 1, 2].map(c => Math.abs(image.pixels[k + c] - original.pixels[k + c])));
          if (delta) outsideChanged++;
          outsideMax = Math.max(outsideMax, delta);
        }
      }
    }
    return { regions: results, cores, changedCore, outside, outsideChanged, outsideMax };
  }, { bytes: bytes.toString('base64'), before: before?.toString('base64'), regions, foreground });
}
export async function materialCapture(page, out, name) {
  const fs = await import('node:fs'), path = await import('node:path');
  const hidden = await page.addStyleTag({ content: '.markdown-document .title-input,.markdown-document .markdown-source,.markdown-document .markdown-preview-pane,.markdown-document .quick-navigation,.document-attachments,.markdown-mode-hint{visibility:hidden!important}' });
  try { const shot = await page.locator('.markdown-document').screenshot(); fs.writeFileSync(path.join(out, name + '.png'), shot); return shot; }
  finally { await hidden.evaluate(n => n.remove()); }
}
