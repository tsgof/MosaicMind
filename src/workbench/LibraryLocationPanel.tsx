import { useEffect, useRef } from 'react';
import { ArrowLeft, LocateFixed } from 'lucide-react';
import { displayTitle } from '../domain/notes';
import { VectorButton } from '../ui/VectorButton';
import { type useLibraryLocation } from './useLibraryLocation';

export function LibraryLocationPanel({
  model,
  openNote,
  hidden,
}: {
  hidden: boolean;
  model: ReturnType<typeof useLibraryLocation>;
  openNote(id: string): void;
}) {
  const { location, page, error, branchError, loading, clear, more, retry } = model;
  const row = useRef<HTMLButtonElement>(null),
    region = useRef<HTMLElement>(null);
  useEffect(() => {
    row.current?.focus();
  }, [location]);
  if (!location)
    return (
      <>
        {loading && <p role="status">正在定位文档…</p>}
        {error && (
          <p role="alert">
            {error}{' '}
            <VectorButton type="button" onClick={retry}>
              重试定位
            </VectorButton>
          </p>
        )}
      </>
    );
  const others = page?.items.filter((note) => note.id !== location.note.id) ?? [];
  return (
    <section ref={region} className="note-list library-location" data-library-browse hidden={hidden} aria-label="定位目录">
      <VectorButton
        type="button"
        onClick={() => {
          region.current?.closest('aside')?.querySelector<HTMLInputElement>('.search-field input')?.focus();
          clear();
        }}
      >
        <ArrowLeft size={14} aria-hidden="true" /> 返回文档库
      </VectorButton>
      <p className="library-location-path" title={location.path}>
        {location.path}
      </p>
      <VectorButton
        type="button"
        ref={row}
        className="note-list-item selected"
        aria-describedby="library-located-status"
        onClick={() => openNote(location.note.id)}
      >
        <strong>{displayTitle(location.note.title)}</strong>
        <small id="library-located-status">
          <LocateFixed size={12} aria-hidden="true" /> 已定位
        </small>
      </VectorButton>
      {others.map((note) => (
        <VectorButton key={note.id} className="note-list-item" type="button" onClick={() => openNote(note.id)}>
          <strong>{displayTitle(note.title)}</strong>
        </VectorButton>
      ))}
      {loading && <p role="status">正在读取目录…</p>}
      {branchError && (
        <p role="alert">
          读取目录失败。{' '}
          <VectorButton type="button" onClick={more}>
            重试目录
          </VectorButton>
        </p>
      )}
      {!branchError && page?.nextCursor && (
        <VectorButton className="load-more" type="button" disabled={loading} onClick={more}>
          加载更多目录文档
        </VectorButton>
      )}
    </section>
  );
}
