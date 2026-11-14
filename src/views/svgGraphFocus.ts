export type GraphFocus = { node: string | null; edge: string | null } | null;

export function rememberGraphFocus(root: HTMLElement, previous: GraphFocus): GraphFocus {
  const active = document.activeElement;
  if (active instanceof Element && root.contains(active)) return {
    node: active.closest('[data-node-id]')?.getAttribute('data-node-id') ?? null,
    edge: active.closest('[data-edge-id]')?.getAttribute('data-edge-id') ?? null,
  };
  return active === document.body ? previous : null;
}
