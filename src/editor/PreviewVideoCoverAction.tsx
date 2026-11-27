import { useContext, useEffect, useId, useRef, useState } from 'react';
import { VectorButton } from '../ui/VectorButton';
import { VideoCoverEditing, type ResolveVideoCover } from './videoCoverEditing';

export function PreviewVideoCoverAction({ from, posterId }: { from: number | undefined; posterId: string | null }) {
  const scope = useContext(VideoCoverEditing);
  if (from === undefined || !scope?.has(from)) return null;
  return <VideoCoverAction key={`${from}:${posterId}`} posterId={posterId} open={() => scope.open(from)} />;
}

function VideoCoverAction({ posterId, open }: { posterId: string | null; open(): ReturnType<ResolveVideoCover> }) {
  const [editor, setEditor] = useState<ReturnType<ResolveVideoCover> | null>(null);
  const [selected, setSelected] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const select = useRef<HTMLSelectElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const groupId = useId();
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { if (editor) (select.current ?? cancel.current)?.focus(); }, [editor]);
  const close = () => {
    request.current?.abort(); request.current = null;
    setEditor(null); setNotice(''); setPending(false); trigger.current?.focus();
  };
  const start = () => {
    try { setEditor(open()); setSelected(''); setNotice(''); }
    catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
  };
  const apply = async (next: string | null) => {
    if (!editor || request.current) return;
    const controller = new AbortController();
    request.current = controller; setPending(true); setNotice('');
    try { await editor.apply(next, controller.signal); if (!controller.signal.aborted) close(); }
    catch (error) {
      if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      if (request.current === controller) { request.current = null; setPending(false); }
    }
  };
  return <>
    <VectorButton ref={trigger} type="button" aria-expanded={!!editor} aria-controls={editor ? groupId : undefined} onClick={editor ? close : start}>
      {posterId ? '更换视频封面' : '设置视频封面'}
    </VectorButton>
    {editor && <span id={groupId} role="group" aria-label="视频封面" className="markdown-video-cover-actions" aria-busy={pending}
      onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); close(); } }}>
      {editor.images.length ? <>
        <select ref={select} aria-label="选择文内图片" value={selected} disabled={pending} onChange={event => setSelected(event.target.value)}>
          <option value="">选择文内图片</option>
          {editor.images.map(image => <option key={image.resourceId} value={image.resourceId} disabled={image.resourceId === posterId}>
            {image.label}（位置 {image.imageFrom + 1}）
          </option>)}
        </select>
        <VectorButton type="button" disabled={!selected || pending} onClick={() => void apply(selected)}>应用封面</VectorButton>
      </> : <span>请先在正文插入受管图片。</span>}
      {posterId && <VectorButton type="button" disabled={pending} onClick={() => void apply(null)}>移除封面</VectorButton>}
      <VectorButton ref={cancel} type="button" onClick={close}>取消</VectorButton>
      {pending && <span role="status">正在核实封面图片…</span>}
    </span>}
    {notice && <span role="alert">{notice}</span>}
  </>;
}
