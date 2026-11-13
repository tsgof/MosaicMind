export function dateSegment(value: string, caret: number) {
  const parts = value.split('-'); let start = 0;
  for (let index = 0; index < 3; index++) { const end = start + (parts[index]?.length ?? 0); if (caret <= end || index === 2) return { index, start, end }; start = end + 1; }
  return { index: 0, start: 0, end: 0 };
}
export function stepDateSegment(value: string, index: number, direction: number) {
  const parts = value.split('-').slice(0, 3); while (parts.length < 3) parts.push('');
  const year = Number(parts[0]) || new Date().getFullYear(), month = Number(parts[1]) || 1;
  const days = (y: number, m: number) => { const date = new Date(0); date.setUTCFullYear(y, m, 0); return date.getUTCDate(); };
  const maximum = index === 0 ? 9999 : index === 1 ? 12 : days(year, month), current = Number(parts[index]) || (index === 0 ? year : 1);
  const next = index === 0 ? Math.max(1, Math.min(maximum, current + direction)) : ((current - 1 + direction + maximum) % maximum) + 1;
  parts[index] = String(next).padStart(index === 0 ? 4 : 2, '0');
  if (index !== 2 && parts[2]) parts[2] = String(Math.min(Number(parts[2]), days(Number(parts[0]) || year, Number(parts[1]) || 1))).padStart(2, '0');
  return parts.join('-');
}
