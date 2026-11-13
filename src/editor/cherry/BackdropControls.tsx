import { useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCcw, X } from 'lucide-react';
import { isTauri } from '@tauri-apps/api/core';
import { pickMarkdownBackdrop } from '../pickMarkdownBackdrop';
import { backdropStyle, defaultBackdrop, readBackdropImage, type MarkdownBackdrop } from '../markdownBackdrop';
import type { MarkdownAppearance } from '../markdownSettings';
import type { z } from 'zod';
import type { enhancementPatchSchema } from '../../application/markdownReadingEnhancementTool';
import { ReadingEnhancementControls } from './ReadingEnhancementControls';

const papers = [{ name: '雾白', color: '#f5f4ef' }, { name: '暖砂', color: '#e8dfcf' }, { name: '薄荷', color: '#dce7e3' },
  { name: '浅蓝', color: '#dae5ef' }, { name: '暮紫', color: '#ddd9e7' }, { name: '墨色', color: '#202b2a' }];
export function BackdropControls({ value, change, appearance, changeEnhancement }: { value: MarkdownBackdrop; change(patch: Partial<MarkdownBackdrop>): void;
  appearance: MarkdownAppearance; changeEnhancement(patch: z.infer<typeof enhancementPatchSchema>): void }) {
  const input = useRef<HTMLInputElement>(null), controller = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => () => controller.current?.abort(), []);
  const read = async (source: File | (() => Promise<File | null>)) => {
    controller.current?.abort();
    const job = new AbortController(); controller.current = job; setBusy(true); setError('');
    try { const file = typeof source === 'function' ? await source() : source;
      if (file && !job.signal.aborted) { const image = await readBackdropImage(file, job.signal); if (!job.signal.aborted) change({ ...image, kind: 'image' }); } }
    catch (reason) { if (!job.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { if (!job.signal.aborted) setBusy(false); }
  };
  const choose = () => { if (isTauri()) void read(pickMarkdownBackdrop); else input.current?.click(); };
  const reset = () => { controller.current?.abort(); setBusy(false); setError(''); change(defaultBackdrop); changeEnhancement({ kind: 'mode', mode: 'off' }); };
  const range = (label: string, field: 'blur' | 'tint' | 'saturation' | 'brightness', min: number, max: number, suffix: string) =>
    <label className="appearance-range"><span>{label}<output>{value[field]}{suffix}</output></span>
      <input type="range" aria-label={label} min={min} max={max} value={value[field]} onChange={event => change({ [field]: Number(event.target.value) })} /></label>;
  return <div className="appearance-background-content">
    <div className="appearance-section-label"><span>编辑区域背景</span><button type="button" onClick={reset} title="恢复默认背景"><RotateCcw size={12} />重置</button></div>
    <div className="appearance-segments" role="group" aria-label="背景类型">{(['none', 'color', 'image'] as const).map((kind, i) =>
      <button type="button" key={kind} aria-pressed={value.kind === kind} disabled={busy} onClick={() => change({ kind })}>{['跟随主题', '纯色', '图片'][i]}</button>)}</div>
    {value.kind === 'none' ? <p className="appearance-hint">背景跟随深浅主题。选择纯色或图片，打造自己的写作空间。</p> : <>
      <div className="appearance-backdrop-preview" data-backdrop={value.kind} data-tone={value.tone}
        data-reading-enhancement={appearance.readingEnhancement.mode}
        style={backdropStyle(value)} aria-label="背景图片预览">
        <div><span>写作，从这里开始</span><strong>让思绪自由流动</strong><span>背景柔和，文字依然清晰。</span></div>
      </div>
      {value.kind === 'color' && <>
        <div className="appearance-paper-colors">{papers.map(paper => <button type="button" key={paper.name} title={paper.name} aria-label={`背景${paper.name}`} aria-pressed={value.color === paper.color}
          style={{ background: paper.color }} onClick={() => change({ color: paper.color })}>{value.color === paper.color ? '✓' : ''}</button>)}</div>
        <label className="appearance-color-field">自定义底色<input type="color" aria-label="背景颜色" value={value.color} onChange={event => change({ color: event.target.value })} /><span>{value.color.toUpperCase()}</span></label>
      </>}
      {value.kind === 'image' && <>
        <div className="appearance-image-actions"><button type="button" className="appearance-upload" disabled={busy} onClick={choose}><ImagePlus size={16} />{busy ? '正在选择或处理图片…' : value.image ? '更换本地图片' : '选择本地图片'}</button>
          {value.image && <button type="button" disabled={busy} aria-label="移除背景图片" title="移除图片" onClick={() => change({ image: null, name: '' })}><X size={16} /></button>}</div>
        {value.name && <p className="appearance-image-name" title={value.name}>{value.name}</p>}
        <div className="appearance-select-row"><label>铺放<select aria-label="图片铺放" value={value.fit} onChange={event => change({ fit: event.target.value as MarkdownBackdrop['fit'] })}><option value="cover">填满</option><option value="contain">完整显示</option><option value="tile">平铺</option></select></label>
          <label>位置<select aria-label="图片位置" value={value.position} onChange={event => change({ position: event.target.value as MarkdownBackdrop['position'] })}>{(['center', 'top', 'bottom', 'left', 'right'] as const).map((position, i) => <option key={position} value={position}>{['居中', '顶部', '底部', '左侧', '右侧'][i]}</option>)}</select></label></div>
      </>}
      <details className="appearance-advanced"><summary>更多调节</summary>
        {range('饱和度', 'saturation', 0, 200, '%')}{range('亮度', 'brightness', 30, 150, '%')}
        <label className="appearance-tone">正文色调<select aria-label="正文色调" value={value.tone} onChange={event => change({ tone: event.target.value as MarkdownBackdrop['tone'] })}><option value="auto">跟随主题</option><option value="light">浅色文字</option><option value="dark">深色文字</option></select></label>
      </details>
    </>}
    <ReadingEnhancementControls value={appearance} change={changeEnhancement} />
    <input ref={input} type="file" className="appearance-file" aria-label="上传背景图片" accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp,image/x-ms-bmp" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void read(file); }} />
    {busy && <p role="status" className="appearance-hint">正在选择或处理背景图片，请在系统窗口确认或取消…</p>}
    {error && <p role="alert" className="appearance-error">{error}<button type="button" onClick={choose}>重新选择</button></p>}
    <p className="appearance-hint">仅保存在本机，应用于所有 Markdown 文档；不写入正文或导出。图片会压缩，动图使用静态帧。</p>
  </div>;
}
