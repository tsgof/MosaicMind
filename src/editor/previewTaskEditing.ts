import { createContext } from 'react';
import type { MarkdownTaskSelection } from '../application/markdownTasks';

export type SetPreviewTask = (task: MarkdownTaskSelection, version: number) => void;
export const PreviewTaskEditing = createContext<((task: MarkdownTaskSelection) => void) | null>(null);
