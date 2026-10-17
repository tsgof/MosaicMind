import { richTextContent } from '../../domain/noteContent';
import type { NoteDocument } from '../../domain/notes';

export const markdownSources = [
  '# 中文 🧩 👨‍👩‍👧‍👦 e\u0301\n\n尾随空格  \n下一行\\\n末尾换行\n',
  '```unknown-lang\n# literal\n- 不是列表  \n```\n\n1. 第一项\n   - 嵌套\n     - 深层\n2. 第二项\n',
  '| 名称 | 值 |\n| --- | --- |\n| 管道 \\| | ~~删除~~ |\n\n- [x] 完成\n- [ ] 待办\n\nhttps://example.com/a_(b)\n',
  '---\ntitle: 原样保留\n---\n\n:::unknown{attr="值"}\n[[自定义|别名]] $x^2$ [^脚注]\n<script>原文</script>\n:::\n',
  '\r\n# CRLF 中文 🧩\r\n\r\n空白  \r\n\r\n',
  '# 混合换行\r\n保留这一行\n最后\r\n',
  '  \n\t\n', '', '没有末尾换行 🧩',
] as const;

export function richTextFixture(text = '') {
  return richTextContent({ type: 'doc', content: [{ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) }] });
}
export const legacyRichDocument: NoteDocument = { type: 'doc', content: [
  { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '旧富文本中文 🧩', marks: [{ type: 'bold' }, { type: 'italic' }] }] },
  { type: 'paragraph', content: [{ type: 'text', text: '正文  ', marks: [{ type: 'strike' }, { type: 'underline' }, { type: 'code' }] }, { type: 'hardBreak' }, { type: 'text', text: '下一行' }] },
  { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: '引用' }] }] },
  { type: 'orderedList', attrs: { start: 3 }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: '条目' }] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: '嵌套' }] }] }] }] }] },
  { type: 'codeBlock', attrs: { language: 'js' }, content: [{ type: 'text', text: '# literal\nconst a = 1;\n' }] },
  { type: 'horizontalRule' },
] };
export const damagedContents = ['{', '{"type":"unknown"}', '{"format":"markdown","schemaVersion":2,"source":"保留"}', '{"format":"unknown","schemaVersion":1}', '{"type":"doc","content":[{"type":"unsupported"}]}'];
