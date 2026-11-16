// Exercise the painted thumb with real pointer input, rather than setting values directly.
export async function checkAppearanceRangePointer(page, check, screenshot) {
  for (const name of ['模糊强度', '扩散范围']) {
    const input = page.getByRole('slider', { name, exact: true });
    await input.scrollIntoViewIfNeeded();
    const geometry = () => input.evaluate(n => {
      const native = n.getBoundingClientRect();
      const thumb = n.parentElement.querySelector('.vector-range-thumb').getBoundingClientRect();
      const track = n.parentElement.querySelector('.vector-range-track').getBoundingClientRect();
      return { x: thumb.x + thumb.width / 2, y: thumb.y + thumb.height / 2,
        left: track.left, width: track.width, native: { x: native.x, y: native.y, width: native.width, height: native.height },
        value: Number(n.value), min: Number(n.min), max: Number(n.max) };
    });
    for (const ratio of [0.2, 0.8, 0.5]) {
      const before = await geometry();
      const x = before.left + before.width * ratio;
      await page.mouse.click(x, before.y);
      const after = await geometry();
      check(`${name}: click ${ratio} follows painted track (${JSON.stringify(after)})`,
        Math.abs(after.x - x) <= before.width / (before.max - before.min) / 2 + 1);
    }
    const before = await geometry();
    await page.mouse.move(before.x, before.y);
    await page.mouse.down();
    check(`${name}: grabbing the painted thumb does not jump`, (await geometry()).value === before.value);
    const x = before.left + before.width * 0.9;
    await page.mouse.move(x, before.y, { steps: 12 });
    await page.mouse.up();
    const after = await geometry();
    check(`${name}: dragging the visible thumb follows the pointer`,
      Math.abs(after.x - x) <= before.width / (before.max - before.min) / 2 + 1);
    await input.focus();
    await page.keyboard.press('Home');
    check(`${name}: keyboard reaches minimum`, (await geometry()).value === before.min);
    await page.keyboard.press('End');
    check(`${name}: keyboard reaches maximum`, (await geometry()).value === before.max);
  }
  await screenshot('appearance-range-pointer');
}
