import { VectorButton } from '../ui/VectorButton';
import { useStore } from 'zustand';
import { MoreHorizontal } from 'lucide-react';
import type { WorkspaceStore } from '../state/workspace';
import { displayTitle } from '../domain/notes';

export function DocumentContext({ store, menu, rename }: { store: WorkspaceStore; menu(anchor: HTMLElement): void; rename(): void }) {
  const title = useStore(store, s => s.draft?.title ?? '');
  const deleted = useStore(store, s => !!s.active?.deletedAt);
  return <div className="document-context"><VectorButton type="button" data-document-title title={displayTitle(title)} aria-label={'重命名文档 ' + displayTitle(title)} disabled={deleted} onClick={rename}>{displayTitle(title)}</VectorButton><VectorButton type="button" className="icon-button" aria-label="文档操作菜单" aria-haspopup="menu" onClick={e => menu(e.currentTarget)}><MoreHorizontal size={17}/></VectorButton></div>;
}
