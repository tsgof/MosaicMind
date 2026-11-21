/* Copyright (C) 2021 Tencent. Apache-2.0 (vendor/cherry-editor/LICENSE).
 * From toolbars/BubbleTable.js (Cherry 0.11.13, 3a5868d51ce28634cafbf4259e4ff6e3eb36fb57).
 * Typed table construction and original rectangle update; the host owns events/lifetime. */
export function createCherryTableSizeGrid(document: Document, rows: number, columns: number) {
  const dom = document.createElement('table');
  dom.className = 'cherry-insert-table-menu cherry-dropdown';
  const cells: HTMLTableCellElement[][] = [];
  for (let row = 1; row <= rows; row++) {
    const line = dom.insertRow();
    line.className = 'cherry-insert-table-menu-row';
    const items: HTMLTableCellElement[] = [];
    for (let column = 1; column <= columns; column++) {
      const cell = line.insertCell();
      cell.className = 'cherry-insert-table-menu-item';
      cell.dataset.row = String(row);
      cell.dataset.col = String(column);
      items.push(cell);
    }
    cells.push(items);
  }
  let activeRow = 0,
    activeCol = 0;
  function setActiveCell(row: number, col: number) {
    if (activeRow === row && activeCol === col) return;
    for (let r = Math.max(activeRow, row); r > Math.min(activeRow, row); r--)
      for (let c = 1; c <= activeCol; c++) cells[r - 1]![c - 1]!.classList.toggle('active');
    for (let c = Math.max(activeCol, col); c > Math.min(activeCol, col); c--)
      for (let r = 1; r <= row; r++) cells[r - 1]![c - 1]!.classList.toggle('active');
    activeRow = row;
    activeCol = col;
  }
  return { dom, cells, setActiveCell };
}
