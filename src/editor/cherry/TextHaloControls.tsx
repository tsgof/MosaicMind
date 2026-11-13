import { VectorPaintInput } from '../../ui/VectorPaintInput';
import { VectorSelect } from '../../ui/VectorSelect';
import { VectorCopy } from '../../ui/VectorCopy';
import type { MarkdownTextHalo } from '../markdownTextHalo';

export function TextHaloControls({
  value,
  change,
}: {
  value: MarkdownTextHalo;
  change(patch: Partial<Omit<MarkdownTextHalo, 'tone'> & { tone: 'auto' | 'light' | 'dark' }>): void;
}) {
  return (
    <div className="appearance-text-halo">
      <VectorCopy as="label" className="appearance-tone">
        柔光色调
        <VectorSelect
          aria-label="柔光色调"
          value={value.tone === 'off' ? 'auto' : value.tone}
          onChange={(event) => change({ tone: event.target.value as 'auto' | 'light' | 'dark' })}
        >
          <option value="auto">跟随正文色调与主题</option>
          <option value="light">浅色柔光</option>
          <option value="dark">深色柔光</option>
        </VectorSelect>
      </VectorCopy>
      <label className="appearance-range">
        <VectorCopy as="span">
          柔光范围<output>{value.radius}px</output>
        </VectorCopy>
        <VectorPaintInput
          type="range"
          aria-label="柔光范围"
          min={1}
          max={20}
          value={value.radius}
          onChange={(event) => change({ radius: Number(event.target.value) })}
        />
      </label>
      <label className="appearance-range">
        <VectorCopy as="span">
          柔光浓度<output>{value.opacity}%</output>
        </VectorCopy>
        <VectorPaintInput
          type="range"
          aria-label="柔光浓度"
          min={0}
          max={100}
          value={value.opacity}
          onChange={(event) => change({ opacity: Number(event.target.value) })}
        />
      </label>
      <VectorCopy as="p" className="appearance-hint">
        这是字形外围衬色的柔光，与背景图片模糊不同；文字本身保持锐利。浓度为 0 时完全停用阴影。
      </VectorCopy>
    </div>
  );
}
