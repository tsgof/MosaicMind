import { createContext } from 'react';
import type { OutlineEntry } from './markdownDerived';

export const PreviewHeadingNumbers = createContext<ReadonlyMap<number, string> | null>(null);

/** Use the same nearest shallower ancestor rule as the automatic TOC. */
export function headingNumbers(outline: readonly Pick<OutlineEntry, 'start' | 'depth'>[]) {
  const numbers = new Map<number, string>();
  const stack: { depth: number; number: string; children: number }[] = [];
  let roots = 0;
  for (const { start, depth } of outline) {
    while (stack.length && stack.at(-1)!.depth >= depth) stack.pop();
    const parent = stack.at(-1);
    const number = parent ? `${parent.number}.${++parent.children}` : String(++roots);
    numbers.set(start, number);
    stack.push({ depth, number, children: 0 });
  }
  return numbers;
}
