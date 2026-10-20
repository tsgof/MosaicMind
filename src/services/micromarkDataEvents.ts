/** Compact the upstream resolveAllText event edits in one forward pass.
 * Token/context/event identities and the input array survive. Only adjacent
 * data tokens merge; this does not parse blocks or change Markdown rules. */
export function compactDataEvents<T extends { type: string; end: unknown }, C>(events: [string, T, C][]): void {
  const length = events.length;
  let read = 0, write = 0;
  while (read < length) {
    const first = events[read]!;
    if (first[1].type !== 'data' || read + 1 === length) {
      events[write++] = first; read++; continue;
    }
    const start = read, second = events[read + 1]!;
    read += 2;
    while (read < length && events[read]![1].type === 'data') read++;
    if (read !== start + 2) first[1].end = events[read - 1]![1].end;
    events[write++] = first; events[write++] = second;
  }
  events.length = write;
}
