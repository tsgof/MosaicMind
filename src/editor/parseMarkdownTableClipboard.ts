import { TABLE_GRID_LIMITS } from './markdownTablePaste';

const separator = (char: string | undefined) => char === undefined || char === '\t' || char === '\r' || char === '\n';
const malformed = () => new Error('粘贴需使用每行列数相同的表格纯文本；单元格内不支持换行，双引号须成对。');
const tooLarge = () => new Error('复制区域超过可视表格的行、列、单格或总容量。');

/** Spreadsheet text only. Single-cell paste is left to the native input. */
export function parseMarkdownTableClipboard(text: string): string[][] | null {
  if (!/[\t\r\n]/u.test(text)) return null;
  if (text.length > TABLE_GRID_LIMITS.text) throw tooLarge();
  const rows: string[][] = [];
  let row: string[] = [], offset = 0;
  for (;;) {
    let value = '';
    if (text[offset] === '"') {
      offset++;
      let closed = false;
      while (offset < text.length) {
        const char = text[offset++]!;
        if (char === '\r' || char === '\n') throw malformed();
        if (char === '"' && text[offset] !== '"') { closed = true; break; }
        if (char === '"') offset++;
        value += char;
        if (value.length > TABLE_GRID_LIMITS.cell) throw tooLarge();
      }
      if (!closed || !separator(text[offset])) throw malformed();
    } else {
      const start = offset;
      while (!separator(text[offset])) offset++;
      value = text.slice(start, offset);
    }
    if (value.length > TABLE_GRID_LIMITS.cell) throw tooLarge();
    row.push(value);
    if (row.length > TABLE_GRID_LIMITS.columns) throw tooLarge();
    if (text[offset] === '\t') { offset++; continue; }
    if (text[offset] === '\r') {
      if (text[offset + 1] !== '\n') throw malformed();
      offset++;
    }
    if (text[offset] === '\n') offset++;
    if (rows[0] && rows[0].length !== row.length) throw malformed();
    rows.push(row);
    if (rows.length > TABLE_GRID_LIMITS.rows || rows.length * row.length > TABLE_GRID_LIMITS.area) throw tooLarge();
    if (offset >= text.length) break;
    row = [];
  }
  return rows.length === 1 && rows[0]!.length === 1 ? null : rows;
}
