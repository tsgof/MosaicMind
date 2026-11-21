import type { OpenDocumentTab } from '../state/workspaceDocumentTabs';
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
  legacyTab,
}: {
  store: WorkspaceStore;
  disabled: boolean;
  context?: ReactNode;
  legacyTab?: OpenDocumentTab;
}) {
  const note = useStore(store, (state) => state.active);
  const format = useStore(store, (state) => state.draft?.content.format);
  const sessionId = useStore(store, (state) => state.session?.sessionId);
  if (!note && !legacyTab) return null;
  return !legacyTab && format === 'markdown' ? (
    <CherryMarkdownHost key={sessionId} store={store} disabled={disabled} context={context} writingPrototype />
  ) : (
    <Suspense
      fallback={
        <VectorCopy as="p" role="status">
          正在打开富文本编辑器…
        </VectorCopy>
      }
    >
      <LegacySession store={store} disabled={disabled} context={context} tab={legacyTab} />
    </Suspense>
  );
}

function LegacySession({
  store,
  disabled,
  context,
  tab,
}: {
  store: WorkspaceStore;
  disabled: boolean;
  context?: ReactNode;
  tab: OpenDocumentTab | undefined;
}) {
  const activeSession = useStore(store, state => state.session);
  const session = tab?.session ?? activeSession;
  const note = useStore(store, state => session === state.session ? state.active : tab?.note);
  const draft = useStore(store, state => session === state.session ? state.draft : tab?.session.draft);
  if (!session || !note || !draft || draft.content.format !== 'tiptap') return null;
  return (
    <RichTextEditor
      session={session}
      store={store}
      note={note}
      draft={{ ...draft, content: draft.content }}
      disabled={disabled}
      context={context}
    />
  );
}
