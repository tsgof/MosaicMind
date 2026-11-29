import { VectorButton } from '../../ui/VectorButton';

const assetRoot = `${import.meta.env.BASE_URL}backdrops/seven-fairies/`;
const presets = Array.from({ length: 10 }, (_, index) => {
  const id = String(index + 1).padStart(2, '0');
  return { name: `七仙女 ${id}`, image: `${assetRoot}${id}.webp`, thumbnail: `${assetRoot}${id}-thumb.webp` };
});

export function BackdropPresets({ selected, busy, choose }: {
  selected: string;
  busy: boolean;
  choose(load: (signal: AbortSignal) => Promise<File>): void;
}) {
  return (
    <details className="appearance-presets">
      <summary>预设图片 · 七仙女</summary>
      <div className="appearance-preset-grid" role="group" aria-label="七仙女背景预设">
        {presets.map(preset => (
          <VectorButton
            key={preset.name}
            type="button"
            title={preset.name}
            aria-label={preset.name}
            aria-pressed={selected === preset.name}
            disabled={busy}
            onClick={() => choose(async signal => {
              const response = await fetch(preset.image, { signal });
              if (!response.ok) throw new Error(`无法加载「${preset.name}」，请重试。`);
              return new File([await response.blob()], preset.name, { type: 'image/webp' });
            })}
          >
            <img src={preset.thumbnail} alt="" width={240} height={150} loading="lazy" draggable={false} />
          </VectorButton>
        ))}
      </div>
    </details>
  );
}
