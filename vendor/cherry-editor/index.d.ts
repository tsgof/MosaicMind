import type { Extension } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

/** Private host-only seam. The upstream upload, setValue and secondary history APIs
 * are intentionally absent from the application-facing type surface. */
export default class CherryEditor {
  constructor(options: Record<string, never>);
  initHost(parent: HTMLElement, source: string, extensions: Extension): EditorView;
  destroy(): void;
}
