export const numberedHeadingsSource = '[toc]\n\n## 重复标题\n\n#### **跳级子节**\n\n### 内层\n\n#### 内层子节\n\n## 重复标题\n\n```md\n# 围栏不编号\n```\n\n末尾原文  \n';
export const expectedHeadingNumbers = ['1', '1.1', '1.2', '1.2.1', '2'];

export const readHeadingNumbers = page => page.locator('.markdown-preview-body .preview-heading-number').evaluateAll(nodes =>
  nodes.map(node => ({ number: node.dataset.headingNumber, paint: getComputedStyle(node, '::before').content, hidden: node.getAttribute('aria-hidden') })));
export const correctHeadingNumbers = values => values.length === expectedHeadingNumbers.length &&
  values.every(({ number, paint, hidden }, index) => number === expectedHeadingNumbers[index] && paint === `"${number}"` && hidden === 'true');
