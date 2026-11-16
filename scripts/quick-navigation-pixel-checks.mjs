// Compare actual screenshot pixels in a blank margin on/below the target line.
export async function nativeTargetPixels(page) {
  const input = page.locator('.markdown-native-input');
  const clip = await input.evaluate(e => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e), height = parseFloat(s.getPropertyValue('--quick-target-height'));
    return { x: r.left + 3, y: r.top + parseFloat(s.getPropertyValue('--quick-target-top')) - e.scrollTop + 2, width: 3, height: Math.ceil(height * 2), lineHeight: height, debug: { top: r.top, bottom: r.bottom, targetTop: s.getPropertyValue('--quick-target-top'), image: s.backgroundImage, position: s.backgroundPosition, size: s.backgroundSize, scrollTop: e.scrollTop, value: e.value.slice(0,100), selection: e.selectionStart, className:e.className } };
  });
  const region = { x: clip.x, y: clip.y, width: clip.width, height: clip.height };
  const lit = await page.screenshot({ clip: region });
  await input.evaluate(e => e.classList.remove('quick-target-flash'));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const clear = await page.screenshot({ clip: region });
  await input.evaluate(e => e.classList.add('quick-target-flash'));
  const result = await page.evaluate(async ({ a, b, lineHeight }) => {
    const read = async value => { const image = new Image(); image.src = 'data:image/png;base64,' + value; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext('2d'); context.drawImage(image, 0, 0); return context.getImageData(0, 0, image.width, image.height); };
    const x = await read(a), y = await read(b);
    let target = 0, adjacent = 0;
    for (let row = 0; row < x.height; row++) for (let col = 0; col < x.width; col++) for (let c = 0; c < 3; c++) {
      const k = (row * x.width + col) * 4 + c, d = Math.abs(x.data[k] - y.data[k]);
      if (row < lineHeight - 5) target = Math.max(target, d);
      if (row > lineHeight + 4) adjacent = Math.max(adjacent, d);
    }
    return { target, adjacent };
  }, { a: lit.toString('base64'), b: clear.toString('base64'), lineHeight: clip.lineHeight });
  if (result.target <= 5 || result.adjacent) console.log('Native pixels', { result, clip });
  return result;
}
