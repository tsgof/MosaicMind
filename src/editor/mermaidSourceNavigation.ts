import { createContext } from 'react';
import type { MermaidLayout } from '../domain/mermaidLayout';

export type ApplyMermaidLayout = (from: number, layout: MermaidLayout, sessionId: string, version: number) => void;

/** Local UI only. The provider binds this AST position to the preview session and version. */
export type LocateMermaidSource = (position: { line: number; column: number }) => void;
export const MermaidSourceNavigation = createContext<{
  locate: LocateMermaidSource | null;
  canCopy(): boolean;
  layoutReady: boolean;
  editLayout?(from: number, layout: MermaidLayout): void;
  layoutTargets?: ReadonlySet<number>;
} | null>(null);
