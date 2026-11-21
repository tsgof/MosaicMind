import type { CodeBodyTarget } from '../application/markdownCodeBody';

export interface CodeBodyIntent {
  text: string;
  current(): boolean;
  input(text: string): void;
  history(redo: boolean): void;
}
export type ResolveCodeBody = (target: CodeBodyTarget, sessionId: string, version: number) => CodeBodyIntent;

export function findCodeBodyAnchor(pane: HTMLElement, blockFrom: number) {
  return pane.querySelector<HTMLElement>(`.preview-code[data-source-start="${blockFrom}"]`);
}
