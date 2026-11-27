import { WorkbenchSettingsNavigation } from '../../workbench/workbenchSettingsNavigation';
import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/react';
import { useContext, useEffect, useLayoutEffect, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { applyReadingPreset, restoreReadingPreset } from '../../application/markdownReadingPresetTool';
import { changeAdjustableEnhancement } from '../../application/markdownReadingEnhancementV5';
import { changeGlassClarity } from '../../application/markdownGlassClarityTool';
import { ImageThemeControls } from '../../theme/ImageThemeControls';
import { VectorButton } from '../../ui/VectorButton';
import { useStore } from 'zustand';
import { appearanceBackdropImageBudget, type markdownSettings } from '../markdownSettings';
import { BackdropControls } from './BackdropControls';
import './appearance.css';
import './readingPlate.css';
import './textHalo.css';

export function AppearancePopover({ settings, anchor, close, children }: {
  settings: typeof markdownSettings; anchor: RefObject<HTMLButtonElement | null>; close(): void; children: ReactNode;
}) {
  const openWorkbenchSettings = useContext(WorkbenchSettingsNavigation);
  const { refs, floatingStyles } = useFloating({ open: true, strategy: 'fixed', placement: 'bottom-start', whileElementsMounted: autoUpdate,
    middleware: [offset(4), flip(), shift({ padding: 8 }), size({ padding: 8, apply: ({ availableHeight, elements }) => {
      elements.floating.style.maxHeight = `${Math.max(0, availableHeight)}px`;
    } })] });
  useLayoutEffect(() => { refs.setReference(anchor.current); }, [refs, anchor]);
  useEffect(() => { refs.floating.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true }); }, [refs]);
  useEffect(() => {
    const doc = anchor.current?.ownerDocument;
    const pointer = (event: PointerEvent) => {
      if (!refs.floating.current?.contains(event.target as Node) && !anchor.current?.contains(event.target as Node)) close();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault(); event.stopPropagation(); close(); anchor.current?.focus();
    };
    doc?.addEventListener('pointerdown', pointer);
    doc?.addEventListener('keydown', key, true);
    return () => { doc?.removeEventListener('pointerdown', pointer); doc?.removeEventListener('keydown', key, true); };
  }, [anchor, close, refs]);
  const value = useStore(settings, state => state.value);
  const status = useStore(settings, state => state.status);
  return createPortal(<div ref={refs.setFloating} className="appearance-content markdown-page-appearance" role="group" aria-label="页面图片与阅读增强" style={floatingStyles}>
    <ImageThemeControls settings={settings} />
    {openWorkbenchSettings && <VectorButton type="button" className="page-paper-settings-link" onClick={() => {
      close(); anchor.current?.focus(); openWorkbenchSettings();
    }}>整页底板 → 主题与纸面</VectorButton>}
    <BackdropControls hasPaperSettingsLink={!!openWorkbenchSettings} value={value.backdrop} appearance={value}
      imageBudget={() => appearanceBackdropImageBudget(settings.getState().value)}
      changeGlass={clarity => { void changeGlassClarity(settings, clarity); }}
      changeEnhancement={patch => { void changeAdjustableEnhancement(settings, patch); }}
      change={patch => {
        const state = settings.getState(), old = state.value.backdrop;
        void state.change({ backdrop: { ...old, ...patch },
          ...(old.kind === 'color' && patch.kind && patch.kind !== 'color' && !state.value.readingPreset
            ? { editorPlate: { mode: 'custom', color: old.color } } : {}) });
      }} />
    <details className="appearance-advanced"><summary>实色阅读预设</summary>
      <fieldset className="reading-presets" aria-label="实色阅读预设" disabled={status === 'loading'}>
        <VectorButton type="button" onClick={() => void applyReadingPreset(settings, 'light')}>浅色实色</VectorButton>
        <VectorButton type="button" onClick={() => void applyReadingPreset(settings, 'dark')}>深色实色</VectorButton>
        {value.readingPreset && <VectorButton type="button" onClick={() => void restoreReadingPreset(settings)}>恢复原设置</VectorButton>}
      </fieldset>
    </details>
    <details className="appearance-advanced"><summary>更多编辑选项</summary>{children}</details>
    <details className="appearance-advanced"><summary>图片与保存说明</summary><p>外观仅保存在本机。图片会压缩，动图使用静态帧。</p></details>
  </div>, document.body);
}
