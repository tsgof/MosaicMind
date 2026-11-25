import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { ChevronRight, FileText } from 'lucide-react';
import { displayTitle, type NoteSummary } from '../domain/notes';
import type { NoteFolder } from '../domain/organization';
import type { WorkspaceStore } from '../state/workspace';
import { VectorButton } from '../ui/VectorButton';
import type { LibraryLocation } from './libraryLocation';
import { useLibraryBranch } from './useLibraryBranch';

interface TreeProps {
  store: WorkspaceStore;
  projectId: string | null;
  folders: readonly NoteFolder[];
  location: LibraryLocation | null;
  activeId: string | undefined;
  openNote(id: string): void;
}

function TreeNote({
  note,
  active,
  location,
  lastFocused,
  openNote,
}: {
  note: NoteSummary;
  active: boolean;
  location: LibraryLocation | undefined;
  lastFocused: RefObject<LibraryLocation | null>;
  openNote(id: string): void;
}) {
  const row = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (location && lastFocused.current !== location && row.current) {
      row.current.focus();
      lastFocused.current = location;
    }
  }, [location, lastFocused]);
  const title = displayTitle(note.title);
  return (
    <VectorButton
      ref={row}
      className="library-tree-row"
      type="button"
      data-library-row="note"
      aria-current={active ? 'page' : undefined}
      title={title}
      onClick={() => openNote(note.id)}
    >
      <FileText size={15} aria-hidden="true" /> <span>{title}</span>
      {location && <small>已定位</small>}
    </VectorButton>
  );
}

function BranchNotes({
  store,
  projectId,
  folderId,
  location,
  activeId,
  openNote,
  lastFocused,
  revision,
}: TreeProps & { folderId: string | null; revision: number; lastFocused: RefObject<LibraryLocation | null> }) {
  const { page, failure, loading, more } = useLibraryBranch(store, projectId, folderId, revision);
  const pinned = location?.folderId === folderId ? location.note : undefined;
  const items = page?.items ?? [];
  const rows = pinned && !items.some((note) => note.id === pinned.id) ? [pinned, ...items] : items;
  return (
    <>
      {rows.map((note) => (
        <TreeNote
          key={note.id}
          note={note}
          active={activeId === note.id}
          location={pinned?.id === note.id ? (location ?? undefined) : undefined}
          lastFocused={lastFocused}
          openNote={openNote}
        />
      ))}
      {loading && <p role="status">正在读取目录…</p>}
      {failure && (
        <p role="alert">
          读取目录失败。{' '}
          <VectorButton type="button" onClick={more}>
            重试目录
          </VectorButton>
        </p>
      )}
      {!failure && !loading && page && rows.length === 0 && <p>暂无文档</p>}
      {!failure && page?.nextCursor && (
        <VectorButton className="load-more" type="button" disabled={loading} onClick={more}>
          加载更多目录文档
        </VectorButton>
      )}
    </>
  );
}

export function LibraryProjectTree(props: TreeProps & { hidden: boolean; foldersLoading: boolean }) {
  const { folders, location, hidden, foldersLoading, store } = props;
  const [expanded, setExpanded] = useState<Set<string | null>>(() => new Set());
  const [collapsedLocation, setCollapsedLocation] = useState<{ location: LibraryLocation; ids: Set<string | null> }>();
  const [revision, setRevision] = useState(0);
  const lastFocused = useRef<LibraryLocation | null>(null);
  useEffect(
    () =>
      store.subscribe((state, previous) => {
        if (
          state.organizations !== previous.organizations ||
          (state.active?.id === previous.active?.id && state.active?.revision !== previous.active?.revision) ||
          (previous.loading && !state.loading && !state.query.trim() && !state.listError && state.view === 'notes')
        ) {
          setRevision((value) => value + 1);
        }
      }),
    [store],
  );
  const forced = new Set<string | null>(
    location ? [location.folderId, ...location.ancestors.map((folder) => folder.id)] : [],
  );
  const known = new Map(folders.map((folder) => [folder.id, folder]));
  for (const folder of location?.ancestors ?? []) if (!known.has(folder.id)) known.set(folder.id, folder);
  const children = new Map<string | null, NoteFolder[]>();
  for (const folder of known.values()) {
    const siblings = children.get(folder.parentId) ?? [];
    children.set(folder.parentId, [...siblings, folder]);
  }

  const keyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229 || store.getState().session?.composing) return;
    const row = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-library-row]');
    if (!row || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-library-row]'));
    const index = rows.indexOf(row);
    let target: HTMLButtonElement | undefined;
    if (event.key === 'ArrowDown') target = rows[index + 1];
    else if (event.key === 'ArrowUp') target = rows[index - 1];
    else if (event.key === 'Home') target = rows[0];
    else if (event.key === 'End') target = rows.at(-1);
    else if (event.key === 'ArrowRight' && row.dataset.libraryRow === 'folder') {
      if (row.getAttribute('aria-expanded') === 'false') row.click();
      else target = row.nextElementSibling?.querySelector<HTMLButtonElement>('[data-library-row]') ?? undefined;
    } else if (event.key === 'ArrowLeft') {
      if (row.getAttribute('aria-expanded') === 'true') row.click();
      else target = row.closest('[data-library-children]')?.previousElementSibling as HTMLButtonElement | undefined;
    } else return;
    event.preventDefault();
    target?.focus();
  };

  const renderFolder = (id: string | null, name: string, parents: ReadonlySet<string> = new Set()) => {
    if (id !== null && parents.has(id)) return null;
    const open =
      expanded.has(id) ||
      (forced.has(id) && !(collapsedLocation?.location === location && collapsedLocation?.ids.has(id)));
    const toggle = () => {
      if (store.getState().session?.composing) return;
      setExpanded((current) => {
        const next = new Set(current);
        if (open) next.delete(id);
        else next.add(id);
        return next;
      });
      if (location && forced.has(id))
        setCollapsedLocation((current) => {
          const ids = new Set(current?.location === location ? current.ids : []);
          if (open) ids.add(id);
          else ids.delete(id);
          return { location, ids };
        });
    };
    return (
      <div key={id ?? 'unfiled'}>
        <VectorButton
          type="button"
          className="library-tree-row"
          data-library-row="folder"
          aria-expanded={open}
          title={name}
          onClick={toggle}
        >
          <ChevronRight size={15} aria-hidden="true" /> <span>{name}</span>
        </VectorButton>
        {open && (
          <div data-library-children role="group" aria-label={name}>
            {id !== null &&
              children.get(id)?.map((folder) => renderFolder(folder.id, folder.name, new Set([...parents, id])))}
            <BranchNotes {...props} revision={revision} folderId={id} lastFocused={lastFocused} />
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="note-list library-project-tree" data-library-browse aria-label="项目文档树" hidden={hidden} onKeyDown={keyDown}>
      {foldersLoading && <p role="status">正在读取文件夹…</p>}
      {children.get(null)?.map((folder) => renderFolder(folder.id, folder.name))}
      {renderFolder(null, '未分类')}
    </section>
  );
}
