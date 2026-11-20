// Move the real pointer near a rendered boundary; do not invoke the action programmatically.
export async function hoverPreviewTableBoundary(page, cell, direction) {
  await cell.scrollIntoViewIfNeeded();
  const bounds = await cell.boundingBox();
  if (!bounds) throw new Error('Missing rendered table cell');
  await page.mouse.move(direction === 'row' ? bounds.x + bounds.width / 2 : bounds.x + bounds.width - 2,
    direction === 'row' ? bounds.y + bounds.height - 2 : bounds.y + bounds.height / 2);
  return page.getByRole('button', { name: direction === 'row' ? '在此交界线插入行' : '在此交界线插入列', exact: true });
}
