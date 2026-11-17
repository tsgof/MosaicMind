import type { ForegroundRole } from './palette';

/** Specific roles precede general containers; no per-paragraph color identity. */
const roles: [string, ForegroundRole][] = [
  ['.markdown-alert-caution', 'danger'], ['.markdown-alert-warning', 'warning'], ['.markdown-alert-important', 'important'],
  ['.markdown-alert-tip', 'success'], ['.markdown-alert-note', 'info'],
  ['.hljs-keyword,.hljs-literal', 'keyword'], ['.hljs-string,.hljs-attr', 'string'], ['.hljs-number,.hljs-title', 'number'],
  ['.hljs-comment,.preview-line-numbers,.preview-language,.cm-gutterElement,.cm-live-marker,.theme-syntax-secondary', 'secondary'],
  ['h1,h2,h3,h4,h5,h6,.cm-live-h1,.cm-live-h2,.cm-live-h3,.cm-live-h4,.cm-live-h5,.cm-live-h6,.theme-syntax-heading', 'heading'],
  ['a,.preview-link,.cm-live-link,.theme-syntax-link', 'link'], ['.cm-live-list-marker,.cm-live-bullet,.cm-live-task', 'marker'],
  ['code,.cm-live-code,.theme-syntax-code', 'code'], ['strong,em,.cm-live-strong,.cm-live-em,.theme-syntax-emphasis', 'emphasis'],
  ['blockquote,.cm-live-quote', 'quote'],
];
export function foregroundRole(element: HTMLElement): ForegroundRole {
  return roles.find(([selector]) => element.closest(selector))?.[1] ?? 'body';
}
export function hasManualColor(element: HTMLElement, host: HTMLElement) {
  for (let node: HTMLElement | null = element; node && node !== host; node = node.parentElement) {
    if (node.style.color || node.hasAttribute('color')) return true;
  }
  return false;
}
export const foregroundBoundary = 'svg,.katex,.mermaid,.quick-navigation,.quick-navigation-card,.document-attachments,button,input,select,textarea';
export const coverageLimitations = [
  '系统窗口、旧富文本、独立导图/白板画布及导出保留各自配色；验收人：用户，后续按各渲染器独立接入',
  '数学、Mermaid及内联SVG保留原色；手动颜色优先；真人IME、物理DPI和读屏待人工验收',
  '缩略材质采样为显示近似，不保证所有纹理位置达标；诊断按角色和材质统一汇总',
];
