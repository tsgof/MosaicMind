import { useCallback, useEffect, useRef, useState } from 'react';
import { bindExternalMarkdownClose, externalMarkdown, type ExternalFile } from '../services/externalMarkdown';
import { externalFailure } from './externalMarkdownFailure';
import { ExternalMarkdownEditor } from './ExternalMarkdownEditor';
import { WorkspaceDialog } from './WorkspaceDialog';
import { VectorButton } from '../ui/VectorButton';
import type { LibraryFolderEntry } from '../services/libraryFolderHandoff';

export function useExternalMarkdown(projectId?: string | null) {
  const [file, setFile] = useState<ExternalFile | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const reviewCurrent = useRef<(() => boolean) | undefined>(undefined);
  const open = useCallback(async (offerId?: string, entry?: LibraryFolderEntry, current?: () => boolean) => {
    if (running.current || file) throw new Error('请先关闭当前外部文件会话。');
    running.current = true;
    setError(''); setBusy(true);
    const unbind = bindExternalMarkdownClose(async () => false);
    try {
      const opened = await externalMarkdown.open(offerId, entry);
      if (opened && current && !current()) { await externalMarkdown.close(opened.id, false); return; }
      reviewCurrent.current = current;
      setFile(opened);
    }
    finally { unbind(); running.current = false; setBusy(false); }
  }, [file]);
  const leave = useCallback(() => { reviewCurrent.current = undefined; setFile(null); setReady(false); }, []);
  const act = useCallback((confirm: boolean) => {
    if (!file || running.current) return;
    running.current = true; setBusy(true); setError('');
    const current = reviewCurrent.current;
    const cancel = () => externalMarkdown.close(file.id, false).then(leave);
    void (confirm && (!current || current()) ? externalMarkdown.confirm(file.id).then(async () => {
      if (current && !current()) { await cancel(); return; }
      reviewCurrent.current = undefined;
      setReady(true);
    }) : cancel())
      .catch(async reason => {
        if (current && !current()) { await cancel().catch(() => setError(externalFailure(reason))); }
        else setError(externalFailure(reason));
      }).finally(() => { running.current = false; setBusy(false); });
  }, [file, leave]);
  useEffect(() => {
    if (file && !ready && reviewCurrent.current?.() === false) act(false);
  }, [projectId, file, ready, act]);
  const panel = file ? ready ? <ExternalMarkdownEditor key={file.id} file={file} closed={leave} /> :
    <WorkspaceDialog title="外部 Markdown 预检" close={() => act(false)} className="external-markdown-dialog">
      <p className="external-markdown-path"><bdi>{file.path}</bdi></p>
      <p>独立原文件会话，不创建工作区副本。只有显式保存才写回，磁盘变化时不覆盖。</p>
      {file.draft !== file.disk && <p>已找到此位置的私有恢复草稿；打开后可核对磁盘版本。</p>}
      <pre className="external-markdown-peek" tabIndex={0}>{file.draft.slice(0, 2500)}</pre>
      {error && <p role="alert">{error}</p>}
      <div className="dialog-actions">
        <VectorButton type="button" disabled={busy} onClick={() => act(false)}>取消</VectorButton>
        <VectorButton type="button" disabled={busy} onClick={() => act(true)}>确认编辑原文件</VectorButton>
      </div>
    </WorkspaceDialog> : null;
  return { open, busy: busy || !!file, panel };
}
