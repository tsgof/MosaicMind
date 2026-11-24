import { useCallback, useRef, useState } from 'react';
import { bindExternalMarkdownClose, externalMarkdown, type ExternalFile } from '../services/externalMarkdown';
import { externalFailure } from './externalMarkdownFailure';
import { ExternalMarkdownEditor } from './ExternalMarkdownEditor';
import { WorkspaceDialog } from './WorkspaceDialog';
import { VectorButton } from '../ui/VectorButton';

export function useExternalMarkdown() {
  const [file, setFile] = useState<ExternalFile | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  const open = useCallback(async (offerId?: string) => {
    if (running.current || file) throw new Error('请先关闭当前外部文件会话。');
    running.current = true;
    setError(''); setBusy(true);
    const unbind = bindExternalMarkdownClose(async () => false);
    try { setFile(await externalMarkdown.open(offerId)); }
    finally { unbind(); running.current = false; setBusy(false); }
  }, [file]);
  const leave = () => { setFile(null); setReady(false); };
  const act = (confirm: boolean) => {
    if (!file || running.current) return;
    running.current = true; setBusy(true); setError('');
    void (confirm ? externalMarkdown.confirm(file.id).then(() => setReady(true)) : externalMarkdown.close(file.id, false).then(leave))
      .catch(reason => setError(externalFailure(reason))).finally(() => { running.current = false; setBusy(false); });
  };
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
