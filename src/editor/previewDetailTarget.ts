/** Only generated Cherry detail bodies participate; the summary stays visible. */
function containingClosedDetail(target: Element | null | undefined) {
  const item = target?.closest('.cherry-detail-body')?.parentElement;
  return item instanceof HTMLDetailsElement && !item.open ? item : undefined;
}

export function revealPreviewDetail(target: Element | null | undefined) {
  const item = containingClosedDetail(target);
  if (item) item.open = true;
}

export function visiblePreviewDetailTarget(target: HTMLElement | undefined) {
  return containingClosedDetail(target)?.querySelector<HTMLElement>(':scope > summary') ?? target;
}
