import { createContext } from 'react';

export type TableCellIntent = { value: string; apply(value: string, captureResult?: boolean): string | undefined };
export type CellSelection = 'all' | { node: Node; offset: number };
export type LoadTableCell = (cell: HTMLTableCellElement) => TableCellIntent;
export type BeginPreviewTableCell = (cell: HTMLTableCellElement, load: LoadTableCell, selection?: CellSelection) => boolean;
export const PreviewTableCellEditing = createContext<BeginPreviewTableCell | null>(null);
