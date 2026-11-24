export class BubbleColor {
  constructor(host: HTMLElement, locale: Record<'colorPickerText' | 'colorPickerBackground' | 'colorPickerClear' | 'colorPickerRecentColors' | 'colorPickerPresetColors', string>,
    recent: () => string[], apply: (paint: { layer: 'clear' } | { layer: 'text' | 'background'; color: string }) => boolean);
  readonly dom: HTMLDivElement;
  show(): void;
  dispose(): void;
  nudge(part: 'hue' | 'saturation', key: string): void;
  commit(): void;
}
