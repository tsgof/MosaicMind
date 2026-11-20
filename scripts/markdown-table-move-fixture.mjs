const header = '| T02项 | T02分数 | T02备注 |';
const align = '| :--- | ---: | :---: |';
const first = '| 甲 |  5 | `x\\|y` |';
const second = '| 乙 | 9 | **保留** |';
export const tableMoveBefore = [header, align, first, second].join('\n');
export const tableMoveRow = [header, align, second, first].join('\n');
export const tableMoveColumn = ['| T02备注 | T02项 | T02分数 |', '| :---: | :--- | ---: |', '| `x\\|y` | 甲 |  5 |', '| **保留** | 乙 | 9 |'].join('\n');
export const tableMoveAdjacent = ['| T02分数 | T02项 | T02备注 |', '| ---: | :--- | :---: |', '|  5 | 甲 | `x\\|y` |', '| 9 | 乙 | **保留** |'].join('\n');
