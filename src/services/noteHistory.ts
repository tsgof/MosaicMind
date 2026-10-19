import { createStore } from 'zustand/vanilla';
import type {
  HistoryBackend,
  HistoryCursor,
  HistoryDetail,
  HistoryItem,
  HistoryMaintenance,
  HistoryRange,
} from '../domain/noteHistory';
import type { NoteDraft } from '../domain/notes';

export function createHistoryBrowser(backend: HistoryBackend) {
  let generation = 0,
    selection = 0;
  return createStore<{
    noteId: string | null;
    items: HistoryItem[];
    next: HistoryCursor | null;
    range: HistoryRange | null;
    loading: boolean;
    error: string | null;
    detail: HistoryDetail | null;
    detailLoading: boolean;
    detailError: string | null;
    reset(noteId: string | null): Promise<void>;
    more(): Promise<void>;
    select(id: string): Promise<void>;
  }>((set, get) => {
    const page = async (fresh: boolean) => {
      const state = get(),
        noteId = state.noteId;
      if (!noteId || (!fresh && (state.loading || !state.next))) return;
      const token = fresh ? ++generation : generation,
        cursor = fresh ? null : state.next;
      set({ loading: true, error: null, ...(fresh ? { items: [], next: null, range: null } : {}) });
      try {
        const result = await backend.historyPage(noteId, cursor);
        if (token === generation && noteId === get().noteId)
          set({
            items: fresh ? result.items : [...get().items, ...result.items],
            next: result.next,
            range: result.range,
          });
      } catch (e) {
        if (token === generation) set({ error: e instanceof Error ? e.message : '历史加载失败，请重试。' });
      } finally {
        if (token === generation) set({ loading: false });
      }
    };
    return {
      noteId: null,
      items: [],
      next: null,
      range: null,
      loading: false,
      error: null,
      detail: null,
      detailLoading: false,
      detailError: null,
      reset: async (noteId) => {
        ++generation;
        ++selection;
        set({
          noteId,
          items: [],
          next: null,
          range: null,
          detail: null,
          detailLoading: false,
          detailError: null,
          error: null,
          loading: false,
        });
        if (noteId) await page(true);
      },
      more: () => page(false),
      select: async (id) => {
        const noteId = get().noteId,
          token = ++selection,
          query = generation;
        if (!noteId) return;
        set({ detail: null, detailLoading: true, detailError: null });
        try {
          const detail = await backend.historyDetail(noteId, id);
          if (token === selection && query === generation) set({ detail });
        } catch (e) {
          if (token === selection && query === generation)
            set({ detailError: e instanceof Error ? e.message : '历史详情读取失败，请重新选择重试。' });
        } finally {
          if (token === selection && query === generation) set({ detailLoading: false });
        }
      },
    };
  });
}
// Linear, bounded contiguous difference: retain exact UTF-16 slices. Never feed this display
// representation back to an editor/codec. JSON notation distinguishes CR/LF/FEFF/trailing spaces.
export function sourceDifference(before: string, after: string) {
  let start = 0,
    endA = before.length,
    endB = after.length;
  while (start < endA && start < endB && before[start] === after[start]) start++;
  // Keep surrogate pairs whole for display only; offsets still refer to original UTF-16 source.
  if (start && /[\uD800-\uDBFF]/.test(before[start - 1]!)) start--;
  while (endA > start && endB > start && before[endA - 1] === after[endB - 1]) {
    endA--;
    endB--;
  }
  if (endA < before.length && /[\uDC00-\uDFFF]/.test(before[endA]!)) {
    endA++;
    endB++;
  }
  return {
    start,
    endA,
    endB,
    removed: before.slice(start, endA),
    added: after.slice(start, endB),
    equal: before === after,
  };
}
export const sourceNotation = (source: string) => JSON.stringify(source).replaceAll('\ufeff', '\\uFEFF');
export interface ComparisonSnapshot {
  draft: NoteDraft;
  label: string;
  sessionId: string;
  version: number;
  revision: number;
}
export type MaintainHistory = (noteId: string) => Promise<HistoryMaintenance>;
