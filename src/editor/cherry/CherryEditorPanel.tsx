import { MarkdownStatusStatistics } from './MarkdownStatusStatistics';
import { MarkdownShortcutHelp } from './MarkdownShortcutHelp';
import { CherryCodeThemeMenu } from './CherryCodeThemeMenu';
import { effectiveSearchShortcut, reservedSearchOwner, writingShortcutFromEvent, writingShortcutLabel, writingShortcutOwner } from '../markdownShortcutSettings';
import { ImageThemeForeground } from '../../theme/ImageThemeForeground';
import './markdownScrollbars.css';
import { VectorBox } from '../../ui/VectorBox';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorButton } from '../../ui/VectorButton';
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { redo,undo } from '@codemirror/commands';
import { Command, Redo2, SlidersHorizontal, Undo2 } from 'lucide-react';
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
import { openWritingResources } from './openWritingResources';
import type { WritingEntry } from './writingFormats';
import { MarkdownToolbar } from './MarkdownToolbar';
import { MarkdownRichCopyButton } from './MarkdownRichCopyButton';
import { AppearancePopover } from './AppearancePopover';
import { InlineColorPicker } from './InlineColorPicker';
import { editorPlateCss } from './editorPlateCss';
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

const compositionBlockedControls = '.editor-toolbar,.markdown-format-toolbar,.markdown-settings,.markdown-shortcut-help,.markdown-outline,.markdown-editor-footer,.appearance-popover,.quick-navigation,.quick-navigation-card,.markdown-split-handle,.preview-object-action,.preview-code-actions,.preview-link-actions,.preview-image-edit,.preview-table-edit,.preview-mermaid-actions,.mermaid-layout-control,.preview-task-checkbox,.preview-list-text,.preview-formula-trigger,.formula-utils-bubble-container,.markdown-mobile-preview-toggle,.cherry-writing-assist,.markdown-paragraph-layer button';

export type CherryEditorPanelModel = ReturnType<typeof useCherryController>;
export function CherryEditorPanel(model: CherryEditorPanelModel) {
const { panel, displayAppearance, composing, view, plainPaste, settingsOpen, outlineOpen, helpOpen, setSettingsOpen, setOutlineOpen, setHelpOpen, find, canEdit, setNotice, disabled, receiveFiles, store, notice, context, compatibleInput, mode, depth, tableOpen, openTable, imageOpen, openImage, changeMode, settings, selectionStats, run, tablePatch, setTableOpen, setImageOpen, appearance, settingsError, parent, pane, analysis }=model;
const { writingPrototype, toolbar } = model;
const searchKey = (id: 'find' | 'replace') => effectiveSearchShortcut(appearance.writingShortcuts, appearance.writingShortcutsEnabled, id);
const findKey = searchKey('find'), replaceKey = searchKey('replace');
const searchHint = (mode === 'preview' ? [findKey] : [findKey, replaceKey]).flatMap(chord => chord ? [writingShortcutLabel(chord)] : []).join(' / ');
useMarkdownTypewriter({ ...model, enabled: appearance.typewriter });
useMarkdownLineFocus({ ...model, enabled: appearance.focusWritingLine });
const composingInEditor = () => composing.current || view.current?.compositionStarted || pendingDocumentComposition(store.getState().session);
const pasteSwitch = useRichPasteSwitch(model);
const tableSize = useTableSizePicker(model);
const settingsTrigger = useRef<HTMLButtonElement>(null);
const shortcutTrigger = useRef<HTMLButtonElement>(null);
const restoreOutlineFocus = useRef(false);
const closeOutline = () => { restoreOutlineFocus.current = true; setOutlineOpen(false); };
useLayoutEffect(() => {
  if (outlineOpen || !restoreOutlineFocus.current) return;
  restoreOutlineFocus.current = false;
  const directory = panel.current?.querySelector<HTMLButtonElement>('.quick-navigation-outline-toggle');
  const trigger = directory?.getClientRects().length ? directory : settingsTrigger.current;
  trigger?.focus({ preventScroll: true });
}, [outlineOpen, panel]);
const writingRef = useRef<WritingToolbarHandle>(null);
const openWritingEntry = useCallback((entry: WritingEntry) => writingRef.current?.openEntry(entry), []);
const [initialChart, setInitialChart] = useState(false);
const compact = useCompactWritingHeader(panel, writingPrototype);
const resources = () => {
  if (canEdit.current && !composing.current) openWritingResources(store, view.current);
};
const writingTools = writingPrototype && toolbar.visible ? <MarkdownWritingToolbar key="writing-tools" ref={writingRef} model={model} resources={resources} openTableSize={tableSize.open} openChart={(offset, version) => {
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
      if ((event.target as HTMLElement).closest('.preview-list-text-editor,.preview-code-body-input,.markdown-shortcut-help')) return;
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
      const chord = writingShortcutFromEvent(event.nativeEvent);
      if (chord && (chord === findKey || chord === replaceKey || reservedSearchOwner(chord))) {
        event.preventDefault(); event.stopPropagation();
        if (chord === findKey || chord === replaceKey) find(chord === replaceKey, !!target.closest('.markdown-find'));
      }
      else if (mod && event.shiftKey && (key === '?' || key === '/')) { event.preventDefault(); event.stopPropagation(); setHelpOpen(value => !value); }
      else if (!canEdit.current && !target.matches('input,textarea,select') && (mod && ['z', 'y'].includes(key) ||
        appearance.writingShortcutsEnabled && writingShortcutOwner(appearance.writingShortcuts, chord))) {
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
      <div className="writing-appearance-tools">
        {(mode === 'split' || mode === 'preview') && <CherryCodeThemeMenu model={model} />}
        <VectorButton ref={settingsTrigger} type="button" aria-label="页面与阅读" aria-expanded={settingsOpen} title={writingPrototype ? '页面与阅读' : undefined} onClick={() => { setSettingsOpen(value => !value); setOutlineOpen(false); setHelpOpen(false); }}>{writingPrototype ? <><SlidersHorizontal size={15} aria-hidden="true" />页面与阅读</> : '页面与阅读'}</VectorButton>
        {toolbar.visible && !disabled && mode !== 'preview' && <InlineColorPicker model={model} />}
        <VectorButton ref={shortcutTrigger} type="button" aria-label="快捷键帮助" title="快捷键设置" aria-haspopup="dialog" aria-expanded={helpOpen} onClick={() => { setHelpOpen(value => !value); setSettingsOpen(false); setOutlineOpen(false); }}><Command size={14} aria-hidden="true" /></VectorButton>
      </div>
      {context}
      {!compact && writingTools}
      {writingPrototype && mode === 'preview' && <VectorCopy as="span" className="writing-readonly">只读</VectorCopy>}
      {writingPrototype && mode === 'preview' && !disabled && <VectorButton type="button" onClick={model.resumeWriting}>继续写作</VectorButton>}
      {compatibleInput && mode !== 'live' && mode !== 'preview' && <VectorCopy as="span" className="source-label">兼容输入</VectorCopy>}
      {(!writingPrototype || canEdit.current) && <><VectorButton type="button" aria-label="撤销编辑" title="撤销 Ctrl+Z" disabled={disabled || mode === 'preview' || !depth.undo} onMouseDown={event => event.preventDefault()} onClick={() => { if (view.current && !view.current.compositionStarted && !composing.current) { undo(view.current); focusMarkdownInput(view.current); } }}><Undo2 size={16} /></VectorButton>
      <VectorButton type="button" aria-label="重做编辑" title="重做 Ctrl+Shift+Z / Ctrl+Y" disabled={disabled || mode === 'preview' || !depth.redo} onMouseDown={event => event.preventDefault()} onClick={() => { if (view.current && !view.current.compositionStarted && !composing.current) { redo(view.current); focusMarkdownInput(view.current); } }}><Redo2 size={16} /></VectorButton></>}
      {mode !== 'preview' && <MarkdownRichCopyButton store={store} notice={setNotice} />}
      <VectorButton type="button" aria-label="查找替换" title={`${mode === 'preview' ? '阅读查找' : '当前文档查找／替换'}${searchHint ? ` ${searchHint}` : ''}`} onClick={() => find(false, true)}>查找</VectorButton>
      {toolbar.visible && !writingPrototype && mode !== 'preview' && <VectorButton type="button" aria-label="可视表格" aria-expanded={tableOpen !== null} onClick={() => openTable()}>表格</VectorButton>}
      {toolbar.visible && !writingPrototype && mode !== 'preview' && <VectorButton type="button" aria-label="图片调整" aria-expanded={imageOpen !== null} onClick={() => openImage()}>图片调整</VectorButton>}
      {compact && writingTools}
    </VectorBox>
    {toolbar.visible && !writingPrototype && mode !== 'preview' && <MarkdownToolbar disabled={disabled} run={run} resources={resources} openTableSize={tableSize.open} />}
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
    {helpOpen && shortcutTrigger.current && <MarkdownShortcutHelp {...model} anchor={shortcutTrigger.current} close={() => setHelpOpen(false)} />}
    {settingsOpen && <AppearancePopover settings={settings} anchor={settingsTrigger} close={() => setSettingsOpen(false)}><MarkdownEditorSettings {...model} /></AppearancePopover>}
    {settingsError && <VectorCopy as="div" className="markdown-setting-error" role="alert">{settingsError}<VectorButton type="button" onClick={() => { void settings.getState().retry(); }}>重试保存外观</VectorButton></VectorCopy>}
    {notice && <VectorCopy as="div" className="markdown-notice" role="status">{notice}{pasteSwitch.snapshot && ` ${pasteSwitch.shortcut} 切换粘贴格式。`}<VectorButton type="button" aria-label="关闭编辑提示" onClick={() => setNotice('')}>×</VectorButton></VectorCopy>}
    <div className="markdown-document" data-editor-plate={appearance.editorPlate.mode !== 'auto' || undefined} data-backdrop={appearance.backdrop.kind === 'none' ? undefined : appearance.backdrop.kind}
      data-tone={appearance.backdrop.kind === 'none' ? undefined : appearance.backdrop.tone}
      data-reading-enhancement={appearance.readingEnhancement.mode}
      data-reading-plate={appearance.readingEnhancement.mode === 'plate' ? appearance.readingPlate.tone === 'off' ? 'auto' : appearance.readingPlate.tone : undefined}
      data-text-halo={appearance.readingEnhancement.mode === 'halo' && appearance.textHalo.opacity > 0 ? appearance.textHalo.tone === 'off' ? 'auto' : appearance.textHalo.tone : undefined}
      data-text-color={appearance.textColor ? 'custom' : undefined}
      style={{ ...editorPlateCss(appearance), ...backdropStyle(appearance.backdrop), ...readingPlateStyle(appearance.readingPlate), ...textHaloStyle(appearance.textHalo) } as CSSProperties}>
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
        data-text-color={appearance.textColor ? 'custom' : undefined}>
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
    <MarkdownStatusStatistics analysis={analysis} selectionStats={selectionStats} source={parent} view={view} showCursor={mode !== 'preview'} store={store} />
    <MarkdownDisplayModes mode={mode} change={changeMode} />
    </div>
  </section>;
}
