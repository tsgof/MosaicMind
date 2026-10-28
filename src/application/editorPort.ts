import type { WorkspaceStore } from '../state/workspace';
import type { ExternalMarkdownEditor } from './markdownPatch';

const editors = new WeakMap<WorkspaceStore, ExternalMarkdownEditor>();
export function attachMarkdownEditor(store: WorkspaceStore, port: ExternalMarkdownEditor) {
  editors.set(store, port);
  return () => { if (editors.get(store) === port) editors.delete(store); };
}
export const markdownEditor = (store: WorkspaceStore) => editors.get(store);
