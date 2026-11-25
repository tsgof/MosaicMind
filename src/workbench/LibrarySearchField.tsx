import { Search, X } from 'lucide-react';
import { VectorBox } from '../ui/VectorBox';
import { VectorButton } from '../ui/VectorButton';
import { VectorField } from '../ui/VectorField';
import type { useLibrarySearchInput } from './useLibrarySearchInput';

export function LibrarySearchField({ search }: { search: ReturnType<typeof useLibrarySearchInput> }) {
  return (
    <VectorBox className="search-field">
      <Search size={15} aria-hidden="true" />
      <VectorField
        ref={search.input}
        value={search.text}
        aria-label="搜索笔记"
        placeholder="搜索已保存笔记…"
        aria-keyshortcuts="Control+K"
        onCompositionStart={search.startComposition}
        onCompositionEnd={event => search.endComposition(event.currentTarget.value)}
        onChange={event => search.change(event.currentTarget.value)}
      />
      {search.text && (
        <VectorButton type="button" className="icon-button library-search-clear" aria-label="清空文档搜索"
          title="清空文档搜索" onMouseDown={event => event.preventDefault()} onClick={() => search.clear()}>
          <X size={15} aria-hidden="true" />
        </VectorButton>
      )}
    </VectorBox>
  );
}
