import assert from 'node:assert/strict';

export async function pointIn(locator) {
  const box = await locator.boundingBox();
  assert.ok(box, 'drag reference must be visible');
  return [box.x + box.width / 2, box.y + box.height / 2];
}

export async function startTableDrag(page, table, axis, from) {
  const grip = table.locator(`.preview-table-drag-handle[data-axis="${axis}"]`);
  await from.hover();
  await grip.waitFor({ timeout: 5000 });
  const point = await pointIn(grip);
  await page.mouse.move(...point, { steps: 5 });
  await page.mouse.down();
  return grip;
}
