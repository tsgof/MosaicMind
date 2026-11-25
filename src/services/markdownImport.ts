import { invoke } from '@tauri-apps/api/core';
import { createStore } from 'zustand/vanilla';
import type { MarkdownContent } from '../domain/noteContent';
import { RepositoryError, type Note, type NoteDraft } from '../domain/notes';
import { prepareNote } from './prepareNote';
import { readLibraryCopy, releaseLibraryReview, type LibraryFolderEntry } from './libraryFolderHandoff';

export const IMPORT_LIMITS = { files: 32, fileBytes: 1024 * 1024, batchBytes: 8 * 1024 * 1024 } as const;
export interface ImportTarget { projectId: string | null; folderId: string | null; source?: 'windows_open'; libraryToken?: string }
export interface SelectedMarkdown { token: string; name: string; label: string; directory?: string; size: number; error?: string | undefined }
export interface MarkdownFilePort {
  pick(): Promise<SelectedMarkdown[]>;
  acceptOffer?(id: string): Promise<SelectedMarkdown[]>;
  read(token: string): Promise<string>;
  release(): Promise<void>;
}
export const nativeMarkdownFiles: MarkdownFilePort = {
  pick: () => invoke('select_markdown_files'),
  acceptOffer: id => invoke('accept_markdown_open_offer', { id }),
  read: token => invoke('read_selected_markdown', { token }),
  release: () => invoke('release_markdown_files'),
};
export class ImportContentError extends Error {
  constructor(public readonly stage: '编码' | '策略拒绝', message: string) { super(message); }
}
// The native boundary also decodes strictly. This helper permits byte-for-byte fixture checks.
export function decodeMarkdownBytes(bytes: Uint8Array): MarkdownContent {
  if (bytes.byteLength > IMPORT_LIMITS.fileBytes) throw new ImportContentError('策略拒绝', '单文件最多 1 MiB。');
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { throw new ImportContentError('编码', '不是有效的 UTF-8；未猜测其他编码。'); }
  return importedContent(text);
}
export function importedContent(text: string): MarkdownContent {
  const bom = text.startsWith('\uFEFF');
  const source = bom ? text.slice(1) : text;
  const crlf = source.includes('\r\n');
  const remaining = source.replace(/\r\n/g, '');
  if (remaining.includes('\r') || crlf && remaining.includes('\n')) {
    throw new ImportContentError('策略拒绝', '混合换行或单独 CR 无法由当前 LF/CRLF 协议表达。请在外部另存为统一换行后重试；未写入。');
  }
  return { format: 'markdown', schemaVersion: 1, source, textFormat: { encoding: 'utf-8', bom, eol: crlf ? 'crlf' : 'lf' } };
}
export function importTitle(filename: string): string {
  // Filename is metadata only. Do not normalize Unicode or inspect the Markdown for a title.
  let title = '';
  for (const character of filename.replace(/\.md$/i, '').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()) {
    if (title.length + character.length > 200) break;
    title += character;
  }
  return title || '未命名 Markdown';
}
export interface ImportBackend {
  create(draft: NoteDraft, operationId: string, target: ImportTarget): Promise<Note>;
  inspectImport(draft: NoteDraft, operationId: string, target: ImportTarget): Promise<Note | null>;
}
type ItemStatus = '待处理' | '读取中' | '写入中' | '成功' | '失败' | '未确认' | '已取消';
export interface ImportItem extends SelectedMarkdown {
  selectionError?: string | undefined;
  operationId: string;
  status: ItemStatus;
  error?: string | undefined;
  draft?: NoteDraft | undefined;
  documentId?: string;
}
export interface ImportState {
  phase: 'idle' | 'selecting' | 'ready' | 'running' | 'results';
  target: ImportTarget | null;
  targetDescription: string;
  items: ImportItem[];
  error: string | null;
  cancelRequested: boolean;
  choose(target: ImportTarget, description?: string): Promise<void>;
  preflightOffer(id: string, target: ImportTarget, description: string): Promise<void>;
  preflightLibrary(entry: LibraryFolderEntry, target: ImportTarget, description: string, current: () => boolean): Promise<void>;
  run(): Promise<void>;
  cancel(): void;
  dismiss(): Promise<void>;
  flush(): Promise<boolean>;
}
export function createMarkdownImport(backend: ImportBackend, refresh: () => Promise<void>, files: MarkdownFilePort = nativeMarkdownFiles, blocked: () => boolean = () => false) {
  let pending: Promise<void> = Promise.resolve();
  let dismissing = false;
  let reviewCurrent: (() => boolean) | undefined;
  const stopped = () => blocked() || reviewCurrent?.() === false;
  const store = createStore<ImportState>((set, get) => {
    const update = (id: string, patch: Partial<ImportItem>) => set({ items: get().items.map(item => item.operationId === id ? { ...item, ...patch } : item) });
    const fixedDraft = (name: string, text: string) => {
      const draft = prepareNote({ projectId: get().target!.projectId, title: importTitle(name), content: importedContent(text) }).draft;
      if (draft.content.format === 'markdown') Object.freeze(draft.content.textFormat);
      Object.freeze(draft.content);
      Object.freeze(draft);
      return draft;
    };
    const readDraft = async (item: ImportItem) => {
      const text = await files.read(item.token);
      const draft = fixedDraft(item.name, text);
      return { draft, bytes: get().target?.source === 'windows_open' ? new TextEncoder().encode(text).byteLength : item.size };
    };
    const readError = (item: ImportItem, error: unknown) => {
      return typeof error === 'string' && error.includes('未经原生选择授权') && item.selectionError ? `${item.selectionError}。请关闭本批后重新选择。`
        : error instanceof ImportContentError ? `${error.stage}：${error.message}`
        : error instanceof RepositoryError ? `策略拒绝：${error.message}`
        : typeof error === 'string' && /^(编码|读取|策略拒绝)：/.test(error) ? error
        : '读取或内容准备失败：请检查该文件是否存在、权限、大小和读取期间变化（单文件最多 1 MiB）。';
    };
    const reconcile = async (item: ImportItem, failure = '数据库写入未提交，可用原请求重试。'): Promise<boolean> => {
      if (!item.draft || !get().target) return true;
      try {
        const note = await backend.inspectImport(item.draft, item.operationId, get().target!);
        update(item.operationId, note ? { status: '成功', documentId: note.id, error: undefined } : { status: '失败', error: failure });
        return true;
      } catch {
        update(item.operationId, { status: '未确认', error: '数据库结果未确认；保留原请求，请重试核实。窗口在核实前不能关闭。' });
        return false;
      }
    };
    return {
      phase: 'idle', target: null, targetDescription: '', items: [], error: null, cancelRequested: false,
      preflightLibrary: async (entry, target, description, current) => {
        if (get().phase !== 'idle' || blocked() || !current()) return;
        reviewCurrent = current;
        const operationId = crypto.randomUUID();
        set({ phase: 'selecting', target: Object.freeze({ ...target, libraryToken: entry.token }),
          targetDescription: description, items: [], error: null, cancelRequested: false });
        pending = (async () => {
          let ready = false;
          try {
            const { name, directory, text } = await readLibraryCopy(entry, operationId, target.projectId, target.folderId);
            if (stopped() || get().cancelRequested) return;
            const draft = fixedDraft(name, text);
            ready = true;
            set({ phase: 'ready', items: [{ token: entry.entryId, operationId, name, label: name, directory,
              size: new TextEncoder().encode(text).byteLength, status: '待处理', draft }] });
          } catch (reason) {
            if (!stopped() && !get().cancelRequested) set({ phase: 'results', error: typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : '本地 Markdown 预检失败。' });
          } finally {
            if (!ready) {
              await releaseLibraryReview(entry.token, operationId).catch(() => undefined);
              if (get().phase === 'selecting' || stopped() || get().cancelRequested) {
                reviewCurrent = undefined;
                set({ phase: 'idle', target: null, items: [], error: null });
              }
            }
          }
        })();
        await pending;
      },
      choose: async (target, description = '') => {
        if (get().phase !== 'idle' || blocked()) return;
        set({ phase: 'selecting', target: Object.freeze({ ...target }), targetDescription: description, error: null, cancelRequested: false });
        pending = (async () => {
          try {
            const selected = await files.pick();
            if (selected.length > IMPORT_LIMITS.files || selected.reduce((sum, item) => sum + (item.error ? 0 : item.size), 0) > IMPORT_LIMITS.batchBytes) throw new Error('batch_limit');
            if (!selected.length || get().cancelRequested || blocked()) { await files.release(); set({ phase: 'idle', target: null }); return; }
            const unique = [...new Map(selected.map(item => [item.token, item])).values()];
            set({ phase: 'ready', items: unique.map(item => ({ ...item, selectionError: item.error, operationId: crypto.randomUUID(), status: item.error ? '失败' : '待处理' })) });
          } catch { set({ phase: 'results', error: '文件选择失败或批次超限。最多 32 个文件 / 总计 8 MiB，请重新选择。' }); }
        })();
        await pending;
      },
      preflightOffer: async (id, target, description) => {
        if (get().phase !== 'idle' || blocked() || !files.acceptOffer) return;
        const accept = files.acceptOffer;
        set({ phase: 'selecting', target: Object.freeze({ ...target, source: 'windows_open' }), targetDescription: description, error: null, cancelRequested: false });
        pending = (async () => {
          try {
            const [selected, ...other] = await accept(id);
            if (get().cancelRequested || blocked()) return;
            if (!selected || other.length) throw new Error('预检需要恰好一份 Markdown 文件。');
            const item: ImportItem = { ...selected, selectionError: selected.error, operationId: crypto.randomUUID(), status: '读取中' };
            set({ items: [item] });
            if (selected.error) { update(item.operationId, { status: '失败', error: selected.error }); return; }
            try {
              const { draft, bytes } = await readDraft(item);
              if (get().cancelRequested || blocked()) return;
              update(item.operationId, { draft, size: bytes, status: '待处理' });
            } catch (error) {
              update(item.operationId, { status: '失败', error: readError(item, error) });
            }
          } catch (error) {
            set({ error: typeof error === 'string' ? error : '文件预检失败，请从 Windows 重新打开文件。' });
          } finally {
            try { await files.release(); }
            catch { set({ error: '释放文件授权失败，请关闭本批后重试。' }); }
            const ready = !get().error && !get().cancelRequested && !blocked() && get().items.some(item => item.draft);
            set({ phase: ready ? 'ready' : 'results', items: get().items.map(item => item.status === '读取中' ? { ...item, status: '已取消' } : !ready && item.draft ? { ...item, status: '失败', draft: undefined } : item) });
          }
        })();
        await pending;
      },
      run: async () => {
        if (!['ready', 'results'].includes(get().phase) || stopped() || dismissing) return;
        set({ phase: 'running', cancelRequested: false, error: null });
        pending = (async () => {
          let changed = false;
          for (const item of get().items) {
            if (item.status === '成功') continue;
            if (get().cancelRequested || stopped()) { if (item.status !== '未确认') update(item.operationId, { status: '已取消' }); continue; }
            if (item.status === '未确认') {
              if (!(await reconcile(item))) continue;
              if (get().items.find(value => value.operationId === item.operationId)?.status === '成功') { changed = true; continue; }
            }
            let draft = item.draft;
            if (!draft && (get().target?.source === 'windows_open' || get().target?.libraryToken)) continue;
            if (!draft) {
              update(item.operationId, { status: '读取中', error: undefined });
              try {
                ({ draft } = await readDraft(item));
                update(item.operationId, { draft });
              } catch (error) {
                const message = readError(item, error);
                update(item.operationId, { status: '失败', error: message }); continue;
              }
            }
            if (get().cancelRequested || stopped()) { update(item.operationId, { status: '已取消' }); continue; }
            update(item.operationId, { status: '写入中', error: undefined });
            try {
              const note = await backend.create(draft, item.operationId, get().target!);
              update(item.operationId, { status: '成功', documentId: note.id }); changed = true;
            } catch (error) {
              await reconcile({ ...item, draft }, error instanceof RepositoryError ? `数据库写入：${error.message}` : undefined);
              if (get().items.find(value => value.operationId === item.operationId)?.status === '成功') changed = true;
            }
          }
          if (changed && reviewCurrent?.() !== false) await refresh(); // one reset through the existing stale-response guarded pagination
          set({ phase: 'results' });
        })();
        await pending;
      },
      cancel: () => set({ cancelRequested: true }),
      dismiss: async () => {
        if (dismissing || ['running', 'selecting'].includes(get().phase) || get().items.some(item => item.status === '未确认')) return;
        dismissing = true;
        try {
          const token = get().target?.libraryToken;
          if (token) {
            const operation = get().items[0]?.operationId;
            if (operation) await releaseLibraryReview(token, operation);
          } else await files.release();
          reviewCurrent = undefined;
          set({ phase: 'idle', target: null, items: [], error: null });
        }
        catch { set({ error: '释放本次文件授权失败，请重试关闭结果。' }); }
        finally { dismissing = false; }
      },
      flush: async () => {
        get().cancel();
        await pending;
        let confirmed = true;
        let changed = false;
        for (const item of get().items.filter(item => item.status === '未确认')) {
          if (!(await reconcile(item))) confirmed = false;
          if (get().items.find(value => value.operationId === item.operationId)?.status === '成功') changed = true;
        }
        if (changed) await refresh();
        return confirmed;
      },
    };
  });
  return store;
}
export type MarkdownImportStore = ReturnType<typeof createMarkdownImport>;
