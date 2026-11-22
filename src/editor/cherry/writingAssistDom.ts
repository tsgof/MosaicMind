// Copyright (C) 2021 Tencent. Apache-2.0 (vendor/cherry-editor/LICENSE).
// Original FloatMenu button/option structure and order; semantic buttons and listbox are the host adaptation.
import type { MarkdownFormatAction } from '../markdownFormatting';
import h1 from './writingAssistIcons/uEA2F-h1.svg?raw';
import h2 from './writingAssistIcons/uEA30-h2.svg?raw';
import h3 from './writingAssistIcons/uEA31-h3.svg?raw';
import checklist from './writingAssistIcons/uEA39-checklist.svg?raw';
import quote from './writingAssistIcons/uEA18-blockquote.svg?raw';
import table from './writingAssistIcons/uEA14-table.svg?raw';
import code from './writingAssistIcons/uEA74-codeBlock.svg?raw';
import inlineCode from './writingAssistIcons/uEA0B-code.svg?raw';
import link from './writingAssistIcons/uEA10-link.svg?raw';
import tips from './writingAssistIcons/uEA64-tips.svg?raw';
import type { WritingOption } from './writingAssistCandidates';

const icons: Record<string, string> = { h1, h2, h3, checklist, quote, table, code, inlineCode, link, tips };
function graphic(doc: Document, asset: string) {
  const svg = new DOMParser().parseFromString(asset.slice(asset.indexOf('<svg')), 'image/svg+xml').documentElement;
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.querySelectorAll('[fill]').forEach(element => {
    if (element.getAttribute('fill') !== 'none') element.setAttribute('fill', 'currentColor');
  });
  svg.setAttribute('fill', 'currentColor');
  return doc.importNode(svg, true);
}

type Action = MarkdownFormatAction | { kind: 'table-size' };
const controls: readonly (readonly [string, string, string, Action] | null)[] = [
  ['h1', '一级标题', h1, { kind: 'heading', level: 1 }],
  ['h2', '二级标题', h2, { kind: 'heading', level: 2 }],
  ['h3', '三级标题', h3, { kind: 'heading', level: 3 }],
  null,
  ['checklist', '清单', checklist, { kind: 'basic', command: 'task' }],
  ['blockquote', '引用', quote, { kind: 'basic', command: 'quote' }],
  ['table', '表格', table, { kind: 'table-size' }],
  ['codeBlock', '代码块', code, { kind: 'basic', command: 'fence' }],
];

export function createWritingAssistDom(layer: HTMLElement, listId: string, apply: (action: Action, button: HTMLButtonElement) => void, signal: AbortSignal) {
  const doc = layer.ownerDocument;
  const bar = doc.createElement('div');
  bar.className = 'cherry-floatmenu';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', '空行插入');
  bar.setAttribute('aria-keyshortcuts', 'Alt+F10');
  bar.hidden = true;
  const buttons: HTMLButtonElement[] = [];
  for (const control of controls) {
    if (!control) {
      const separator = doc.createElement('span');
      separator.className = 'cherry-toolbar-split';
      separator.setAttribute('aria-hidden', 'true');
      bar.append(separator);
      continue;
    }
    const [name, label, asset, action] = control;
    const button = doc.createElement('button');
    button.type = 'button';
    button.tabIndex = -1;
    button.className = `cherry-toolbar-button cherry-toolbar-${name}`;
    button.setAttribute('aria-label', label);
    button.title = label;
    if (action.kind === 'table-size') button.setAttribute('aria-haspopup', 'grid');
    // These are the seven checked-in SVGs above, not source/HTML candidate text.
    button.append(graphic(doc, asset));
    button.addEventListener('click', () => apply(action, button), { signal });
    buttons.push(button);
    bar.append(button);
  }
  const list = doc.createElement('div');
  list.id = listId;
  list.className = 'cherry-suggester-panel';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', '代码围栏语言候选');
  list.hidden = true;
  layer.append(bar, list);
  return { bar, buttons, list };
}

export function renderWritingOptions(list: HTMLElement, options: readonly WritingOption[]) {
  const doc = list.ownerDocument, fragment = doc.createDocumentFragment();
  for (const [i, item] of options.entries()) {
    const option = doc.createElement('div');
    option.id = `${list.id}-${i}`;
    option.className = 'cherry-suggester-panel__item';
    option.dataset.optionIndex = String(i);
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    // This is an empty icon slot in the original language entries (FullWidth).
    const icon = doc.createElement('i');
    icon.setAttribute('aria-hidden', 'true');
    const asset = item.icon && icons[item.icon];
    if (asset) icon.append(graphic(doc, asset));
    option.append(icon, doc.createTextNode(item.label));
    fragment.append(option);
  }
  list.replaceChildren(fragment);
  list.scrollTop = 0;
}
