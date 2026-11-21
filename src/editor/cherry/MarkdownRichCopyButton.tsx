import { useEffect, useRef, useState } from 'react';
import { VectorButton } from '../../ui/VectorButton';
import type { WorkspaceStore } from '../../state/workspace';
import { writeRichMarkdownClipboard } from '../../services/markdownRichClipboard';
import { CherryCopyIcon } from '../CherryCopyIcon';
import './markdownRichCopy.css';

const label = '复制整篇为富文本';
export function MarkdownRichCopyButton({ store, notice }: { store: WorkspaceStore; notice(message: string): void }) {
  const [phase, setPhase] = useState<'idle' | 'copying' | 'copied'>('idle');
  const task = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { task.current?.abort(); clearTimeout(timer.current); }, []);
  async function copy() {
    if (task.current) return;
    const { active, draft, session, editorInvalid, closing, busy } = store.getState();
    if (session?.composing) return;
    if (!active || !session || draft?.content.format !== 'markdown' || editorInvalid || closing || busy) {
      notice('当前文档不可复制，请确认正文已可读取后重试。');
      return;
    }
    const request = { noteId: active.id, localVersion: session.localVersion, source: draft.content.source };
    const scope = () => {
      const current = store.getState();
      return current.active?.id === request.noteId && current.session?.sessionId === session.sessionId && !current.closing && !current.busy;
    };
    clearTimeout(timer.current);
    const pending = new AbortController();
    task.current = pending;
    setPhase('copying');
    try {
      await writeRichMarkdownClipboard(request, scope, pending.signal);
      if (pending.signal.aborted) return;
      setPhase('copied');
      timer.current = setTimeout(() => setPhase('idle'), 1500);
    } catch (error) {
      if (pending.signal.aborted) return;
      setPhase('idle');
      const detail = error instanceof Error && error.name === 'Error' ? error.message : '系统拒绝或未能写入剪贴板';
      notice(`富文本复制失败：${detail} 可重试。`);
    } finally {
      task.current = null;
    }
  }
  const copied = phase === 'copied';
  return <>
    <VectorButton className="markdown-rich-copy" type="button" aria-label={label}
      title={copied ? '已复制' : `${label}（图片使用占位）`} aria-busy={phase === 'copying'} aria-disabled={phase === 'copying'}
      onMouseDown={event => event.preventDefault()} onClick={() => { void copy(); }}>
      {phase === 'copying' ? <span className="markdown-rich-copy-loading" aria-hidden="true" /> : <CherryCopyIcon success={copied} />}
    </VectorButton>
    <span className="markdown-rich-copy-status" role="status">{phase === 'copying' ? '正在准备富文本' : copied ? '富文本已复制' : ''}</span>
  </>;
}
