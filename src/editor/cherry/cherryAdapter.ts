import CherryEditor from '@mosaicmind/cherry-editor';
import { Compartment, EditorSelection, EditorState, Transaction, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, isolateHistory } from '@codemirror/commands';
import type { DocumentSession } from '../documentSession';
import { sourceHistory } from '../sourceHistory';
import { validateSourcePatches, type SourcePatch } from '../../application/markdownPatch';
import { resourceReference } from '../../domain/resourceReferences';
import type { ResourceReceipt } from '../../domain/documentResources';
import { planMarkdownImageReplacement, type MarkdownImageReplacement } from '../markdownImages';
import type { NoteDraft } from '../../domain/notes';

type HostPatchInput = 'typing-start' | 'typing';
type HostPatchEffect = HostPatchInput | { caretFromInsertion: number; selectionEndFromInsertion?: number };
export type HostMarkdownPatch = (patches: readonly SourcePatch[], effect?: HostPatchEffect) => boolean;

/** Private Cherry integration. Only the host sees EditorView; AI/MCP retain the
 * existing typed patch port. All writers share one source field and undo stack. */
export function createCherryAdapter(options: {
  parent: HTMLElement;
  session: DocumentSession;
  current(): DocumentSession | null;
  editable(): boolean;
  composing(): boolean;
  changed(draft: NoteDraft): void;
  holdPublication?(): boolean;
  failed(): void;
  extensions: Extension;
  resume?: { state: EditorState; fields: ReturnType<typeof sourceHistory>; config: Compartment } | undefined;
}) {
  const { session } = options;
  if (session.draft.content.format !== 'markdown') throw new Error('Cherry requires a Markdown session');
  const resume = options.resume?.state.field(options.resume.fields.source) === session.draft.content.source ? options.resume : undefined;
  const source = resume?.fields ?? sourceHistory(session.draft.content);
  const config = resume?.config ?? new Compartment();
  const cherry = new CherryEditor({});
  let disposed = false;
  const ownsSession = () => !disposed && options.current() === session;
  const publish = (state: EditorState) => {
    if (!ownsSession() || session.draft.content.format !== 'markdown') return;
    const raw = state.field(source.source);
    if (raw === session.draft.content.source) return;
    try { options.changed({ ...session.draft, content: { ...session.draft.content, source: raw } }); }
    catch { options.failed(); }
  };
  const extensions: Extension = [
    history(), source.extensions, EditorState.allowMultipleSelections.of(true),
    EditorState.changeFilter.of(transaction => !transaction.docChanged || ownsSession() &&
      (options.editable() || options.composing() && transaction.isUserEvent('input.type'))),
    options.extensions,
    EditorView.updateListener.of(update => {
      if (update.docChanged && !options.holdPublication?.()) publish(update.state);
    }),
  ];
  const instance = cherry.initHost(options.parent, session.draft.content.source, config.of(extensions));
  if (resume) instance.setState(resume.state.update({ effects: config.reconfigure(extensions) }).state);
  const writable = (resourceConfirmation = false) => ownsSession() && options.editable() && !instance.state.readOnly &&
    !options.composing() && !instance.compositionStarted && !session.composing &&
    [...document.querySelectorAll('dialog[open],[role="dialog"][aria-modal="true"]')].every(dialog =>
      resourceConfirmation && dialog.matches('dialog.resource-dialog[open]'));

  function patch(patches: readonly SourcePatch[], resourceConfirmation = false, paste?: { select: boolean }, effect?: HostPatchEffect) {
    if (!writable(resourceConfirmation) || session.draft.content.format !== 'markdown') return false;
    const original = instance.state.field(source.source);
    if (original !== session.draft.content.source) return false;
    validateSourcePatches(original, patches);
    const eol = session.draft.content.textFormat.eol;
    if (patches.some(p => eol === 'crlf' ? /(?<!\r)\n/u.test(p.insert) : p.insert.includes('\r'))) return false;
    const offset = (n: number) => n - (original.slice(0, n).match(/\r\n/g)?.length ?? 0);
    const changes = instance.state.changes(patches.map(p => ({ from: offset(p.from), to: offset(p.to), insert: p.insert.replace(/\r\n/g, '\n') })));
    let selection = instance.state.selection.map(changes);
    if (paste) changes.iterChanges((_from, _to, from, to) => {
      selection = EditorSelection.single(paste.select ? from : to, to);
    });
    const caret = typeof effect === 'object' ? effect.caretFromInsertion : undefined;
    if (caret !== undefined) {
      const insertion = patches[0];
      const end = typeof effect === 'object' ? effect.selectionEndFromInsertion ?? caret : caret;
      if (patches.length !== 1 || !insertion || !Number.isSafeInteger(caret) || !Number.isSafeInteger(end) ||
          caret < 0 || end < caret || end > insertion.insert.replace(/\r\n/g, '\n').length) return false;
      selection = EditorSelection.single(offset(insertion.from) + caret, offset(insertion.from) + end);
    }
    const input = typeof effect === 'string' ? effect : undefined;
    instance.dispatch({ changes, selection, scrollIntoView: !!paste || caret !== undefined,
      annotations: input ? [Transaction.userEvent.of('input.type'), ...(input === 'typing-start' ? [isolateHistory.of('before')] : [])] :
        [isolateHistory.of('full'), Transaction.userEvent.of(paste ? 'input.paste' : 'input.external')] });
    return true;
  }
  return {
    view: instance,
    sourceFields: source,
    config,
    source: () => instance.state.field(source.source),
    publish: () => publish(instance.state),
    patch: (patches: readonly SourcePatch[], effect?: HostPatchEffect) => patch(patches, false, undefined, effect),
    paste: (change: SourcePatch, select: boolean) => patch([change], false, { select }),
    replaceImage(target: MarkdownImageReplacement, receipt: ResourceReceipt) {
      if (!writable(true) || target.noteId !== session.noteId || target.sessionId !== session.sessionId ||
        target.localVersion !== session.localVersion || session.draft.content.format !== 'markdown' ||
        target.source !== session.draft.content.source) return false;
      return patch(planMarkdownImageReplacement(target, receipt), true);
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
