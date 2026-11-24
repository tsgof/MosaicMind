import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Check } from 'lucide-react';
import { useStore } from 'zustand';
import { VectorButton } from '../ui/VectorButton';
import { VectorPaintInput } from '../ui/VectorPaintInput';
import { markdownSettings } from '../editor/markdownSettings';
import { editorPlatePresets, resolveEditorPlate, editorPlateRatio, type EditorPlate } from '../editor/markdownEditorPlate';
import { changeEditorPlate, readEditorPlate } from '../application/markdownEditorPlateTool';
import type { ThemePreference } from '../useTheme';
import { editorPlateTokens } from '../editor/cherry/editorPlateCss';

const plateColorSettleMs = 180;
const choices: ReadonlyArray<{ label: string; value: EditorPlate }> = [
  ...(Object.keys(editorPlatePresets) as (keyof typeof editorPlatePresets)[]).map(preset => ({ label: editorPlatePresets[preset][0], value: { mode: 'preset' as const, preset } })),
];
function PlateSample({ plate, textColor, compact = false }: { plate: EditorPlate; textColor?: string | null; compact?: boolean }) {
  const style = { ...editorPlateTokens(resolveEditorPlate(plate)), ...(textColor ? { '--editor-plate-override': textColor } : {}) } as CSSProperties;
  return <span className={`editor-plate-sample${compact ? ' editor-plate-sample-compact' : ''}`} style={style} aria-hidden="true">
    <strong>写作手记</strong><span>今天的想法，从这一行开始。</span>
    {!compact && <span>明天再读一遍，留下最重要的一句。</span>}
    <span><span className="editor-plate-sample-link">参考链接</span> <code>Markdown</code></span>
  </span>;
}

export function EditorAppearanceSettings({ preference, setPreference, settings = markdownSettings }: { preference: ThemePreference; setPreference(theme: ThemePreference): void; settings?: typeof markdownSettings }) {
  const state = useStore(settings);
  const selection = readEditorPlate(settings);
  const resolved = resolveEditorPlate(selection);
  // A native color input can emit a stream while its picker is open. Keep the
  // swatch responsive locally, then apply one plate change after it settles.
  const [candidate, setCandidate] = useState<string | null>(null);
  const pending = useRef<{ color: string; timer: number } | null>(null);
  const take = useCallback(() => {
    const next = pending.current;
    if (next) window.clearTimeout(next.timer);
    pending.current = null;
    return next;
  }, []);
  const commit = useCallback(() => {
    const next = take();
    if (next) void changeEditorPlate(settings, { mode: 'custom', color: next.color });
  }, [settings, take]);
  useEffect(() => {
    const unsubscribe = settings.subscribe((next, previous) => {
      const before = JSON.stringify([previous.value.editorPlate, previous.value.backdrop.kind, previous.value.backdrop.color, previous.value.readingPreset?.kind ?? null]);
      const after = JSON.stringify([next.value.editorPlate, next.value.backdrop.kind, next.value.backdrop.color, next.value.readingPreset?.kind ?? null]);
      if (before !== after) { take(); setCandidate(null); }
    });
    return () => { unsubscribe(); commit(); };
  }, [settings, take, commit]);
  const committed = resolved?.background ?? '#f6f2e9';
  const choose = (color: string) => {
    if (pending.current?.color === color) return;
    take();
    const unchanged = selection.mode === 'custom' && color === committed;
    setCandidate(unchanged ? null : color);
    if (!unchanged) pending.current = { color, timer: window.setTimeout(commit, plateColorSettleMs) };
  };
  return <section className="editor-plate-controls" aria-labelledby="editor-appearance-heading">
    <h3 id="editor-appearance-heading">主题与纸面</h3>
    <h4>应用主题</h4>
    <div className="appearance-segments" role="group" aria-label="应用主题">
      {(['light', 'dark', 'system'] as const).map((theme, i) => <VectorButton type="button" key={theme} aria-pressed={preference === theme} onClick={() => setPreference(theme)}>{['浅色', '深色', '跟随系统'][i]}</VectorButton>)}
    </div>
    <h4 id="editor-plate-heading">整页底板</h4>
    <p>应用于所有 Markdown 文档的编辑与预览，不更改正文或导出。</p>
    <div className="editor-plate-current">
      <strong>{state.value.backdrop.kind !== 'none' || ['glass', 'plate'].includes(state.value.readingEnhancement.mode) ? '底板预览（不含图片与阅读材质）' : '当前纸面'}</strong>
      <PlateSample plate={selection} textColor={state.value.textColor} />
    </div>
    <VectorButton type="button" className="editor-plate-auto" aria-pressed={selection.mode === 'auto'} disabled={state.status === 'loading'}
      onClick={() => void changeEditorPlate(settings, { mode: 'auto' })}>
      <span className="editor-plate-auto-sample" aria-hidden="true">Aa</span>跟随主题{selection.mode === 'auto' && <Check size={13} aria-hidden="true" />}
    </VectorButton>
    {state.value.readingPreset && <p>切换底板会退出实色阅读预设，并恢复快照中的背景（含图片）、正文颜色、字号、宽度和阅读增强。</p>}
    <div className="editor-plate-grid" role="group" aria-labelledby="editor-plate-heading">
      {choices.map(({ label, value }) => {
        const active = value.mode === 'preset' && selection.mode === 'preset' && selection.preset === value.preset;
        return <VectorButton type="button" key={label} className="editor-plate-option" aria-label={label} aria-pressed={active} disabled={state.status === 'loading'} onClick={() => void changeEditorPlate(settings, value)}>
          <PlateSample plate={value} compact /><span className="editor-plate-option-label">{label}{active && <Check size={13} aria-hidden="true" />}</span>
        </VectorButton>;
      })}
    </div>
    <label className="editor-plate-custom">自定义底色<VectorPaintInput type="color" disabled={state.status === 'loading'} value={candidate ?? resolved?.background ?? '#f6f2e9'}
      onInput={event => choose(event.currentTarget.value)} onChange={event => choose(event.currentTarget.value)} />
      {(candidate ?? (selection.mode === 'custom' ? selection.color : null))?.toUpperCase()}</label>
    <details className="appearance-advanced"><summary>默认正文颜色</summary>
      <label className="editor-plate-custom">默认正文颜色<VectorPaintInput type="color" value={state.value.textColor ?? resolved?.text ?? '#263547'}
        disabled={state.status === 'loading'} onChange={event => void state.change({ textColor: event.target.value })} /></label>
      <VectorButton type="button" disabled={!state.value.textColor || state.status === 'loading'} onClick={() => void state.change({ textColor: null })}>恢复自动文字颜色</VectorButton>
    </details>
    {resolved && <p>纯色底板默认正文对比度 {editorPlateRatio(resolved.text, resolved.background).toFixed(2)}:1</p>}
  </section>;
}
