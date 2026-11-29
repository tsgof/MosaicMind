import { VectorPaintInput } from '../../ui/VectorPaintInput';
import { VectorSelect } from '../../ui/VectorSelect';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorButton } from '../../ui/VectorButton';
import { useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCcw, X } from 'lucide-react';
import { isTauri } from '@tauri-apps/api/core';
import { pickMarkdownBackdrop } from '../pickMarkdownBackdrop';
import { backdropStyle, defaultBackdrop, readBackdropImage, type MarkdownBackdrop } from '../markdownBackdrop';
import type { MarkdownAppearance } from '../markdownSettings';
import type { z } from 'zod';
import type { adjustableEnhancementPatchSchema } from '../../application/markdownReadingEnhancementV5';
import { ReadingEnhancementControls } from './ReadingEnhancementControls';
import { BackdropPresets } from './BackdropPresets';

type BackdropSource = File | ((signal: AbortSignal) => Promise<File | null>);

export function BackdropControls({
  value,
  change,
  appearance,
  changeEnhancement,
  changeGlass,
  imageBudget,
  hasPaperSettingsLink = false,
}: {
  value: MarkdownBackdrop;
  change(patch: Partial<MarkdownBackdrop>): void;
  appearance: MarkdownAppearance;
  changeEnhancement(patch: z.infer<typeof adjustableEnhancementPatchSchema>): void;
  changeGlass(value: number): void;
  imageBudget(): number;
  hasPaperSettingsLink?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null),
    controller = useRef<AbortController | null>(null);
  const retry = useRef<BackdropSource | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => () => controller.current?.abort(), []);
  const read = async (source: BackdropSource) => {
    controller.current?.abort();
    const job = new AbortController();
    controller.current = job;
    retry.current = source;
    setBusy(true);
    setError('');
    try {
      const file = typeof source === 'function' ? await source(job.signal) : source;
      if (file && !job.signal.aborted) {
        const image = await readBackdropImage(file, job.signal, imageBudget);
        if (!job.signal.aborted) change({ ...image, kind: 'image' });
      }
      if (!job.signal.aborted) retry.current = null;
    } catch (reason) {
      if (!job.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (!job.signal.aborted) setBusy(false);
    }
  };
  const choose = () => {
    if (isTauri()) void read(pickMarkdownBackdrop);
    else input.current?.click();
  };
  const reset = () => {
    controller.current?.abort();
    retry.current = null;
    setBusy(false);
    setError('');
    if (value.kind !== 'color') change(defaultBackdrop);
  };
  const range = (
    label: string,
    field: 'blur' | 'tint' | 'saturation' | 'brightness',
    min: number,
    max: number,
    suffix: string,
  ) => (
    <label className="appearance-range">
      <VectorCopy as="span">
        {label}
        <output>
          {value[field]}
          {suffix}
        </output>
      </VectorCopy>
      <VectorPaintInput
        type="range"
        aria-label={label}
        min={min}
        max={max}
        value={value[field]}
        onChange={(event) => change({ [field]: Number(event.target.value) })}
      />
    </label>
  );
  return (
    <VectorCopy as="div" className="appearance-background-content">
      <div className="appearance-section-label">
        <VectorCopy as="span">页面图片</VectorCopy>
        <VectorButton type="button" onClick={reset} disabled={value.kind === 'color'} title="重置页面图片">
          <RotateCcw size={12} />
          重置
        </VectorButton>
      </div>
      <VectorCopy as="div" className="appearance-segments" role="group" aria-label="背景类型">
        {(['none', 'image'] as const).map((kind, i) => (
          <VectorButton
            type="button"
            key={kind}
            aria-pressed={kind === 'none' ? value.kind !== 'image' : value.kind === kind}
            disabled={busy}
            onClick={() => { if (value.kind !== 'color' || kind === 'image') change({ kind }); }}
          >
            {['关闭', '图片'][i]}
          </VectorButton>
        ))}
      </VectorCopy>
      {value.kind !== 'image' ? !hasPaperSettingsLink && (
        <VectorCopy as="p" className="appearance-hint">
          整页底板可在工作台设置 → 主题与纸面中调整。
        </VectorCopy>
      ) : (
        <>
          <div
            className="appearance-backdrop-preview"
            data-backdrop={value.kind}
            data-tone={value.tone}
            data-reading-enhancement={appearance.readingEnhancement.mode}
            style={backdropStyle(value)}
            aria-label="背景图片预览"
          >
            <div>
              <VectorCopy as="span">写作，从这里开始</VectorCopy>
              <VectorCopy as="strong">让思绪自由流动</VectorCopy>
              <VectorCopy as="span">背景柔和，文字依然清晰。</VectorCopy>
            </div>
          </div>
          {value.kind === 'image' && (
            <>
              <VectorCopy as="div" className="appearance-image-actions">
                <VectorButton type="button" className="appearance-upload" disabled={busy} onClick={choose}>
                  <ImagePlus size={16} />
                  {busy ? '正在选择或处理图片…' : value.image ? '更换本地图片' : '选择本地图片'}
                </VectorButton>
                {value.image && (
                  <VectorButton
                    type="button"
                    disabled={busy}
                    aria-label="移除背景图片"
                    title="移除图片"
                    onClick={() => change({ image: null, name: '' })}
                  >
                    <X size={16} />
                  </VectorButton>
                )}
              </VectorCopy>
              {value.name && (
                <VectorCopy as="p" className="appearance-image-name" title={value.name}>
                  {value.name}
                </VectorCopy>
              )}
              <div className="appearance-select-row">
                <VectorCopy as="label">
                  铺放
                  <VectorSelect
                    aria-label="图片铺放"
                    value={value.fit}
                    onChange={(event) => change({ fit: event.target.value as MarkdownBackdrop['fit'] })}
                  >
                    <option value="cover">填满</option>
                    <option value="contain">完整显示</option>
                    <option value="tile">平铺</option>
                  </VectorSelect>
                </VectorCopy>
                <VectorCopy as="label">
                  位置
                  <VectorSelect
                    aria-label="图片位置"
                    value={value.position}
                    onChange={(event) => change({ position: event.target.value as MarkdownBackdrop['position'] })}
                  >
                    {(['center', 'top', 'bottom', 'left', 'right'] as const).map((position, i) => (
                      <option key={position} value={position}>
                        {['居中', '顶部', '底部', '左侧', '右侧'][i]}
                      </option>
                    ))}
                  </VectorSelect>
                </VectorCopy>
              </div>
            </>
          )}
          <details className="appearance-advanced">
            <VectorCopy as="summary">更多调节</VectorCopy>
            {range('饱和度', 'saturation', 0, 200, '%')}
            {range('亮度', 'brightness', 30, 150, '%')}
            <VectorCopy as="label" className="appearance-tone">
              正文色调
              <VectorSelect
                aria-label="正文色调"
                value={value.tone}
                onChange={(event) => change({ tone: event.target.value as MarkdownBackdrop['tone'] })}
              >
                <option value="auto">跟随主题</option>
                <option value="light">浅色文字</option>
                <option value="dark">深色文字</option>
              </VectorSelect>
            </VectorCopy>
          </details>
        </>
      )}
      <BackdropPresets selected={value.kind === 'image' ? value.name : ''} busy={busy} choose={read} />
      <ReadingEnhancementControls value={appearance} change={changeEnhancement} changeGlass={changeGlass} />
      <input
        ref={input}
        type="file"
        className="appearance-file"
        aria-label="上传背景图片"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp,image/x-ms-bmp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void read(file);
        }}
      />
      {busy && (
        <VectorCopy as="p" role="status" className="appearance-hint">
          正在选择或处理背景图片…
        </VectorCopy>
      )}
      {error && (
        <VectorCopy as="p" role="alert" className="appearance-error">
          {error}
          <VectorButton type="button" onClick={() => {
            if (retry.current && typeof retry.current !== 'function') choose();
            else if (retry.current) void read(retry.current);
          }}>
            重新选择
          </VectorButton>
        </VectorCopy>
      )}
      <VectorCopy as="p" className="appearance-hint">
        应用于本机 Markdown 文档，不写入正文或导出。
      </VectorCopy>
    </VectorCopy>
  );
}
