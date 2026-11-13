/** Normalize Word paragraph lists inside the inert clipboard template. */
export function normalizeWordPaste(root: DocumentFragment) {
  for (const paragraph of root.querySelectorAll('p')) {
    const heading = /(?:^|\s)MsoHeading([1-6])(?:\s|$)/i.exec(paragraph.className);
    if (heading) {
      const replacement = paragraph.ownerDocument.createElement('h' + heading[1]);
      replacement.append(...paragraph.childNodes); paragraph.replaceWith(replacement);
    }
  }
  for (const parent of [root, ...root.querySelectorAll('*')]) {
    let stack: { level: number; list: HTMLOListElement | HTMLUListElement; last: HTMLLIElement | null }[] = [];
    let group = '';
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === 3 && !child.textContent?.trim() || child.nodeType === 8) continue;
      if (!(child instanceof HTMLElement) || child.tagName !== 'P') { stack = []; group = ''; continue; }
      const match = /mso-list:\s*(l\d+)\s+level(\d+)\s+(lfo\d+)/i.exec(child.getAttribute('style') ?? '');
      if (!match) { stack = []; group = ''; continue; }
      const marker = [...child.querySelectorAll('span')].find(span => /mso-list:\s*ignore/i.test(span.getAttribute('style') ?? ''));
      const label = (marker?.textContent ?? child.textContent ?? '').trim();
      const ordered = /^(?:\d+|[a-z]+|[ivxlcdm]+)[.)、]/i.test(label);
      const tag = ordered ? 'ol' : 'ul', level = Math.min(9, Number(match[2]));
      const identity = match[1] + ':' + match[3];
      if (group !== identity) stack = [];
      group = identity;
      while (stack.length && (stack.at(-1)!.level > level || stack.at(-1)!.level === level && stack.at(-1)!.list.tagName.toLowerCase() !== tag)) stack.pop();
      if (!stack.length || stack.at(-1)!.level < level) {
        const list = child.ownerDocument.createElement(tag);
        const start = /^(\d+)[.)、]/.exec(label);
        if (list.tagName === 'OL' && start) list.setAttribute('start', start[1]!);
        const container = stack.at(-1)?.last;
        if (container) container.append(list); else parent.insertBefore(list, child);
        stack.push({ level, list, last: null });
      }
      if (marker) marker.remove();
      else {
        const first = child.firstChild;
        if (first?.nodeType === 3) first.textContent = (first.textContent ?? '').replace(/^\s*(?:(?:\d+|[a-z]+)[.)、]|[•·●○▪\uf0b7])\s*/i, '');
      }
      const item = child.ownerDocument.createElement('li');
      item.append(...child.childNodes); child.remove();
      const current = stack.at(-1)!; current.list.append(item); current.last = item;
    }
  }
}
