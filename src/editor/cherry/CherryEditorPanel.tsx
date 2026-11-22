import { ImageThemeForeground } from '../../theme/ImageThemeForeground';
import './markdownScrollbars.css';
import { VectorBox } from '../../ui/VectorBox';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorButton } from '../../ui/VectorButton';
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { redo,undo } from '@codemirror/commands';
import { Redo2,Undo2 } from 'lucide-react';
import { focusMarkdownInput } from '../nativeMarkdownInput';
import { pendingDocumentComposition } from '../pendingDocumentEdits';
import { MarkdownReadingSearch } from '../MarkdownReadingSearch';
import { CherryPreviewPane } from './CherryPreviewPane';
import { MarkdownSelectionToolbar } from './MarkdownSelectionToolbar';
import { MarkdownParagraphHandle } from './MarkdownParagraphHandle';
import { MarkdownWritingAssist } from './MarkdownWritingAssist';
import { useMarkdownTypewriter } from './useMarkdownTypewriter';
import { useMarkdownLineFocus } from './useMarkdownLineFocus';
import { MarkdownEditorSettings } from './MarkdownEditorSettings';
import { useCompactWritingHeader } from './useCompactWritingHeader';
import { MarkdownWritingToolbar, type WritingToolbarHandle } from './MarkdownWritingToolbar';
import type { WritingEntry } from './writingFormats';
import { MarkdownToolbar } from './MarkdownToolbar';
import { MarkdownRichCopyButton } from './MarkdownRichCopyButton';
import { AppearancePopover } from './AppearancePopover';
import { MarkdownDisplayModes, MarkdownSplitHandle } from './MarkdownDisplayModes';
import { editorFonts } from '../markdownSettings';
import { backdropStyle } from '../markdownBackdrop';
import { readingPlateStyle } from '../markdownReadingPlate';
import { textHaloStyle } from '../markdownTextHalo';
import { LocalBackgroundBlur } from './LocalBackgroundBlur';
import { AdaptiveGlass } from './AdaptiveGlass';
import { MarkdownTableEditor } from './MarkdownTableEditor';
import { MarkdownImageEditor } from './MarkdownImageEditor';
import { useRichPasteSwitch } from './useRichPasteSwitch';
import { RichPasteBubble } from './RichPasteBubble';
import { useTableSizePicker } from './useTableSizePicker';
import './markdownToc.css';
import { QuickNavigation } from './QuickNavigation';
import type { useCherryController } from './useCherryController';

const compositionBlockedControls = '.editor-toolbar,.markdown-format-toolbar,.markdown-settings,.markdown-outline,.markdown-editor-footer,.appearance-popover,.quick-navigation,.quick-navigation-card,.markdown-split-handle,.preview-object-action,.preview-code-actions,.preview-link-actions,.preview-image-edit,.preview-table-edit,.preview-mermaid-actions,.preview-task-checkbox,.preview-list-text,.preview-formula-trigger,.formula-utils-bubble-container,.markdown-mobile-preview-toggle,.cherry-writing-assist,.markdown-paragraph-layer button';

export type CherryEditorPanelModel = ReturnType<typeof useCherryController>;
export function CherryEditorPanel(model: CherryEditorPanelModel) {
const { panel, displayAppearance, composing, view, plainPaste, settingsOpen, outlineOpen, helpOpen, setSettingsOpen, setOutlineOpen, setHelpOpen, find, canEdit, setNotice, disabled, receiveFiles, store, notice, context, compatibleInput, mode, depth, tableOpen, openTable, imageOpen, openImage, changeMode, settings, selectionStats, run, tablePatch, setTableOpen, setImageOpen, appearance, settingsError, parent, pane, analysis }=model;
const { writingPrototype } = model;
useMarkdownTypewriter({ ...model, enabled: appearance.typewriter });
useMarkdownLineFocus({ ...model, enabled: appearance.focusWritingLine });
const composingInEditor = () => composing.current || view.current?.compositionStarted || pendingDocumentComposition(store.getState().session);
const pasteSwitch = useRichPasteSwitch(model);
const tableSize = useTableSizePicker(model);
const settingsTrigger = useRef<HTMLButtonElement>(null);
const restoreOutlineFocus = useRef(false);
const closeOutline = () => { restoreOutlineFocus.current = true; setOutlineOpen(false); };
useLayoutEffect(() => {
  if (outlineOpen || !restoreOutlineFocus.current) return;
  restoreOutlineFocus.current = false;
  const triggers = panel.current?.querySelectorAll<HTMLButtonElement>('.quick-navigation-outline-toggle, .quick-navigation-entry');
  const trigger = [...(triggers ?? [])].find(button => button.matches('.quick-navigation-outline-toggle') && button.getClientRects().length)
    ?? [...(triggers ?? [])].find(button => button.getClientRects().length) ?? settingsTrigger.current;
  trigger?.focus({ preventScroll: true });
}, [outlineOpen, panel]);
const writingRef = useRef<WritingToolbarHandle>(null);
const openWritingEntry = useCallback((entry: WritingEntry) => writingRef.current?.openEntry(entry), []);
const [initialChart, setInitialChart] = useState(false);
const compact = useCompactWritingHeader(panel, writingPrototype);
const resources = () => {
  if (canEdit.current && !composing.current && !view.current?.compositionStarted) {
    const tasks = store.getState().resourceTasks.getState();
    if (tasks.phase === 'idle') void tasks.choose(); else tasks.show();
  }
};
const writingTools = writingPrototype ? <MarkdownWritingToolbar key="writing-tools" ref={writingRef} model={model} resources={resources} openTableSize={tableSize.open} openChart={(offset, version) => {
  if (tableOpen !== null) { setNotice('请先完成或关闭当前表格编辑。'); return; }
  openTable(offset, version); setInitialChart(true);
}} /> : null;
return <section ref={panel} data-writing-prototype={writingPrototype || undefined} data-compact-writing={compact || undefined} className="editor-panel markdown-panel cherry-markdown-panel" data-editor="cherry" aria-label="Markdown 源码编辑器"
    style={{ '--markdown-width': `${displayAppearance.width}px`, '--markdown-font': editorFonts[displayAppearance.font], '--markdown-size': `${displayAppearance.fontSize}px`, '--markdown-split': `${displayAppearance.split}%` } as CSSProperties}
    onMouseDownCapture={event => {
      if (composingInEditor() && (event.target as HTMLElement).closest(compositionBlockedControls)) event.preventDefault();
    }}
    onClickCapture={event => {
      if (composingInEditor() && (event.target as HTMLElement).closest(compositionBlockedControls)) { event.preventDefault(); event.stopPropagation(); }
    }}
    onKeyDownCapture={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229 || composing.current || view.current?.compositionStarted || (event.target as HTMLElement).closest('dialog,[role="dialog"]')) return;
      if ((event.target as HTMLElement).closest('.preview-list-text-editor,.preview-code-body-input')) return;
      pasteSwitch.keyDown(event);
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement;
      const key = event.key.toLowerCase(), mod = event.ctrlKey || event.metaKey;
      if (key === 'v') plainPaste.current = mod && event.shiftKey;
      if (key === 'escape' && target.closest('.preview-link-actions:has([aria-expanded="true"]),.markdown-reading-find,.markdown-writing-menu:has([aria-expanded="true"])')) return;
      if (key === 'escape' && outlineOpen) { event.preventDefault(); event.stopPropagation(); closeOutline(); return; }
      if (key === 'escape' && (settingsOpen || helpOpen)) { event.preventDefault(); event.stopPropagation(); setSettingsOpen(false); setOutlineOpen(false); setHelpOpen(false); if (view.current) focusMarkdownInput(view.current); return; }
      if (mod && event.altKey && key === 'enter' && canEdit.current && target.closest('.markdown-source')) {
        event.preventDefault(); event.stopPropagation(); model.openObjectAtCaret(); return;
      }
      if (mod && !event.altKey && ['f', 'h'].includes(key)) { event.preventDefault(); event.stopPropagation(); find(key === 'h', !!target.closest('.markdown-find')); }
      else if (mod && event.shiftKey && (key === '?' || key === '/')) { event.preventDefault(); event.stopPropagation(); setHelpOpen(value => !value); }
      else if (mod && ['b', 'i', 'z', 'y'].includes(key) && !canEdit.current && !target.matches('input,textarea,select')) {
        event.preventDefault(); event.stopPropagation(); setNotice(disabled ? '当前文档已冻结或只读，不能修改。' : '预览模式不可编辑，请切换到源码或分栏。');
      }
    }}
    onDragOverCapture={event => { if (Array.from(event.dataTransfer.types ?? []).includes('Files')) { event.preventDefault(); event.stopPropagation(); } }}
    onDropCapture={event => {
      if (!event.dataTransfer) { event.preventDefault(); event.stopPropagation(); return; }
      if (event.dataTransfer.files.length) { event.preventDefault(); event.stopPropagation(); if ((event.target as HTMLElement).closest('.markdown-source')) receiveFiles(event.dataTransfer.files); }
      else { event.stopPropagation(); }
    }}
    onKeyUpCapture={event => { if (event.key === 'Shift' || event.key === 'Control' || event.key === 'Meta') plainPaste.current = false; }}
    onPasteCapture={event => {
      if ((event.target as HTMLElement).closest('.preview-code-body-input') || pasteSwitch.paste(event)) return;
      if (event.clipboardData.files.length && !plainPaste.current && (event.target as HTMLElement).closest('.cm-content,.markdown-native-input')) { event.preventDefault(); event.stopPropagation(); receiveFiles(event.clipboardData.files); }
    }}>
    <VectorBox copy as="div" className="editor-toolbar" role="toolbar" aria-label="源码编辑">
      <VectorButton ref={settingsTrigger} type="button" aria-label="编辑外观" aria-expanded={settingsOpen} onClick={() => { setSettingsOpen(value => !value); setOutlineOpen(false); setHelpOpen(false); }}>外观</VectorButton>
      <AppearancePopover settings={settings} disabled={(disabled || mode === 'preview') && selectionStats !== null} hasSelection={selectionStats !== null} run={run} />
      <VectorButton type="button" aria-label="快捷键帮助" aria-expanded={helpOpen} onClick={() => { setHelpOpen(value => !value); setSettingsOpen(false); setOutlineOpen(false); }}>?</VectorButton>
      {context}
      {!compact && writingTools}
      {writingPrototype && mode === 'preview' && <VectorCopy as="span" className="writing-readonly">只读</VectorCopy>}
      {writingPrototype && mode === 'preview' && !disabled && <VectorButton type="button" onClick={model.resumeWriting}>继续写作</VectorButton>}
      {compatibleInput && mode !== 'live' && mode !== 'preview' && <VectorCopy as="span" className="source-label">兼容输入</VectorCopy>}
      {(!writingPrototype || canEdit.current) && <><VectorButton type="button" aria-label="撤销编辑" title="撤销 Ctrl+Z" disabled={disabled || mode === 'preview' || !depth.undo} onMouseDown={event => event.preventDefault()} onClick={() => { if (view.current && !view.current.compositionStarted && !composing.current) { undo(view.current); focusMarkdownInput(view.current); } }}><Undo2 size={16} /></VectorButton>
      <VectorButton type="button" aria-label="重做编辑" title="重做 Ctrl+Shift+Z / Ctrl+Y" disabled={disabled || mode === 'preview' || !depth.redo} onMouseDown={event => event.preventDefault()} onClick={() => { if (view.current && !view.current.compositionStarted && !composing.current) { redo(view.current); focusMarkdownInput(view.current); } }}><Redo2 size={16} /></VectorButton></>}
      {mode !== 'preview' && <MarkdownRichCopyButton store={store} notice={setNotice} />}
      <VectorButton type="button" aria-label="查找替换" title={mode === 'preview' ? '阅读查找 Ctrl+F' : '当前文档 Ctrl+F / Ctrl+H'} onClick={() => find(false, true)}>查找</VectorButton>
      {!writingPrototype && mode !== 'preview' && <VectorButton type="button" aria-label="可视表格" aria-expanded={tableOpen !== null} onClick={() => openTable()}>表格</VectorButton>}
      {!writingPrototype && mode !== 'preview' && <VectorButton type="button" aria-label="图片调整" aria-expanded={imageOpen !== null} onClick={() => openImage()}>图片调整</VectorButton>}
      {compact && writingTools}
    </VectorBox>
    {!writingPrototype && mode !== 'preview' && <MarkdownToolbar disabled={disabled} run={run} resources={resources} openTableSize={tableSize.open} />}
    {mode === 'preview' && model.readingFind > 0 && <MarkdownReadingSearch request={model.readingFind} pane={pane} close={model.closeReadingFind} />}
    <div className="markdown-object-editors" hidden={writingPrototype && (mode === 'preview' || disabled)}>
    {tableOpen !== null && <MarkdownTableEditor store={store} disabled={disabled || mode === 'preview'} preferred={tableOpen} writingPrototype={writingPrototype} initialChart={initialChart} applyPatches={patches => tablePatch.current?.(patches) ?? false} close={() => { setInitialChart(false); setTableOpen(null); if (view.current && mode !== 'preview') focusMarkdownInput(view.current); }} />}
    {imageOpen !== null && <MarkdownImageEditor store={store} disabled={disabled || mode === 'preview'} preferred={imageOpen} applyPatches={patches => tablePatch.current?.(patches) ?? false} close={() => {
      setImageOpen(null);
      const editor = view.current;
      if (!editor || mode === 'preview') return;
      if (!document.querySelector('dialog[open]')) focusMarkdownInput(editor);
      else requestAnimationFrame(() => {
        if (view.current === editor && !editor.dom.closest('[hidden]') && !document.querySelector('dialog[open]')) focusMarkdownInput(editor);
      });
    }} />}
    </div>
    {tableSize.picker}
    {helpOpen && <VectorCopy as="div" className="markdown-help">N/K/S：新建／工作区搜索／保存（Ctrl 或 ⌘）；F/H：当前文档查找／替换；B/I：加粗／斜体；Z、Shift+Z 或 Ctrl+Y：撤销／重做；Tab/Shift+Tab：缩进；Ctrl+Shift+?：帮助。Ctrl+V：Word／网页富内容转 Markdown；Ctrl+Shift+V：纯文本；粘贴后 Alt+Shift+F10：切换格式。图片须通过插入资源确认。源码查找 Enter：下一项，Shift+Enter：换行；阅读查找 Enter / Shift+Enter：下一个／上一个，Esc 返回正文。Alt+F10：打开空行插入栏或选区浮条，Esc 回正文；Ctrl+Shift+F10：当前段落操作。输入三个反引号选择围栏语言。Ctrl+Alt+Enter：编辑光标处的表格或受管图片。即时编辑链接 Ctrl+单击或 Ctrl+Enter 打开；图片按钮进入源码。{writingPrototype ? '从“表格 → 文中表格”选择目标，或在分栏中直接编辑此表格。可视表格' : '工具栏“表格”打开可视编辑，'}支持单元格、增删行列与对齐，应用后共用正文撤销。<VectorButton type="button" onClick={() => { setHelpOpen(false); if (view.current) focusMarkdownInput(view.current); }}>关闭帮助</VectorButton></VectorCopy>}
    {settingsOpen && <MarkdownEditorSettings {...model} />}
    {settingsError && <VectorCopy as="div" className="markdown-setting-error" role="alert">{settingsError}<VectorButton type="button" onClick={() => { void settings.getState().retry(); }}>重试保存外观</VectorButton></VectorCopy>}
    {notice && <VectorCopy as="div" className="markdown-notice" role="status">{notice}{pasteSwitch.snapshot && ` ${pasteSwitch.shortcut} 切换粘贴格式。`}<VectorButton type="button" aria-label="关闭编辑提示" onClick={() => setNotice('')}>×</VectorButton></VectorCopy>}
    <div className="markdown-document" data-backdrop={appearance.backdrop.kind === 'none' ? undefined : appearance.backdrop.kind}
      data-tone={appearance.backdrop.kind === 'none' ? undefined : appearance.backdrop.tone}
      data-reading-enhancement={appearance.readingEnhancement.mode}
      data-reading-plate={appearance.readingEnhancement.mode === 'plate' ? appearance.readingPlate.tone === 'off' ? 'auto' : appearance.readingPlate.tone : undefined}
      data-text-halo={appearance.readingEnhancement.mode === 'halo' && appearance.textHalo.opacity > 0 ? appearance.textHalo.tone === 'off' ? 'auto' : appearance.textHalo.tone : undefined}
      data-text-color={appearance.textColor ? 'custom' : undefined}
      style={{ ...backdropStyle(appearance.backdrop), ...readingPlateStyle(appearance.readingPlate), ...textHaloStyle(appearance.textHalo), ...(appearance.textColor ? { '--text': appearance.textColor } : {}) } as CSSProperties}>
      <LocalBackgroundBlur enabled={appearance.readingEnhancement.mode === 'blur' && appearance.backdrop.kind === 'image' && !!appearance.backdrop.image}
        strength={appearance.readingEnhancement.blur.strength} spread={appearance.readingEnhancement.blur.spread} view={view} paintLayout={model.paintBlurLayout} />
      <AdaptiveGlass appearance={appearance} displayMode={mode} />
      <ImageThemeForeground settings={settings} />
      <div className="markdown-editor-layout">
      <QuickNavigation model={model} closeOutline={closeOutline} openWritingEntry={openWritingEntry} />
      <div className="markdown-panes" data-mode={mode} data-backdrop={appearance.backdrop.kind === 'none' ? undefined : appearance.backdrop.kind}
        data-tone={appearance.backdrop.kind === 'none' ? undefined : appearance.backdrop.tone}
        data-reading-enhancement={appearance.readingEnhancement.mode}
        data-reading-plate={appearance.readingEnhancement.mode === 'plate' ? appearance.readingPlate.tone === 'off' ? 'auto' : appearance.readingPlate.tone : undefined}
        data-text-halo={appearance.readingEnhancement.mode === 'halo' && appearance.textHalo.opacity > 0 ? appearance.textHalo.tone === 'off' ? 'auto' : appearance.textHalo.tone : undefined}
        data-text-color={appearance.textColor ? 'custom' : undefined}
        style={appearance.textColor ? { '--text': appearance.textColor } as CSSProperties : undefined}>
      <div ref={parent} className="markdown-source">
        <RichPasteBubble {...pasteSwitch} />
        {(mode === 'source' || mode === 'split') && !disabled && !settingsOpen && !outlineOpen && !helpOpen && tableOpen === null && imageOpen === null &&
          <>
            <MarkdownParagraphHandle key={compatibleInput ? 'paragraph-compatible' : 'paragraph-standard'} {...model} />
            <MarkdownSelectionToolbar key={compatibleInput ? 'compatible' : 'standard'} {...model} />
            <MarkdownWritingAssist key={compatibleInput ? 'assist-compatible' : 'assist-standard'} {...model} openTableSize={tableSize.open} />
          </>}
      </div>
      {mode === 'split' && <MarkdownSplitHandle settings={settings} split={displayAppearance.split} composing={() => composing.current || !!view.current?.compositionStarted} />}
      <CherryPreviewPane model={model} />
      </div>
      </div>
    </div>
    <div className="markdown-editor-footer">
    <VectorCopy as="div" className="markdown-statistics" title="源码统计：包含 Markdown 标记和空白；CRLF/CR 按一个 LF 计；字符为 Unicode 码点（Emoji 序列可能多个）；中文为 Han 字符；英文为连续 A–Z 词，可含内部撇号或连字符。多选区合计，不含选区间的分隔。">
      <VectorCopy as="span">{analysis?.analysis.derived ? `源码 ${analysis.analysis.derived.stats.characters} 字符 · 中文 ${analysis.analysis.derived.stats.han} · 英文 ${analysis.analysis.derived.stats.english} 词` : '源码统计更新中…'}</VectorCopy>
      {selectionStats && <VectorCopy as="span">选区 {selectionStats.characters} 字符 · 中文 {selectionStats.han} · 英文 {selectionStats.english} 词</VectorCopy>}
      <details><VectorCopy as="summary">统计规则</VectorCopy>统计源码，含语法与空白；换行算一个字符，字符按 Unicode 码点；中文计 Han 字符，英文计 A–Z 连续词（可含内部撇号/连字符）。多选区分别统计后相加；不等于渲染后的字数。</details>
    </VectorCopy>
    <MarkdownDisplayModes mode={mode} change={changeMode} />
    </div>
  </section>;
}
