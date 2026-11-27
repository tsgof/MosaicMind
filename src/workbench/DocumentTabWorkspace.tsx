import { useLayoutEffect } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { DocumentResourceControl } from '../DocumentResourceDialog';
import { EditorHost } from '../editor/EditorHost';
import { isTauri } from '@tauri-apps/api/core';
import { parkedMarkdownView } from '../editor/cherry/parkedMarkdownView';
import { markdownSettings } from '../editor/markdownSettings';
import { needsNativeMarkdownInput } from '../editor/nativeMarkdownInput';
import type { WorkspaceStore } from '../state/workspace';
import { VectorBox } from '../ui/VectorBox';
import { DocumentTabs } from './DocumentTabs';

export function DocumentTabWorkspace({ store, visible, busy }: { store: WorkspaceStore; visible: boolean; busy: boolean }) {
  const { active, session, tabs } = useStore(store, useShallow(s => ({ active: s.active, session: s.session, tabs: s.documentTabs })));
  useLayoutEffect(() => { store.getState().enableDocumentTabs(); }, [store]);
  useLayoutEffect(() => markdownSettings.getState().guardInputMode(next => {
    if (!needsNativeMarkdownInput(next, isTauri(), navigator.userAgent)) return null;
    const { session, documentTabs } = store.getState();
    return documentTabs.some(tab => tab.session !== session && (parkedMarkdownView(tab.session)?.state.selection.ranges.length ?? 0) > 1)
      ? '请在其他已打开的文档中收起多光标后再切换输入方式。' : null;
  }), [store]);
  const legacy = tabs.filter(tab => tab.session.draft.content.format === 'tiptap');
  const frame = (selected: boolean) => ({ hidden: !visible || !selected, id: selected ? 'active-document-panel' : undefined,
    role: selected ? 'tabpanel' : undefined, 'aria-labelledby': selected ? `document-tab-${active?.id}` : undefined });
  const attachments = <VectorBox className="document-attachments"><DocumentResourceControl store={store}/></VectorBox>;
  return <>
    <DocumentTabs store={store} visible={visible} />
    {active && session?.draft.content.format === 'markdown' && <div className="editor-host-frame" key={session.sessionId} {...frame(true)}>
      <EditorHost store={store} disabled={busy || !!active.deletedAt} />{attachments}
    </div>}
    {legacy.map(tab => {
      const selected = tab.session === session;
      return <div className="editor-host-frame" key={tab.session.sessionId} {...frame(selected)}>
        <EditorHost store={store} legacyTab={tab} disabled={!selected || busy || !!active?.deletedAt} />{selected && attachments}
      </div>;
    })}
  </>;
}
