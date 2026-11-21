// Ignore only the transient scroll events caused by adding or removing the
// typewriter padding. Independent of the mode/preview restoration guard.
const relayouts = new WeakMap<HTMLElement, object>();

export function holdTypewriterRelayout(source: HTMLElement) {
  const token = {};
  relayouts.set(source, token);
  const win = source.ownerDocument.defaultView!;
  win.requestAnimationFrame(() => win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
    if (relayouts.get(source) === token) relayouts.delete(source);
  })));
}

export function typewriterRelayoutPending(source: HTMLElement | null) {
  return !!source && relayouts.has(source);
}
