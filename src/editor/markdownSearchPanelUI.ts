import { buildSearcherPanelHtml } from './cherry/cherrySearchPanelDom';
import './cherry/cherrySearchPanel.css';

export function createSearchPanelUI(document: Document) {
  const dom = document.createElement('div');
  dom.className = 'cherry-searcher markdown-find';
  dom.setAttribute('role', 'search');
  dom.setAttribute('aria-label', '当前文档查找替换');
  // Static upstream template only: query and replacement are assigned as values, never markup.
  dom.innerHTML = buildSearcherPanelHtml(true);
  const pick = <T extends HTMLElement>(selector: string) => {
    const node = dom.querySelector<T>(selector);
    if (!node) throw new Error(`Missing Cherry search control: ${selector}`);
    return node;
  };
  const identify = <T extends HTMLElement>(node: T, label: string, text?: string) => {
    node.title = label;
    node.setAttribute('aria-label', label);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const query = identify(pick<HTMLTextAreaElement>('.cherry-searcher__input'), '查找文本');
  query.placeholder = '查找';
  query.wrap = 'off';
  const replacement = identify(pick<HTMLTextAreaElement>('.cherry-searcher__replace-input'), '替换为');
  replacement.placeholder = '替换为';
  replacement.wrap = 'off';
  const button = (selector: string, label: string, text?: string) =>
    identify(pick<HTMLButtonElement>(selector), label, text);
  const expand = button('.cherry-searcher__expand-btn', '展开替换');
  const clear = button('.cherry-searcher__clear:not(.cherry-searcher__replace-clear)', '清空查找');
  const clearReplacement = button('.cherry-searcher__replace-clear', '清空替换');
  const sensitive = button('[data-type="caseSensitive"]', '区分大小写');
  const whole = button('[data-type="wholeWord"]', '全字匹配');
  const regex = button('[data-type="useRegex"]', '正则表达式');
  const previous = button('[data-direction="prev"]', '上一个');
  const next = button('[data-direction="next"]', '下一个');
  const replace = button('[data-action="replace"]', '替换当前', '替换');
  const replaceAll = button('[data-action="replaceAll"]', '全部替换（0 项）', '全部替换');
  const selectAll = button('[data-action="selectAllMatches"]', '选中全部匹配', '选中全部匹配');
  const counter = pick('.cherry-searcher__counter');
  counter.setAttribute('aria-hidden', 'true');
  const status = document.createElement('span');
  status.className = 'source-search-status';
  status.setAttribute('role', 'status');
  dom.append(status);
  const feedback = document.createElement('div');
  feedback.className = 'source-search-feedback';
  feedback.hidden = true;
  dom.append(feedback);
  const replaceRow = pick('.cherry-searcher__replace-row');
  function setExpanded(value: boolean) {
    dom.classList.toggle('is-replace-expanded', value);
    replaceRow.classList.toggle('is-hidden', !value);
    expand.setAttribute('aria-expanded', String(value));
    identify(expand, value ? '折叠替换' : '展开替换');
  }
  function setPressed(button: HTMLButtonElement, value: boolean) {
    button.classList.toggle('is-active', value);
    button.setAttribute('aria-pressed', String(value));
  }
  function refreshFields() {
    clear.classList.toggle('is-visible', !!query.value);
    clear.disabled = !query.value;
    clearReplacement.classList.toggle('is-visible', !!replacement.value);
    clearReplacement.disabled = replacement.disabled || !replacement.value;
    for (const field of [query, replacement]) field.toggleAttribute('data-multiline', field.value.includes('\n'));
  }
  return {
    dom,
    query,
    replacement,
    expand,
    clear,
    clearReplacement,
    sensitive,
    whole,
    regex,
    previous,
    next,
    replace,
    replaceAll,
    selectAll,
    counter,
    status,
    feedback,
    setExpanded,
    setPressed,
    refreshFields,
    identify,
  };
}
