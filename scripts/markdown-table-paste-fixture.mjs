export const pasteTable = '| 产品 | 数量 | 备注 |\n| :--- | ---: | :---: |\n| A | 4 | 甲 |\n| B | 9 | 乙 |';
export const pastedTable = '| 产品 | 数量 | 备注 |\n| :--- | ---: | :---: |\n| A | 12 | **井\\|然** |\n| B | 3 |  |';
export const pasteSource = `表格粘贴验收\n\n${pasteTable}\n\n不要动这段 🧩  \n`;
export const cellMatrix = [['12', '**井|然**'], ['3', '']];
export const tableClipboard = '12\t"**井|然**"\r\n3\t\r\n';

// Real renderer paste event with isolated synthetic data; no host clipboard access.
export const pasteSyntheticText = (cell, text = tableClipboard) => cell.evaluate((node, text) => {
  const data = new DataTransfer();
  data.setData('text/plain', text);
  data.setData('text/html', '<table><tr><td>不使用 HTML 数据</td></tr></table>');
  return !node.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, text);
