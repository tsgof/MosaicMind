import { createContext } from 'react';

export type TableCellIntent = { value: string; apply(value: string): void };
export type BeginPreviewTableCell = (cell: HTMLTableCellElement, load: () => TableCellIntent) => void;
export const PreviewTableCellEditing = createContext<BeginPreviewTableCell | null>(null);
