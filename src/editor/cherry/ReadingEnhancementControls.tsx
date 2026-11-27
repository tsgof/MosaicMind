import { VectorPaintInput } from '../../ui/VectorPaintInput';
import { VectorSelect } from '../../ui/VectorSelect';
import { VectorCopy } from '../../ui/VectorCopy';
import type { MarkdownAppearance } from '../markdownSettings';
import type { z } from 'zod';
import type { adjustableEnhancementPatchSchema } from '../../application/markdownReadingEnhancementV5';
import { adjustableGrainKernelSchema, grainKernelSizes } from '../markdownReadingEnhancement';
import { ReadingPlateControls } from './ReadingPlateControls';
import { TextHaloControls } from './TextHaloControls';
import { GlassClarityControls } from './GlassClarityControls';

export function ReadingEnhancementControls({
  value,
  change,
  changeGlass,
}: {
  value: MarkdownAppearance;
  change(patch: z.infer<typeof adjustableEnhancementPatchSchema>): void;
  changeGlass(value: number): void;
}) {
  const { readingEnhancement: effect, readingPlate: plate, textHalo: halo } = value;
  const range = (label: string, val: number, max: number, unit: string, set: (n: number) => void, min = 0) => (
    <label className="appearance-range">
      <VectorCopy as="span">
        {label}
        <output>
          {val}
          {unit}
        </output>
      </VectorCopy>
      <VectorPaintInput
        type="range"
        aria-label={label}
        min={min}
        max={max}
        value={val}
        onChange={(e) => set(Number(e.target.value))}
      />
    </label>
  );
  return (
    <VectorCopy as="div" className="appearance-reading-enhancement">
      <VectorCopy as="label" className="appearance-tone">
        阅读增强
        <VectorSelect
          aria-label="阅读增强"
          value={effect.mode}
          onChange={(e) => change({ kind: 'mode', mode: e.target.value as typeof effect.mode })}
        >
          <option value="off">关闭</option>
          <option value="glass">自适应柔光玻璃（推荐）</option>
          <optgroup label="更多效果">
          <option value="grain">细砂玻璃</option>
          <option value="blur">文字附近背景模糊</option>
          <option value="plate">文字衬底</option>
          <option value="halo">文字柔光</option>
          </optgroup>
        </VectorSelect>
      </VectorCopy>
      {effect.mode === 'glass' && <><GlassClarityControls value={value.glassClarity} hasImage={value.backdrop.kind === 'image' && !!value.backdrop.image} change={changeGlass} /><VectorCopy as="p" className="appearance-hint">
        {value.backdrop.kind === 'image' && value.backdrop.image
          ? '自动适配正文区域的环境色、明暗与细节，正文和插图保持清晰。图片仅在本机处理。'
          : '当前无背景图片，使用可读底板；选择图片后自动适配。'}
      </VectorCopy></>}
      {effect.mode === 'grain' && (value.backdrop.kind === 'image' && value.backdrop.image
        ? <label className="appearance-range">
            <span>颗粒大小<output>{value.grainKernel} × {value.grainKernel}</output></span>
            <VectorPaintInput type="range" aria-label="颗粒大小" aria-valuetext={`${value.grainKernel} × ${value.grainKernel}`}
              min={grainKernelSizes[0]} max={grainKernelSizes.at(-1)} step={2} value={value.grainKernel}
              onChange={event => {
                const kernel = adjustableGrainKernelSchema.safeParse(event.currentTarget.valueAsNumber);
                if (kernel.success) change({ kind: 'grain', kernel: kernel.data });
              }} />
          </label>
        : <VectorCopy as="p" className="appearance-hint">无背景图片，使用可读底板。</VectorCopy>)}
      {effect.mode === 'blur' && (
        <>
          {range('模糊强度', effect.blur.strength, 32, 'px', (strength) =>
            change({ kind: 'blur', values: { strength } }),
          )}
          {range('扩散范围', effect.blur.spread, 48, 'px', (spread) => change({ kind: 'blur', values: { spread } }))}
          <VectorCopy as="p" className="appearance-hint">
            {value.backdrop.kind === 'image' && value.backdrop.image
              ? '仅模糊可见文字附近的背景图片，文字和插图保持清晰。'
              : '选择背景图片后生效'}
          </VectorCopy>
        </>
      )}
      {effect.mode === 'plate' && (
        <ReadingPlateControls value={plate} change={(values) => change({ kind: 'plate', values })} />
      )}
      {effect.mode === 'halo' && (
        <TextHaloControls value={halo} change={(values) => change({ kind: 'halo', values })} />
      )}
      {effect.migrated && (
        <details className="appearance-advanced">
          <VectorCopy as="summary">旧背景设置已兼容保留</VectorCopy>
          <VectorCopy as="p" className="appearance-hint">
            已按底板、柔光、图片模糊的优先级映射。旧全局模糊 {value.backdrop.blur}px、遮罩 {value.backdrop.tint}%
            仅保留参数，不再绘制。切换模式保留各自参数。
          </VectorCopy>
        </details>
      )}
    </VectorCopy>
  );
}
