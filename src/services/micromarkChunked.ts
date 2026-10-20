// Adapted from micromark-util-chunked 2.0.1 (MIT, Titus Wormer).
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
// Large insertions shift the untouched tail once, rather than once per 10k
// argument chunk. Small inserts retain upstream native splice behavior.
export function splice<T>(list: T[], start: number, remove: number, items: T[]): void {
  const end = list.length;
  start = start < 0 ? -start > end ? 0 : end + start : start > end ? end : start;
  remove = remove > 0 ? remove : 0;
  if (items.length < 10_000) { list.splice(start, remove, ...items); return; }
  // Preserve unusual upstream cases (NaN re-inserts each chunk at zero).
  // The parser itself supplies distinct arrays and finite integer indices.
  if (items === list || Number.isNaN(start)) {
    if (remove) list.splice(start, remove);
    for (let chunk = 0; chunk < items.length; chunk += 10_000, start += 10_000) list.splice(start, 0, ...items.slice(chunk, chunk + 10_000));
    return;
  }
  start = Number.isNaN(start) ? 0 : Math.trunc(start);
  remove = Math.min(Math.trunc(remove), end - start);
  const length = end - remove + items.length;
  if (length > end) list.length = length;
  list.copyWithin(start + items.length, start + remove, end);
  for (let i = 0; i < items.length; i++) list[start + i] = items[i]!;
  list.length = length;
}
export function push<T>(list: T[], items: T[]): T[] {
  if (!list.length) return items;
  splice(list, list.length, 0, items);
  return list;
}
