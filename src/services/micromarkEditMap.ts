// Adapted from micromark-util-edit-map 1.0.0 (MIT, Titus Wormer).
/*
Copyright (c) Titus Wormer <tituswormer@gmail.com>
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:
The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
// Keep the parser's event edits/order/identities; retain the untouched prefix
// instead of copying it on every list-container close. This is NOT block parsing.
type Change<T> = [number, number, T[]];
export class EditMap<T = unknown> {
  index = new Map<number, Change<T>>();
  map: Change<T>[] = [];

  add(at: number, remove: number, add: T[]) { this.record(at, remove, add, false); }
  addBefore(at: number, remove: number, add: T[]) { this.record(at, remove, add, true); }

  private record(at: number, remove: number, add: T[], before: boolean) {
    if (!remove && !add.length) return;
    const existing = this.index.get(at);
    if (existing) {
      existing[1] += remove;
      // Avoid an argument-stack limit for large event insertions.
      if (before) { for (const value of existing[2]) add.push(value); existing[2] = add; }
      else for (const value of add) existing[2].push(value);
    } else {
      const change: Change<T> = [at, remove, add];
      this.map.push(change); this.index.set(at, change);
    }
  }

  consume(events: T[]) {
    this.map.sort((a, b) => a[0] - b[0]);
    if (!this.map.length) return;
    const tails: T[][] = [];
    for (let i = this.map.length - 1; i >= 0; i--) {
      const [at, remove, add] = this.map[i]!;
      tails.push(events.slice(at + remove), add);
      events.length = at;
    }
    // events already contains exactly the unedited prefix. Upstream copied
    // that entire prefix out and back, once per closed list item: quadratic.
    for (let i = tails.length - 1; i >= 0; i--) for (const event of tails[i]!) events.push(event);
    this.map.length = 0; this.index.clear();
  }
}
