/** Indexed event storage for the upstream inline resolvers. The gap follows
 * replacements, so adjacent emphasis edits do not move the entire suffix.
 * Tokens/events keep their identities; finish writes into the original array. */
export class MarkdownEventBuffer<T> {
  private before: T[] = [];
  private after: T[];
  constructor(private readonly events: T[]) { this.after = events.slice().reverse(); }
  get length(): number { return this.before.length + this.after.length; }
  get(index: number): T { return index < this.before.length ? this.before[index]! : this.after[this.length - index - 1]!; }
  slice(start: number, end: number): T[] {
    const result: T[] = [];
    for (let i = start; i < end; i++) result.push(this.get(i));
    return result;
  }
  splice(start: number, remove: number, items: T[]): void {
    while (this.before.length > start) this.after.push(this.before.pop()!);
    while (this.before.length < start) this.before.push(this.after.pop()!);
    this.after.length -= remove;
    for (const item of items) this.before.push(item);
  }
  finish(): T[] {
    this.events.length = 0;
    for (const event of this.before) this.events.push(event);
    for (let i = this.after.length - 1; i >= 0; i--) this.events.push(this.after[i]!);
    return this.events;
  }
}
