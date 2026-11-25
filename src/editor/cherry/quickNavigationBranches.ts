import type { NavigationEntry } from '../quickNavigation';

export interface Branch {
  entry: NavigationEntry;
  parent: Branch | undefined;
  children: Branch[];
  level: number;
  chapter: boolean;
}

export function quickNavigationBranches<Entry extends NavigationEntry & { depth: number }>(entries: readonly Entry[]) {
  const byId = new Map<string, Branch>();
  const stack: { depth: number; branch: Branch }[] = [];
  const items = entries.filter(entry => {
    const { depth } = entry;
    if (entry.type !== 'heading' || !depth) return false;
    while (stack.length && stack.at(-1)!.depth >= depth) stack.pop();
    const parent = stack.at(-1)?.branch;
    const branch: Branch = { entry, parent, children: [], level: stack.length, chapter: !parent };
    parent?.children.push(branch);
    stack.push({ depth, branch });
    byId.set(entry.id, branch);
    return true;
  });
  const root = items[0] && byId.get(items[0].id);
  // With one document title, its direct sections are the chapter groups.
  if (root && items[0]?.depth === 1 && !items.slice(1).some(entry => !byId.get(entry.id)?.parent)) {
    for (const section of root.children) section.chapter = true;
  }
  return { byId, items };
}

export function ancestorTitles(branch: Branch) {
  const titles: string[] = [];
  for (let parent = branch.parent; parent; parent = parent.parent) titles.unshift(parent.entry.text);
  return titles.join(' › ');
}
