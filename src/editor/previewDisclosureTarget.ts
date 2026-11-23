import type { MouseEvent } from 'react';

function disclosureAncestor(node: Element) {
  if (node.matches('.cherry-detail-body')) {
    const detail = node.parentElement;
    if (detail instanceof HTMLDetailsElement && !detail.open) return detail;
  }
  if (node.matches('.cherry-tabs--panel') && node.id) {
    const labels = node.parentElement?.previousElementSibling;
    const radio = labels?.querySelector<HTMLInputElement>(`input[aria-controls="${CSS.escape(node.id)}"]`);
    if (radio && !radio.checked) return radio;
  }
}

/** Explicit navigation opens all enclosing disclosure controls, without moving focus. */
export function revealPreviewTarget(target: Element | null | undefined) {
  for (let node = target; node; node = node.parentElement) {
    const disclosure = disclosureAncestor(node);
    if (disclosure instanceof HTMLDetailsElement) disclosure.open = true;
    else if (disclosure) disclosure.checked = true;
    if (node.matches('.markdown-preview-body')) break;
  }
}

/** Passive scroll mapping must not switch the visible tab or open a detail. */
export function visiblePreviewTarget(target: HTMLElement | undefined) {
  let result = target;
  for (let node: HTMLElement | null | undefined = target; node; node = node.parentElement) {
    const disclosure = disclosureAncestor(node);
    if (disclosure instanceof HTMLDetailsElement) result = disclosure.querySelector<HTMLElement>(':scope > summary') ?? result;
    else if (disclosure) result = disclosure.parentElement ?? result;
    if (node.matches('.markdown-preview-body')) break;
  }
  return result;
}

/** Let the browser follow the footnote backlink after making its target visible. */
export function revealFootnoteBacklink(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const link = event.currentTarget;
  const id = link.getAttribute('href')?.slice(1);
  if (!id?.startsWith('markdown-preview-fnref-')) return;
  const target = link.closest('.markdown-preview-body')?.querySelector(`#${CSS.escape(id)}`);
  revealPreviewTarget(target);
}
