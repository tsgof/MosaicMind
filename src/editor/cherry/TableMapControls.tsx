import { useEffect, useMemo, useRef, useState } from 'react';
import { planTableMap, tableMapSources } from '../../application/markdownTableMap';
import type { SourcePatch } from '../../application/markdownPatch';
import type { ManagedGeoJson } from '../../domain/managedGeoJson';
import { downloadConfirmedMap, prepareLocalMap, readManagedGeoJson, cancelMapDownload, tableMapUrl } from '../../services/tableMapFiles';
import { VectorButton } from '../../ui/VectorButton';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorSelect } from '../../ui/VectorSelect';
import { MarkdownMapChart } from '../MarkdownMapChart';
import type { MarkdownTable } from '../markdownTables';

export function TableMapControls({ source, version, table, noteId, disabled, importMap, apply }: {
  source: string; version: number; table: MarkdownTable; noteId: string | undefined; disabled: boolean;
  importMap(file: File): boolean; apply(patch: SourcePatch): boolean;
}) {
  const choices = useMemo(() => tableMapSources(source), [source]);
  const [selectedUri, setUri] = useState<string>();
  const uri = selectedUri ?? choices[0]?.uri ?? '';
  const [category, setCategory] = useState(0), [value, setValue] = useState(1);
  const [url, setUrl] = useState(''), [reviewUrl, setReviewUrl] = useState<URL>();
  const [error, setError] = useState(''), [pending, setPending] = useState('');
  const [review, setReview] = useState<{ plan: ReturnType<typeof planTableMap>; geometry: ManagedGeoJson; source: string; version: number }>();
  const reading = useRef<{ id?: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setPending(''); setReviewUrl(undefined); setReview(undefined);
    return () => {
      const id = reading.current?.id;
      reading.current = null;
      if (id) void cancelMapDownload(id).catch(() => undefined);
    };
  }, [source, version, noteId, disabled]);
  const ready = review?.source === source && review.version === version ? review : undefined;
  const available = !!noteId && !disabled && !pending;
  const headers = table.rows[0] ?? [];
  const columns = headers.slice(0, 32).map((header, index) => <option key={index} value={index}>第 {index + 1} 列 · {header || '无表头'}</option>);
  const reset = () => { setReview(undefined); setError(''); };
  const work = async (status: string, task: (active: () => boolean) => Promise<void>, id?: string) => {
    const token = id ? { id } : {};
    reading.current = token;
    setError(''); setPending(status);
    try { await task(() => reading.current === token); }
    catch (reason) { if (reading.current === token) setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { if (reading.current === token) { reading.current = null; setPending(''); } }
  };
  if (!noteId) return <p role="status">地图需要项目笔记的受管附件。请先把原文件导入为笔记副本。</p>;
  return <>
    <VectorCopy as="p" className="table-editor-hint">先导入地图附件并插入正文，再选附件制图。打开或预览不会联网。</VectorCopy>
    <div className="table-editor-footer">
      <input ref={fileInput} hidden type="file" accept=".geojson,.json" onChange={event => {
        const file = event.currentTarget.files?.[0]; event.currentTarget.value = '';
        if (available && file) void work('正在校验地图文件…', async active => {
          const prepared = await prepareLocalMap(file);
          if (active() && !importMap(prepared)) throw new Error('当前文档已更改或已有附件批次，请关闭附件结果后重试。');
        });
      }} />
      <VectorButton type="button" disabled={!available} onClick={() => fileInput.current?.click()}>选择本地 GeoJSON</VectorButton>
    </div>
    <VectorCopy as="label">地图 URL <input type="url" value={url} maxLength={2048} placeholder="https://…" disabled={!available} onChange={e => { setUrl(e.target.value); setReviewUrl(undefined); }} /></VectorCopy>
    <VectorButton type="button" disabled={!available || !url.trim()} onClick={() => {
      try { setError(''); setReviewUrl(tableMapUrl(url)); }
      catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    }}>核对下载来源</VectorButton>
    {reviewUrl && <div className="table-editor-footer">
      <p>即将连接 <strong>{reviewUrl.origin}</strong>。不会发送正文，下载后只用本地副本。</p>
      <VectorButton type="button" disabled={!available} onClick={() => {
        const id = crypto.randomUUID(), approved = reviewUrl; setReviewUrl(undefined);
        void work('正在下载并校验地图…', async active => {
          const file = await downloadConfirmedMap(approved, id);
          if (active() && !importMap(file)) throw new Error('当前文档已更改或已有附件批次，地图没有关联到笔记。');
        }, id);
      }}>确认下载地图</VectorButton>
      <VectorButton type="button" disabled={!available} onClick={() => setReviewUrl(undefined)}>不下载</VectorButton>
    </div>}
    <div className="table-chart-options">
      <VectorCopy as="label">地图附件 <VectorSelect value={uri} disabled={!available} onChange={e => { setUri(e.target.value); reset(); }}>
        <option value="">请选择已插入的附件</option>{choices.map(item => <option key={item.uri} value={item.uri}>{item.label}</option>)}
      </VectorSelect></VectorCopy>
      <VectorCopy as="label">区域列 <VectorSelect value={category} disabled={!available} onChange={e => { setCategory(Number(e.target.value)); reset(); }}>{columns}</VectorSelect></VectorCopy>
      <VectorCopy as="label">数值列 <VectorSelect value={value} disabled={!available} onChange={e => { setValue(Number(e.target.value)); reset(); }}>{columns}</VectorSelect></VectorCopy>
    </div>
    <div className="table-editor-footer">
      <VectorButton type="button" disabled={!available || !choices.some(choice => choice.uri === uri)} onClick={() => {
        reset(); void work('正在读取受管地图…', async active => {
          const geometry = await readManagedGeoJson(noteId, uri);
          if (!active()) return;
          const plan = planTableMap({ source, tableFrom: table.from, mapping: { version: 1, category: headers[category] ?? '', value: headers[value] ?? '', map: uri } }, geometry);
          setReview({ plan, geometry, source, version });
        });
      }}>预览图表</VectorButton>
      <VectorButton type="button" disabled={!available || !ready} onClick={() => { if (ready && !apply(ready.plan.patch)) setError('正文已过期，未插入地图。'); }}>插入联动地图</VectorButton>
    </div>
    {pending && <p role="status">{pending} {reading.current?.id && <VectorButton type="button" onClick={() => {
      const id = reading.current?.id; reading.current = null; setPending(''); setError('已取消地图下载。');
      if (id) void cancelMapDownload(id).catch(() => undefined);
    }}>取消下载</VectorButton>}</p>}
    {error && <p role="alert">{error}</p>}
    {ready && <MarkdownMapChart data={ready.plan.data} geometry={ready.geometry} />}
  </>;
}
