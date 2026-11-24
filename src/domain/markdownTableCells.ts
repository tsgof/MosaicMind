import type { Table } from 'mdast';

export function readCellSource(source: string, start: number, end: number) {
  // mdast ranges include a leading delimiter and possibly a trailing delimiter.
  if (source[start] === '|') start++;
  while (end > start && (source[end - 1] === ' ' || source[end - 1] === '\t')) end--;
  let slash = end - 2;
  while (slash >= start && source[slash] === '\\') slash--;
  if (source[end - 1] === '|' && (end - 2 - slash) % 2 === 0) end--;
  const content = source.slice(start, end), trimmed = content.trimStart();
  return { start: start + content.length - trimmed.length, value: trimmed.trimEnd() };
}

export function tableSourceRows(source: string, node: Table) {
  return node.children.map(row => row.children.map(cell =>
    readCellSource(source, cell.position!.start.offset!, cell.position!.end.offset!).value));
}
