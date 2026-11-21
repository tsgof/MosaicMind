import { fixture as languageFixture } from './cherry-code-language-fixture.mjs';

export const fixture = languageFixture.replace('预览改语言', '预览编辑代码正文') +
  '\n```javascript\n' + Array.from({ length: 14 }, (_, i) => `// long line ${i + 1}`).join('\n') + '\n```\n';
