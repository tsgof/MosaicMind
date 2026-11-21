import { createContext } from 'react';
import type { MarkdownFormulaSource } from '../services/markdownFormulaSource';

export const PreviewFormulaScope = createContext<{
  targets: ReadonlyMap<number, MarkdownFormulaSource>;
  canCopy(): boolean;
} | null>(null);
