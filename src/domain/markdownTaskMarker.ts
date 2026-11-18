/** Caller must first verify that the span is a GFM task marker in its own coordinate system. */
export function taskMarkerPatch(from: number, marker: string, checked: boolean) {
  if (!/^\[[ xX]\]$/u.test(marker) || (marker[1] !== ' ') === checked) return null;
  return { from: from + 1, to: from + 2, expected: marker[1]!, insert: checked ? 'x' : ' ' };
}
