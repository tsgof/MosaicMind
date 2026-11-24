import { VectorPaintInput } from '../../ui/VectorPaintInput';
import { VectorSelect } from '../../ui/VectorSelect';
import { VectorCopy } from '../../ui/VectorCopy';
import type { MarkdownReadingPlate } from '../markdownReadingPlate';

export function ReadingPlateControls({
  value,
  change,
}: {
  value: MarkdownReadingPlate;
  change(patch: Partial<Omit<MarkdownReadingPlate, 'tone'> & { tone: 'auto' | 'light' | 'dark' }>): void;
}) {
  return (
    <div className="appearance-reading-plate">
      <VectorCopy as="label" className="appearance-tone">
        文字衬底色调
        <VectorSelect
          aria-label="底板色调"
          value={value.tone === 'off' ? 'auto' : value.tone}
          onChange={(event) => change({ tone: event.target.value as 'auto' | 'light' | 'dark' })}
        >
          <option value="auto">跟随主题</option>
          <option value="light">浅色</option>
          <option value="dark">深色</option>
        </VectorSelect>
      </VectorCopy>
      <label className="appearance-range">
        <VectorCopy as="span">
          文字衬底不透明度<output>{value.opacity}%</output>
        </VectorCopy>
        <VectorPaintInput
          type="range"
          aria-label="底板不透明度"
          min={0}
          max={100}
          value={value.opacity}
          onChange={(event) => change({ opacity: Number(event.target.value) })}
        />
      </label>
      <VectorCopy as="p" className="appearance-hint">
        只衬正文，四周图片保持清晰。数值越高，底板越实。
      </VectorCopy>
    </div>
  );
}
