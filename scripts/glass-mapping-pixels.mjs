// Independent native CSS screenshot vs product image-coordinate sampling.
// The sampling grid is fixed; the browser, not the mapping code, paints reference pixels.
export async function checkGlassMapping(page, screenshot) {
  return page.evaluate(async base64 => {
    const { acquireThumbnail, sampleRegion } = await import('/src/editor/glass/imageSamples.ts');
    const settings = window.editorAcceptance.settings.getState().value, backdrop = settings.backdrop;
    const lease = acquireThumbnail(backdrop.image);
    try {
      const thumbnail = await lease.promise;
      const image = new Image(); image.src = 'data:image/png;base64,' + base64; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext('2d'); context.drawImage(image, 0, 0); const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const host = document.querySelector('.markdown-document').getBoundingClientRect();
      const theme = getComputedStyle(document.querySelector('.markdown-document')).getPropertyValue('--bg').trim().slice(1).match(/../g).map(c => parseInt(c, 16));
      return [...document.querySelector('.markdown-adaptive-glass').children].filter(n => !n.hidden).map(n => {
        const r = n.getBoundingClientRect(), box = { x: r.x - host.x, y: r.y - host.y, width: r.width, height: r.height };
        const samples = sampleRegion(thumbnail, { width: host.width, height: host.height }, box, backdrop, theme);
        const reference = [0, 0, 0], predicted = [0, 0, 0]; let count = 0;
        for (let row = 0; row < 28; row++) for (let col = 0; col < 36; col++) {
          const x = Math.max(0, Math.min(canvas.width - 1, Math.floor(box.x - 48 + (col + .5) / 36 * (box.width + 96))));
          const y = Math.max(0, Math.min(canvas.height - 1, Math.floor(box.y - 48 + (row + .5) / 28 * (box.height + 96))));
          const index = (y * canvas.width + x) * 4, sample = samples[row * 36 + col];
          for (let c = 0; c < 3; c++) { reference[c] += pixels[index + c]; predicted[c] += sample[c]; } count++;
        }
        const difference = reference.map((v, i) => Math.abs(v - predicted[i]) / count);
        return { region: n.dataset.region, reference: reference.map(v => v / count), predicted: predicted.map(v => v / count), maximumMeanChannelError: Math.max(...difference) };
      });
    } finally { lease.release(); }
  }, screenshot.toString('base64'));
}
