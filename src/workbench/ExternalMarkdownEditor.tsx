import { useEffect, useRef, useState } from 'react';
import { bindExternalMarkdownClose, externalMarkdown, type ExternalFile, type FileSave } from '../services/externalMarkdown';
import { WorkspaceDialog } from './WorkspaceDialog';
import { VectorButton } from '../ui/VectorButton';
import { ExternalMarkdownSource } from './ExternalMarkdownSource';
import { ExternalMarkdownLocation } from './ExternalMarkdownLocation';
import './externalMarkdown.css';

import { externalFailure } from './externalMarkdownFailure';

export function ExternalMarkdownEditor({ file, closed }: { file: ExternalFile; closed(): void }) {
  const [touched, setTouched] = useState(false);
  const [source, setSource] = useState(file.draft);
  const [saved, setSaved] = useState(file.disk);
  const [status, setStatus] = useState(file.conflict ? '磁盘已变化；已保留恢复草稿。' : file.pending_id ? '有未确认的原保存请求。' : '仅显式保存才写回原文件。');
  const [conflict, setConflict] = useState(file.conflict);
  const [pending, setPending] = useState<FileSave | null>(file.pending_id && file.pending_source !== null ? { operationId: file.pending_id, source: file.pending_source } : null);
  const [busy, setBusy] = useState(false);
  const [composing, setComposing] = useState(false);
  const [compare, setCompare] = useState<string | null>(null);
  const [discard, setDiscard] = useState(false);
  const [checkpointError, setCheckpointError] = useState('');
  const latest = useRef(source);
  const composingNow = useRef(false);
  const task = useRef<Promise<void> | null>(null);
  const checkpoints = useRef<Promise<void>>(Promise.resolve());
  const closedRef = useRef(false);
  const dirty = saved !== source || !!pending || conflict;
  const checkpoint = (value: string) => {
    const next = checkpoints.current.catch(() => undefined).then(() => closedRef.current ? undefined : externalMarkdown.checkpoint(file.id, value));
    checkpoints.current = next;
    return next;
  };
  useEffect(() => {
    if (!dirty && !touched) return;
    const timer = window.setTimeout(() => { void checkpoint(source).then(() => setCheckpointError(''), reason => setCheckpointError(externalFailure(reason))); }, 600);
    return () => window.clearTimeout(timer);
  // The queue is scoped to this dialog's file and refs, not recreated by a draft change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, dirty, touched, file.id]);
  useEffect(() => bindExternalMarkdownClose(async () => {
    if (composingNow.current) return false;
    try {
      await task.current;
      if (closedRef.current || (!dirty && !touched && !task.current)) return true;
      await checkpoint(latest.current);
      return true;
    } catch (reason) { setCheckpointError(externalFailure(reason)); return false; }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [file.id, dirty, touched]);
  const run = (operation: () => Promise<void>) => {
    if (task.current || composingNow.current) return;
    const promise = Promise.resolve().then(operation).catch(reason => setStatus(externalFailure(reason))).finally(() => { task.current = null; setBusy(false); });
    task.current = promise;
    setBusy(true);
  };
  const save = () => {
    if ((conflict && !pending) || (!pending && latest.current === saved)) return;
    run(async () => {
      const request = pending ?? { operationId: crypto.randomUUID(), source: latest.current };
      setStatus(pending ? '正在核对原保存…' : '正在核对并写回原文件…');
      try { await checkpoint(latest.current); }
      catch (reason) { setStatus(externalFailure(reason)); return; }
      setPending(request);
      setCheckpointError('');
      try {
        const response = await externalMarkdown.save(file.id, request);
        setStatus(response.message);
        if (response.state === 'saved') { setSaved(request.source); setConflict(false); }
        if (response.state === 'conflict') setConflict(true);
        if (response.state !== 'unknown') setPending(null);
      } catch (reason) { setStatus(`保存待核实：${externalFailure(reason)}`); }
    });
  };
  const close = (discardDraft = false) => run(async () => {
    if ((dirty || touched) && !discardDraft) await checkpoint(latest.current);
    else await checkpoints.current.catch(() => undefined);
    await externalMarkdown.close(file.id, discardDraft);
    closedRef.current = true;
    closed();
  });
  return <WorkspaceDialog title="编辑外部 Markdown 原文件" close={() => close()} className="external-markdown-dialog">
    <p className="external-markdown-path"><bdi>{file.path}</bdi></p>
    <section onKeyDown={event => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
        event.preventDefault(); event.stopPropagation();
        if (!event.nativeEvent.isComposing && event.keyCode !== 229) save();
      }
    }}>
      <div className="external-markdown-actions">
        <VectorButton type="button" disabled={busy || composing || (!pending && (conflict || source === saved))} onClick={save}>{pending ? '核实原保存' : '保存原文件'}</VectorButton>
        <VectorButton type="button" disabled={busy || composing} onClick={() => run(async () => setCompare(compare === null ? await externalMarkdown.compare(file.id) : null))}>{compare === null ? '查看磁盘版本' : '关闭对比'}</VectorButton>
        <VectorButton type="button" disabled={busy || composing} onClick={() => run(async () => {
          const path = await externalMarkdown.copy(latest.current);
          setStatus(path ? `已另存副本：${path}` : '已取消另存。');
        })}>另存副本</VectorButton>
        {pending && file.previous_source !== null && <VectorButton type="button" disabled={busy || composing} onClick={() => run(async () => {
          const path = await externalMarkdown.copy(file.previous_source!);
          setStatus(path ? `已另存写入前原文：${path}` : '已取消另存。');
        })}>另存写入前原文</VectorButton>}
        <VectorButton type="button" disabled={busy || composing} onClick={() => close()}>{dirty ? '关闭并保留恢复草稿' : '关闭'}</VectorButton>
      </div>
      <p role="status">{dirty ? '草稿 · ' : ''}{status}</p>
      {checkpointError && <p role="alert">恢复检查点未确认：{checkpointError}</p>}
      <div className="external-markdown-content" data-compare={compare !== null}>
        <ExternalMarkdownSource source={file.draft} path={file.path} editable={!busy} onChange={value => { latest.current = value; setSource(value); setTouched(true); }}
          onComposition={value => { composingNow.current = value; setComposing(value); }} />
        {compare !== null && <div className="external-markdown-compare"><h3>当前磁盘原文</h3><pre tabIndex={0}>{compare}</pre></div>}
      </div>
      {conflict && !pending && <div className="external-markdown-actions">
        {discard ? <><span>放弃本地草稿后，重新选择文件可载入当前磁盘版本。</span>
          <VectorButton type="button" disabled={busy || composing} onClick={() => close(true)}>确认放弃草稿并关闭</VectorButton>
          <VectorButton type="button" onClick={() => setDiscard(false)}>取消</VectorButton></> :
          <VectorButton type="button" disabled={busy || composing} onClick={() => setDiscard(true)}>放弃草稿以重新载入</VectorButton>}
      </div>}
      <ExternalMarkdownLocation file={file} />
    </section>
  </WorkspaceDialog>;
}
