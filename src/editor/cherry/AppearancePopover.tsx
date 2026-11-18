import { applyReadingPreset, restoreReadingPreset } from '../../application/markdownReadingPresetTool';
import { ImageThemeControls } from '../../theme/ImageThemeControls';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorButton } from '../../ui/VectorButton';
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from 'zustand';
import { ChevronDown, Palette, X } from 'lucide-react';
import { appearanceBackdropImageBudget, type markdownSettings } from '../markdownSettings';
import type { MarkdownFormatAction } from '../markdownFormatting';
import { ColorPalette } from './ColorPalette';
import { BackdropControls } from './BackdropControls';
import { changeAdaptiveEnhancement } from '../../application/markdownReadingEnhancementV3';
import { changeGlassClarity } from '../../application/markdownGlassClarityTool';
import './appearance.css';
import './readingPlate.css';
import './textHalo.css';

export function AppearancePopover({
  settings,
  disabled,
  hasSelection,
  run,
}: {
  settings: typeof markdownSettings;
  disabled: boolean;
  hasSelection: boolean;
  run(action: MarkdownFormatAction): void;
}) {
  const [open, setOpen] = useState(false),
    [tab, setTab] = useState<'text' | 'background'>('text');
  const [position, setPosition] = useState<CSSProperties>({});
  const trigger = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const id = useId(),
    value = useStore(settings, (state) => state.value),
    status = useStore(settings, (state) => state.status);
  const error = useStore(settings, (state) => state.error);
  const close = (focus: boolean) => {
    setOpen(false);
    if (focus) trigger.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const height = Math.min(720, Math.max(below, above), window.innerHeight - 24);
      setPosition({
        left: Math.max(12, Math.min(rect.left, window.innerWidth - 360)),
        top: below >= Math.min(420, height) ? rect.bottom + 6 : Math.max(12, rect.top - height - 6),
        maxHeight: height,
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.focus();
    const pointer = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node))
        setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
    };
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', pointer);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <VectorCopy as="div" className="markdown-tool-group">
      <VectorButton
        ref={trigger}
        type="button"
        aria-label="文字颜色"
        title="文字与背景"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((value) => !value)}
      >
        <Palette size={16} />
        <ChevronDown size={10} />
      </VectorButton>
      {open &&
        createPortal(
          <VectorCopy
            as="div"
            ref={panel}
            id={id}
            role="dialog"
            aria-label="文字与背景"
            className="appearance-popover"
            style={position}
            onKeyDown={(event) => {
              if (event.key === 'Tab') {
                const items = Array.from(
                  panel.current?.querySelectorAll<HTMLElement>(
                    'button:not(:disabled),input:not(:disabled):not([type="file"]),select,summary,[tabindex="0"]',
                  ) ?? [],
                ).filter((node) => node.tabIndex >= 0 && node.getClientRects().length);
                const target = event.target as HTMLElement;
                if (event.shiftKey && target === items[0]) {
                  event.preventDefault();
                  items.at(-1)?.focus();
                } else if (!event.shiftKey && target === items.at(-1)) {
                  event.preventDefault();
                  items[0]?.focus();
                }
              }
            }}
          >
            <div className="appearance-header">
              <VectorCopy as="div" role="tablist" aria-label="外观选项">
                {(['text', 'background'] as const).map((item, i) => (
                  <VectorButton
                    type="button"
                    key={item}
                    id={id + item}
                    role="tab"
                    aria-selected={tab === item}
                    aria-controls={id + 'content'}
                    tabIndex={tab === item ? 0 : -1}
                    onClick={() => setTab(item)}
                    onKeyDown={(event) => {
                      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
                        event.preventDefault();
                        const next =
                          event.key === 'Home'
                            ? 'text'
                            : event.key === 'End'
                              ? 'background'
                              : tab === 'text'
                                ? 'background'
                                : 'text';
                        setTab(next);
                        document.getElementById(id + next)?.focus();
                      }
                    }}
                  >
                    {['文字', '背景'][i]}
                  </VectorButton>
                ))}
              </VectorCopy>
              <VectorButton
                type="button"
                aria-label="关闭文字与背景"
                className="appearance-close"
                onClick={() => close(true)}
              >
                <X size={16} />
              </VectorButton>
            </div>
            <VectorCopy
              as="div"
              role="tabpanel"
              id={id + 'content'}
              aria-labelledby={id + tab}
              className="appearance-content"
            >
              {tab === 'text' ? (
                <>
                  <VectorCopy as="p" className="appearance-hint">
                    {hasSelection
                      ? '作用于所选文字 · 修改正文，可撤销'
                      : '默认正文颜色 · 所有 Markdown 文档 · 本机保存'}
                  </VectorCopy>
                  {disabled && (
                    <VectorCopy as="p" className="appearance-hint">
                      当前为只读或预览，背景仍可调整。
                    </VectorCopy>
                  )}
                  <ColorPalette
                    recent={value.recentColors}
                    current={hasSelection ? undefined : (value.textColor ?? undefined)}
                    disabled={disabled}
                    reset={() => {
                      setOpen(false);
                      run({ kind: 'color', color: 'default' });
                    }}
                    choose={(color, named) => {
                      void settings.getState().change({
                        recentColors: [
                          color,
                          ...settings.getState().value.recentColors.filter((item) => item !== color),
                        ].slice(0, 8),
                      });
                      setOpen(false);
                      run(named ? { kind: 'color', color: named } : { kind: 'customColor', color });
                    }}
                  />
                </>
              ) : (
                <>
                <fieldset className="reading-presets" disabled={status === 'loading'}>
                  <legend>实色阅读预设</legend>
                  <VectorButton type="button" onClick={() => void applyReadingPreset(settings, 'light')}>浅色实色</VectorButton>
                  <VectorButton type="button" onClick={() => void applyReadingPreset(settings, 'dark')}>深色实色</VectorButton>
                  {value.readingPreset && <VectorButton type="button" onClick={() => void restoreReadingPreset(settings)}>恢复原设置</VectorButton>}
                </fieldset>
                <ImageThemeControls settings={settings} />
                <BackdropControls
                  value={value.backdrop}
                  appearance={value}
                  imageBudget={() => appearanceBackdropImageBudget(settings.getState().value)}
                  changeGlass={clarity => { void changeGlassClarity(settings, clarity); }}
                  changeEnhancement={(patch) => {
                    void changeAdaptiveEnhancement(settings, patch);
                  }}
                  change={(patch) => {
                    void settings.getState().change({ backdrop: { ...settings.getState().value.backdrop, ...patch } });
                  }}
                />
                </>
              )}
            </VectorCopy>
            <VectorCopy as="div" className="appearance-footer" role="status">
              {status === 'saving'
                ? '正在保存…'
                : status === 'saved'
                  ? '外观已保存 · 本机'
                  : status === 'loading'
                    ? '正在读取设置…'
                    : '保存失败，当前效果已保留'}
            </VectorCopy>
            {error && (
              <VectorCopy as="p" className="appearance-error" role="alert">
                {error}
                <VectorButton type="button" onClick={() => void settings.getState().retry()}>
                  重试保存
                </VectorButton>
              </VectorCopy>
            )}
          </VectorCopy>,
          document.body,
        )}
    </VectorCopy>
  );
}
