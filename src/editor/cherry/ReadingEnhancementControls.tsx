import { VectorPaintInput } from '../../ui/VectorPaintInput';
import { VectorSelect } from '../../ui/VectorSelect';
import { VectorCopy } from '../../ui/VectorCopy';
import type { MarkdownAppearance } from '../markdownSettings';
import type { z } from 'zod';
import type { enhancementPatchSchema } from '../../application/markdownReadingEnhancementTool';
import { ReadingPlateControls } from './ReadingPlateControls';
import { TextHaloControls } from './TextHaloControls';

export function ReadingEnhancementControls({
  value,
  change,
}: {
  value: MarkdownAppearance;
  change(patch: z.infer<typeof enhancementPatchSchema>): void;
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
          <option value="blur">文字附近背景模糊</option>
          <option value="plate">半透明底板</option>
          <option value="halo">文字柔光</option>
        </VectorSelect>
      </VectorCopy>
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
