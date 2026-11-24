import { resolveEditorPlate } from '../markdownEditorPlate';
import type { MarkdownAppearance } from '../markdownSettings';
import './editorPlate.css';

export function editorPlateTokens(plate: ReturnType<typeof resolveEditorPlate>) {
  return plate ? {
    '--editor-plate-bg': plate.background,
    '--editor-plate-text': plate.text,
    '--editor-plate-accent': plate.accent,
    '--editor-plate-muted': plate.muted,
  } : {};
}

let lastKey = '', lastStyle: Record<string, string> = {};
export function editorPlateCss({ editorPlate, backdrop, textColor }: MarkdownAppearance) {
  const key = JSON.stringify([editorPlate, backdrop.kind, textColor]);
  if (lastKey !== key) {
    lastKey = key;
    lastStyle = {
      ...editorPlateTokens(backdrop.kind === 'color' ? null : resolveEditorPlate(editorPlate)),
      ...(textColor ? { '--editor-plate-override': textColor } : {}),
    };
  }
  return lastStyle;
}
