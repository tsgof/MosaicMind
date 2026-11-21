export const revealCodeEvent = 'mosaicmind-reveal-preview-code';

export function revealCodeMatch(range: Range): boolean {
  const pre = range.startContainer.parentElement?.closest('pre');
  if (!pre?.parentElement?.hasAttribute('data-code-folded')) return false;
  const viewport = pre.getBoundingClientRect(), match = range.getBoundingClientRect();
  if (match.bottom <= viewport.bottom && match.left >= viewport.left && match.right <= viewport.right) return false;
  pre.dispatchEvent(new Event(revealCodeEvent, { bubbles: true }));
  return true;
}

