import { createContext } from 'react';

/** Local UI only. The provider binds this AST position to the preview session and version. */
export type LocateMermaidSource = (position: { line: number; column: number }) => void;
export const MermaidSourceNavigation = createContext<LocateMermaidSource | null>(null);
