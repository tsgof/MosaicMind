import { VectorCopy } from '../ui/VectorCopy';
import { lazy, Suspense, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { WorkspaceStore } from '../state/workspace';
import { CherryMarkdownHost } from './cherry/CherryMarkdownHost';

const RichTextEditor = lazy(() => import('./RichTextEditor').then((module) => ({ default: module.RichTextEditor })));

export function EditorHost({
  store,
  disabled,
  context,
}: {
  store: WorkspaceStore;
  disabled: boolean;
  context?: ReactNode;
}) {
  const note = useStore(store, (state) => state.active);
  const format = useStore(store, (state) => state.draft?.content.format);
  const sessionId = useStore(store, (state) => state.session?.sessionId);
  if (!note) return null;
  return format === 'markdown' ? (
    <CherryMarkdownHost key={sessionId} store={store} disabled={disabled} context={context} />
  ) : (
    <Suspense
      fallback={
        <VectorCopy as="p" role="status">
          正在打开富文本编辑器…
        </VectorCopy>
      }
    >
      <LegacySession store={store} disabled={disabled} context={context} />
    </Suspense>
  );
}

function LegacySession({
  store,
  disabled,
  context,
}: {
  store: WorkspaceStore;
  disabled: boolean;
  context?: ReactNode;
}) {
  const note = useStore(store, (state) => state.active);
  const draft = useStore(store, (state) => state.draft);
  if (!note || !draft || draft.content.format !== 'tiptap') return null;
  return (
    <RichTextEditor
      store={store}
      note={note}
      draft={{ ...draft, content: draft.content }}
      disabled={disabled}
      context={context}
    />
  );
}
