import { useContext, useRef, useState } from 'react';
import { frontMatterBody } from '../domain/markdownFrontMatter';
import { maxMetadataValue } from '../application/markdownMetadataEdit';
import { VectorButton } from '../ui/VectorButton';
import { VectorField } from '../ui/VectorField';
import { VectorSelect } from '../ui/VectorSelect';
import { MarkdownMetadataScope, type BeginMetadataEdit } from './markdownMetadataScope';

export function MarkdownMetadata({ source }: { source: string }) {
  const scope = useContext(MarkdownMetadataScope);
  const yaml = source.startsWith('---');
  return <aside className="markdown-metadata" aria-label="文档元数据">
    <div className="markdown-metadata-label">文档元数据 · {yaml ? 'YAML' : 'TOML'}</div>
    {scope && yaml && <MetadataFields source={source} begin={scope.begin} />}
    <div className="markdown-metadata-body">{frontMatterBody(source)}</div>
  </aside>;
}

function MetadataFields({ source, begin }: { source: string; begin: BeginMetadataEdit | null }) {
  const [editor, setEditor] = useState<ReturnType<BeginMetadataEdit> | null>(null);
  const [key, select] = useState('');
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const composing = useRef(false);
  const field = editor?.fields.find(item => item.key === key);
  const load = () => {
    if (!begin) return;
    try {
      const next = begin(source);
      const first = next.fields[0];
      if (!first) throw new Error('没有可编辑的单行字段，请在源码中修改。');
      setEditor(next); select(first.key); setValue(first.value); setError('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  const close = () => { setEditor(null); setError(''); trigger.current?.focus({ preventScroll: true }); };
  return <div className="markdown-metadata-edit">
    <VectorButton ref={trigger} type="button" aria-expanded={!!editor} disabled={!editor && !begin}
      onClick={editor ? close : load}>{editor ? '关闭字段编辑' : '编辑 YAML 字段'}</VectorButton>
    {field && editor && <form aria-label="编辑 YAML 字段" onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={() => { composing.current = false; }} onSubmit={event => {
        event.preventDefault();
        if (!begin || composing.current || value === field.value) return;
        try { editor.apply(field.key, value); close(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
      }}>
      <label>字段 <VectorSelect value={key} onChange={event => {
        const selected = editor.fields.find(item => item.key === event.target.value);
        if (selected) { select(selected.key); setValue(selected.value); setError(''); }
      }}>
        {editor.fields.map(item => <option key={item.key} value={item.key}>{item.key}</option>)}
      </VectorSelect></label>
      <label>字段值 {field.kind === 'boolean' ? <VectorSelect value={value} onChange={event => setValue(event.target.value)}>
        <option value="true">true</option><option value="false">false</option>
      </VectorSelect> : <VectorField value={value} maxLength={maxMetadataValue} onChange={event => setValue(event.target.value)} />}</label>
      <div className="markdown-metadata-edit-actions">
        <VectorButton type="submit" disabled={!begin || value === field.value}>应用字段</VectorButton>
        {error && <VectorButton type="button" disabled={!begin} onClick={load}>重新读取</VectorButton>}
      </div>
    </form>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
