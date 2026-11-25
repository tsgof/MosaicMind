import { useRef, useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import { markdownContent } from '../domain/noteContent';
import { RepositoryError, type Note, type NoteDraft } from '../domain/notes';
import type { WorkspaceStore } from '../state/workspace';
import { VectorButton } from '../ui/VectorButton';
import { VectorField } from '../ui/VectorField';
import { locateLibraryDocument, LibraryLocationError, type LibraryLocation } from './libraryLocation';
import { WorkspaceDialog } from './WorkspaceDialog';

type Intent = { operationId: string; draft: NoteDraft; target: { projectId: string | null; folderId: string | null } };

export function LibraryCreateAtLocation({
  store,
  location,
  projectName,
  locateCreated,
}: {
  store: WorkspaceStore;
  location: LibraryLocation | null;
  projectName: string;
  locateCreated(projectId: string | null, noteId: string): void;
}) {
  const scope = useStore(store, (state) => state.projectId);
  const [form, setForm] = useState<LibraryLocation | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [created, setCreated] = useState<Note | null>(null);
  const [error, setError] = useState('');
  const inFlight = useRef(false),
    composing = useRef(false);
  const formPath = useRef('');
  const close = () => {
    if (inFlight.current || composing.current) return;
    setOpen(false);
    if (!intent || created) {
      setForm(null);
      setIntent(null);
      setCreated(null);
    }
  };
  const start = () => {
    if (store.getState().session?.composing) return;
    if (intent) {
      setOpen(true);
      return;
    }
    if (!location) return;
    setForm(location);
    formPath.current = `${projectName} / ${location.path}`;
    setName('');
    setError('');
    setCreated(null);
    setOpen(true);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form || inFlight.current || composing.current || created) return;
    const current = store.getState();
    if (current.closing || current.session?.composing || current.projectId !== form.projectId) return;
    const title = name.trim();
    if (!intent && !title) {
      setError('请输入文档名称。');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError('');
    let sent = !!intent;
    let changedScope = false;
    const unsubscribe = store.subscribe((state) => {
      if (state.projectId !== form.projectId) changedScope = true;
    });
    try {
      let request = intent;
      if (!request) {
        const fresh = await locateLibraryDocument(current, form.projectId, form.note.id);
        if (fresh.folderId !== form.folderId || fresh.path !== form.path)
          throw new LibraryLocationError('目标目录已变化，请关闭并重新定位。');
        if (changedScope || store.getState().closing || store.getState().session?.composing)
          throw new LibraryLocationError('工作台状态已变化，未创建文档。');
        request = {
          operationId: crypto.randomUUID(),
          draft: { projectId: form.projectId, title, content: markdownContent() },
          target: { projectId: form.projectId, folderId: form.folderId },
        };
        setIntent(request);
      }
      sent = true;
      const result = await store.getState().createSavedDocument(request.draft, request.operationId, request.target);
      setCreated(result);
    } catch (cause) {
      if (cause instanceof RepositoryError && cause.kind === 'invalid') {
        setError('原创建请求无法继续核实；未改投其他目录。');
      } else {
        setError(
          cause instanceof LibraryLocationError && !sent
            ? cause.message
            : sent
              ? '创建结果尚未确认。请重试原请求，不会重复新建。'
              : '无法核实目标目录，请重试。',
        );
      }
    } finally {
      unsubscribe();
      inFlight.current = false;
      setBusy(false);
    }
  };
  return (
    <>
      {(location || intent) && (
        <VectorButton type="button" onClick={start}>
          {intent ? '查看未结束的新建' : '在此新建'}
        </VectorButton>
      )}
      {open && (
        <WorkspaceDialog title="新建文档" close={close}>
          <p>位置：{formPath.current}</p>
          <form
            onSubmit={(event) => void submit(event)}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                (composing.current || event.nativeEvent.isComposing || event.keyCode === 229)
              )
                event.preventDefault();
            }}
          >
            <label>
              文档名称
              <VectorField
                data-autofocus
                aria-label="文档名称"
                value={name}
                maxLength={200}
                readOnly={!!intent || busy}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            {scope !== form?.projectId && form && <p role="status">请切回目标项目后继续。</p>}
            {error && <p role="alert">{error}</p>}
            {created && <p role="status">已创建：{created.title}</p>}
            <div className="dialog-actions">
              <VectorButton type="button" disabled={busy} onClick={close}>
                {created || intent || !form ? '关闭' : '取消'}
              </VectorButton>
              {created && form && scope === form.projectId && (
                <VectorButton
                  type="button"
                  onClick={() => {
                    close();
                    locateCreated(form.projectId, created.id);
                  }}
                >
                  在目录中查看
                </VectorButton>
              )}
              {!created && form && (
                <VectorButton type="submit" disabled={busy || scope !== form.projectId}>
                  {busy ? '正在创建…' : intent ? '重试原请求' : '创建文档'}
                </VectorButton>
              )}
            </div>
          </form>
        </WorkspaceDialog>
      )}
    </>
  );
}
