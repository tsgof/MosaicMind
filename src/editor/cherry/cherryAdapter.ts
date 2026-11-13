import CherryEditor from '@mosaicmind/cherry-editor';
import { EditorState, Transaction, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, isolateHistory } from '@codemirror/commands';
import type { DocumentSession } from '../documentSession';
import { sourceHistory } from '../sourceHistory';
import { validateSourcePatches, type SourcePatch } from '../../application/markdownPatch';
import { resourceReference } from '../../domain/resourceReferences';
import type { ResourceReceipt } from '../../domain/documentResources';
import type { NoteDraft } from '../../domain/notes';

/** Private Cherry integration. Only the host sees EditorView; AI/MCP retain the
 * existing typed patch port. All writers share one source field and undo stack. */
export function createCherryAdapter(options: {
  parent: HTMLElement;
  session: DocumentSession;
  current(): DocumentSession | null;
  editable(): boolean;
  composing(): boolean;
  changed(draft: NoteDraft): void;
  failed(): void;
  extensions: Extension;
}) {
  const { session } = options;
  if (session.draft.content.format !== 'markdown') throw new Error('Cherry requires a Markdown session');
  const source = sourceHistory(session.draft.content);
  const cherry = new CherryEditor({});
  let disposed = false;
  const ownsSession = () => !disposed && options.current() === session;
  const instance = cherry.initHost(options.parent, session.draft.content.source, [
    history(), source.extensions, EditorState.allowMultipleSelections.of(true),
    EditorState.changeFilter.of(transaction => !transaction.docChanged || ownsSession() &&
      (options.editable() || options.composing() && transaction.isUserEvent('input.type'))),
    options.extensions,
    EditorView.updateListener.of(update => {
      if (!update.docChanged || !ownsSession() || session.draft.content.format !== 'markdown') return;
      try {
        options.changed({ ...session.draft, content: { ...session.draft.content, source: update.state.field(source.source) } });
      } catch { options.failed(); }
    }),
  ]);
  const writable = (resourceConfirmation = false) => ownsSession() && options.editable() && !instance.state.readOnly &&
    !options.composing() && !instance.compositionStarted && !session.composing &&
    [...document.querySelectorAll('dialog[open],[role="dialog"][aria-modal="true"]')].every(dialog =>
      resourceConfirmation && dialog.matches('dialog.resource-dialog[open]'));

  return {
    view: instance,
    source: () => instance.state.field(source.source),
    patch(patches: readonly SourcePatch[]) {
      if (!writable() || session.draft.content.format !== 'markdown') return false;
      const original = instance.state.field(source.source);
      if (original !== session.draft.content.source) return false;
      validateSourcePatches(original, patches);
      const eol = session.draft.content.textFormat.eol;
      if (patches.some(p => eol === 'crlf' ? /(?<!\r)\n/u.test(p.insert) : p.insert.includes('\r'))) return false;
      const offset = (n: number) => n - (original.slice(0, n).match(/\r\n/g)?.length ?? 0);
      const changes = instance.state.changes(patches.map(p => ({ from: offset(p.from), to: offset(p.to), insert: p.insert.replace(/\r\n/g, '\n') })));
      instance.dispatch({ changes, selection: instance.state.selection.map(changes),
        annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.external')] });
      return true;
    },
    insertResources(resources: readonly ResourceReceipt[]) {
      // The resource task calls this port from its explicit confirmation dialog.
      // Other modals and all external patches still block document writes.
      if (!writable(true) || !resources.length || resources.some(resource => resource.noteId !== session.noteId)) return false;
      const changes = instance.state.changes({ from: instance.state.selection.main.head, insert: resources.map(resourceReference).join('\n') });
      instance.dispatch({ changes, selection: instance.state.selection.map(changes),
        annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.resource')] });
      return true;
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      cherry.destroy();
    },
  };
}
