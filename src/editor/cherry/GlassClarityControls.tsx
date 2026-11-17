import { VectorPaintInput } from '../../ui/VectorPaintInput';
import { VectorButton } from '../../ui/VectorButton';
import { automaticGlassClarity } from '../markdownGlassClarity';

export function GlassClarityControls({ value, hasImage, change }: { value: number; hasImage: boolean; change(value: number): void }) {
  return <div>
    <label className="appearance-range">
      <span>玻璃清晰度<output>{value === automaticGlassClarity ? '自动' : `${value}%`}</output></span>
      <VectorPaintInput type="range" aria-label="玻璃清晰度" aria-valuetext={value === automaticGlassClarity ? '50，自动基准' : `${value}%，${value < 50 ? '更柔和' : '更清晰'}`}
        min={0} max={100} step={1} value={value} disabled={!hasImage} onChange={event => change(Number(event.target.value))} />
    </label>
    <p className="appearance-hint">更柔和 ← → 更清晰；正文和插图不受影响。</p>
    {value !== automaticGlassClarity && <VectorButton type="button" onClick={() => change(automaticGlassClarity)}>恢复自动清晰度</VectorButton>}
  </div>;
}
