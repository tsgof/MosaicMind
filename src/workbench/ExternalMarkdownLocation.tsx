import { useRef, useState } from 'react';
import { externalMarkdown, type ExternalFile } from '../services/externalMarkdown';
import { externalFailure } from './externalMarkdownFailure';

export function ExternalMarkdownLocation({ file }: { file: ExternalFile }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const active = useRef(false);
  const name = file.path.split(/[\\/]/u).at(-1) || file.path;
  const locate = async () => {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setFeedback('正在资源管理器中定位…');
    try {
      const result = await externalMarkdown.reveal(file.id);
      setFeedback(result === 'folder_opened' ? '已打开所在文件夹，未能选中原文件。' : '');
    } catch (reason) {
      setFeedback(`${externalFailure(reason)} 可再次选择文件名重试。`);
    } finally {
      active.current = false;
      setBusy(false);
    }
  };
  return <footer className="external-markdown-location">
    <button type="button" className="external-markdown-file-name"
      aria-label={`在资源管理器中定位原文件：${name}`} aria-disabled={busy}
      title={`在资源管理器中定位原文件\n${file.path}`} onClick={() => void locate()}>
      <bdi>{name}</bdi>
    </button>
    <span role="status" aria-label="原文件定位状态">{feedback}</span>
  </footer>;
}
