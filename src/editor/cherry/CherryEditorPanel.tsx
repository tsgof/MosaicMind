import { ImageThemeForeground } from '../../theme/ImageThemeForeground';
import './markdownScrollbars.css';
import { VectorBox } from '../../ui/VectorBox';
import { VectorPaintInput } from '../../ui/VectorPaintInput';
import { VectorToggle } from '../../ui/VectorToggle';
import { VectorSelect } from '../../ui/VectorSelect';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorButton } from '../../ui/VectorButton';
import { type CSSProperties } from 'react';
import { redo,undo } from '@codemirror/commands';
import { Redo2,Undo2 } from 'lucide-react';
import { focusMarkdownInput } from '../nativeMarkdownInput';
import { MarkdownReadingSearch } from '../MarkdownReadingSearch';
import { MarkdownPreview } from '../MarkdownPreview';
import { MarkdownSelectionToolbar } from './MarkdownSelectionToolbar';
import { MarkdownToolbar } from './MarkdownToolbar';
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
import { receiveRichPaste } from './richPasteEvent';
import './markdownToc.css';
import { QuickNavigation } from './QuickNavigation';
import type { useCherryController } from './useCherryController';

export type CherryEditorPanelModel = ReturnType<typeof useCherryController>;
export function CherryEditorPanel(model: CherryEditorPanelModel) {
const { panel, displayAppearance, composing, view, plainPaste, settingsOpen, outlineOpen, helpOpen, setSettingsOpen, setOutlineOpen, setHelpOpen, find, canEdit, setNotice, disabled, receiveFiles, store, notice, context, compatibleInput, mode, depth, tableOpen, openTable, imageOpen, openImage, resolveImageResize, changeMode, settings, selectionStats, run, tablePatch, setTableOpen, setImageOpen, appearance, settingsStatus, settingsError, parent, pane, receiveAnalysis, analysisRef, analysis, jump }=model;
return <section ref={panel} className="editor-panel markdown-panel cherry-markdown-panel" data-editor="cherry" aria-label="Markdown 源码编辑器"
    style={{ '--markdown-width': `${displayAppearance.width}px`, '--markdown-font': editorFonts[displayAppearance.font], '--markdown-size': `${displayAppearance.fontSize}px`, '--markdown-split': `${displayAppearance.split}%` } as CSSProperties}
    onMouseDownCapture={event => {
      if ((composing.current || view.current?.compositionStarted) && (event.target as HTMLElement).closest('.editor-toolbar,.markdown-format-toolbar,.markdown-settings,.markdown-outline,.markdown-statistics,.appearance-popover,.quick-navigation,.quick-navigation-card,.markdown-split-handle,.preview-object-action,.preview-code-actions,.preview-link-actions,.preview-image-edit,.preview-table-edit,.preview-mermaid-actions,.preview-task-checkbox')) event.preventDefault();
    }}
    onClickCapture={event => {
      if ((composing.current || view.current?.compositionStarted) && (event.target as HTMLElement).closest('.editor-toolbar,.markdown-format-toolbar,.markdown-settings,.markdown-outline,.markdown-statistics,.appearance-popover,.quick-navigation,.quick-navigation-card,.markdown-split-handle,.preview-object-action,.preview-code-actions,.preview-link-actions,.preview-image-edit,.preview-table-edit,.preview-mermaid-actions,.preview-task-checkbox')) { event.preventDefault(); event.stopPropagation(); }
    }}
    onKeyDownCapture={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229 || composing.current || view.current?.compositionStarted || (event.target as HTMLElement).closest('dialog,[role="dialog"]')) return;
      const target = event.target as HTMLElement;
      const key = event.key.toLowerCase(), mod = event.ctrlKey || event.metaKey;
      if (key === 'v') plainPaste.current = mod && event.shiftKey;
      if (key === 'escape' && target.closest('.preview-link-actions:has([aria-expanded="true"]),.markdown-reading-find')) return;
      if (key === 'escape' && (settingsOpen || outlineOpen || helpOpen)) { event.preventDefault(); event.stopPropagation(); setSettingsOpen(false); setOutlineOpen(false); setHelpOpen(false); if (view.current) focusMarkdownInput(view.current); return; }
      if (mod && event.altKey && key === 'enter' && canEdit.current && target.closest('.markdown-source')) {
        event.preventDefault(); event.stopPropagation(); model.openObjectAtCaret(); return;
      }
      if (mod && !event.altKey && ['f', 'h'].includes(key)) { event.preventDefault(); event.stopPropagation(); find(key === 'h'); }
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
      if (receiveRichPaste(event, { view: view.current, store, editable: canEdit.current, composing: composing.current, plain: plainPaste.current, notice: setNotice })) return;
      if (event.clipboardData.files.length && !plainPaste.current && (event.target as HTMLElement).closest('.cm-content,.markdown-native-input')) { event.preventDefault(); event.stopPropagation(); receiveFiles(event.clipboardData.files); }
    }}>
    <VectorBox copy as="div" className="editor-toolbar" role="toolbar" aria-label="源码编辑">
      {context}
      <VectorCopy as="span" className="source-label">Cherry Markdown{compatibleInput ? ' · 兼容输入' : ''}</VectorCopy>
      <VectorButton type="button" aria-label="撤销编辑" title="撤销 Ctrl+Z" disabled={disabled || mode === 'preview' || !depth.undo} onMouseDown={event => event.preventDefault()} onClick={() => { if (view.current && !view.current.compositionStarted && !composing.current) { undo(view.current); focusMarkdownInput(view.current); } }}><Undo2 size={16} /></VectorButton>
      <VectorButton type="button" aria-label="重做编辑" title="重做 Ctrl+Shift+Z / Ctrl+Y" disabled={disabled || mode === 'preview' || !depth.redo} onMouseDown={event => event.preventDefault()} onClick={() => { if (view.current && !view.current.compositionStarted && !composing.current) { redo(view.current); focusMarkdownInput(view.current); } }}><Redo2 size={16} /></VectorButton>
      <VectorButton type="button" aria-label="查找替换" title={mode === 'preview' ? '阅读查找 Ctrl+F' : '当前文档 Ctrl+F / Ctrl+H'} onClick={() => find()}>查找</VectorButton>
      <VectorButton type="button" aria-label="文档目录" aria-expanded={outlineOpen} onClick={() => { setOutlineOpen(value => !value); setSettingsOpen(false); setHelpOpen(false); }}>目录</VectorButton>
      <VectorButton type="button" aria-label="编辑外观" aria-expanded={settingsOpen} onClick={() => { setSettingsOpen(value => !value); setOutlineOpen(false); setHelpOpen(false); }}>外观</VectorButton>
      <AppearancePopover settings={settings} disabled={(disabled || mode === 'preview') && selectionStats !== null} hasSelection={selectionStats !== null} run={run} />
      <VectorButton type="button" aria-label="快捷键帮助" aria-expanded={helpOpen} onClick={() => { setHelpOpen(value => !value); setSettingsOpen(false); setOutlineOpen(false); }}>?</VectorButton>
      {mode !== 'preview' && <VectorButton type="button" aria-label="可视表格" aria-expanded={tableOpen !== null} onClick={() => openTable()}>表格</VectorButton>}
      {mode !== 'preview' && <VectorButton type="button" aria-label="图片调整" aria-expanded={imageOpen !== null} onClick={() => openImage()}>图片调整</VectorButton>}
      <MarkdownDisplayModes mode={mode} change={changeMode} />
    </VectorBox>
    {mode !== 'preview' && <MarkdownToolbar disabled={disabled} run={run} resources={() => {
      if (canEdit.current && !composing.current && !view.current?.compositionStarted) {
        const tasks = store.getState().resourceTasks.getState();
        if (tasks.phase === 'idle') void tasks.choose(); else tasks.show();
      }
    }} />}
    {mode === 'preview' && model.readingFind > 0 && <MarkdownReadingSearch request={model.readingFind} pane={pane} close={model.closeReadingFind} />}
    {tableOpen !== null && <MarkdownTableEditor store={store} disabled={disabled || mode === 'preview'} preferred={tableOpen} applyPatches={patches => tablePatch.current?.(patches) ?? false} close={() => { setTableOpen(null); if (view.current && mode !== 'preview') focusMarkdownInput(view.current); }} />}
    {imageOpen !== null && <MarkdownImageEditor store={store} disabled={disabled || mode === 'preview'} preferred={imageOpen} applyPatches={patches => tablePatch.current?.(patches) ?? false} close={() => { setImageOpen(null); if (view.current && mode !== 'preview') focusMarkdownInput(view.current); }} />}
    {helpOpen && <VectorCopy as="div" className="markdown-help">N/K/S：新建／工作区搜索／保存（Ctrl 或 ⌘）；F/H：当前文档查找／替换；B/I：加粗／斜体；Z、Shift+Z 或 Ctrl+Y：撤销／重做；Tab/Shift+Tab：缩进；Ctrl+Shift+?：帮助。Ctrl+V：Word／网页富内容转 Markdown；Ctrl+Shift+V：纯文本。图片须通过插入资源确认。源码查找 Enter：下一项，Shift+Enter：换行；阅读查找 Enter / Shift+Enter：下一个／上一个，Esc 返回正文。Alt+F10：打开源码选区浮条，Esc 回正文。Ctrl+Alt+Enter：编辑光标处的表格或受管图片。即时编辑链接 Ctrl+单击或 Ctrl+Enter 打开；图片按钮进入源码。工具栏“表格”打开可视编辑，支持单元格、增删行列与对齐，应用后共用正文撤销。<VectorButton type="button" onClick={() => { setHelpOpen(false); if (view.current) focusMarkdownInput(view.current); }}>关闭帮助</VectorButton></VectorCopy>}
    {settingsOpen && <VectorCopy as="div" className="markdown-settings" role="group" aria-label="Markdown 外观设置">
      <VectorCopy as="label">输入方式<VectorSelect aria-label="正文输入方式" value={appearance.inputMode} onChange={event => { void settings.getState().change({ inputMode: event.target.value as typeof appearance.inputMode }); }}><option value="auto">自动</option><option value="standard">标准</option><option value="compatible">中文兼容</option></VectorSelect></VectorCopy>
      {compatibleInput && <VectorCopy as="span">中文兼容输入：即时编辑中当前段落使用原生输入，其余内容即时排版；支持格式命令和公共撤销。</VectorCopy>}
      <VectorCopy as="label">字体<VectorSelect aria-label="编辑字体" value={appearance.font} onChange={event => { void settings.getState().change({ font: event.target.value as typeof appearance.font }); }}><option value="mono">等宽</option><option value="sans">无衬线</option><option value="serif">衬线</option></VectorSelect></VectorCopy>
      <VectorCopy as="label">字号<VectorSelect aria-label="编辑字号" value={appearance.fontSize} onChange={event => { void settings.getState().change({ fontSize: Number(event.target.value) }); }}>{Array.from({ length: 17 }, (_, i) => i + 12).map(size => <option key={size} value={size}>{size}px</option>)}</VectorSelect></VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={appearance.wrap} onChange={event => { void settings.getState().change({ wrap: event.target.checked }); }} />自动换行</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={appearance.quickNavigation} onChange={event => { void settings.getState().change({ quickNavigation: event.target.checked }); }} />左侧快速导航</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={appearance.codeLineNumbers} onChange={event => { void settings.getState().change({ codeLineNumbers: event.target.checked }); }} />代码块行号</VectorCopy>
      <VectorCopy as="label">编辑宽度<VectorPaintInput aria-label="编辑宽度" type="range" min="480" max="1200" step="10" value={appearance.width} onChange={event => { void settings.getState().change({ width: Number(event.target.value) }); }} />{appearance.width}px</VectorCopy>
      <VectorCopy as="label">源码比例<VectorPaintInput aria-label="分栏比例" type="range" min="30" max="70" value={appearance.split} onChange={event => { void settings.getState().change({ split: Number(event.target.value) }); }} />{appearance.split}%</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={appearance.sync} onChange={event => { void settings.getState().change({ sync: event.target.checked }); }} />双向滚动同步（仅分栏）</VectorCopy>
      <VectorCopy as="span" role="status">{settingsStatus === 'saved' ? '外观已保存' : settingsStatus === 'saving' ? '外观保存中…' : settingsStatus === 'loading' ? '正在读取外观…' : ''}</VectorCopy>
    </VectorCopy>}
    {settingsError && <VectorCopy as="div" className="markdown-setting-error" role="alert">{settingsError}<VectorButton type="button" onClick={() => { void settings.getState().retry(); }}>重试保存外观</VectorButton></VectorCopy>}
    {notice && <VectorCopy as="div" className="markdown-notice" role="status">{notice}<VectorButton type="button" aria-label="关闭编辑提示" onClick={() => setNotice('')}>×</VectorButton></VectorCopy>}
    <div className="markdown-document" data-backdrop={appearance.backdrop.kind === 'none' ? undefined : appearance.backdrop.kind}
      data-tone={appearance.backdrop.kind === 'none' ? undefined : appearance.backdrop.tone}
      data-reading-enhancement={appearance.readingEnhancement.mode}
      data-reading-plate={appearance.readingEnhancement.mode === 'plate' ? appearance.readingPlate.tone === 'off' ? 'auto' : appearance.readingPlate.tone : undefined}
      data-text-halo={appearance.readingEnhancement.mode === 'halo' && appearance.textHalo.opacity > 0 ? appearance.textHalo.tone === 'off' ? 'auto' : appearance.textHalo.tone : undefined}
      data-text-color={appearance.textColor ? 'custom' : undefined}
      style={{ ...backdropStyle(appearance.backdrop), ...readingPlateStyle(appearance.readingPlate), ...textHaloStyle(appearance.textHalo), ...(appearance.textColor ? { '--text': appearance.textColor } : {}) } as CSSProperties}>
      <LocalBackgroundBlur enabled={appearance.readingEnhancement.mode === 'blur' && appearance.backdrop.kind === 'image' && !!appearance.backdrop.image}
        strength={appearance.readingEnhancement.blur.strength} spread={appearance.readingEnhancement.blur.spread} view={view} />
      <AdaptiveGlass appearance={appearance} />
      <ImageThemeForeground settings={settings} />
      <div className="markdown-editor-layout">
      <QuickNavigation model={model} />
      <div className="markdown-panes" data-mode={mode} data-backdrop={appearance.backdrop.kind === 'none' ? undefined : appearance.backdrop.kind}
        data-tone={appearance.backdrop.kind === 'none' ? undefined : appearance.backdrop.tone}
        data-reading-enhancement={appearance.readingEnhancement.mode}
        data-reading-plate={appearance.readingEnhancement.mode === 'plate' ? appearance.readingPlate.tone === 'off' ? 'auto' : appearance.readingPlate.tone : undefined}
        data-text-halo={appearance.readingEnhancement.mode === 'halo' && appearance.textHalo.opacity > 0 ? appearance.textHalo.tone === 'off' ? 'auto' : appearance.textHalo.tone : undefined}
        data-text-color={appearance.textColor ? 'custom' : undefined}
        style={appearance.textColor ? { '--text': appearance.textColor } as CSSProperties : undefined}>
      <div ref={parent} className="markdown-source">
        {(mode === 'source' || mode === 'split') && !disabled && !settingsOpen && !outlineOpen && !helpOpen && tableOpen === null && imageOpen === null &&
          <MarkdownSelectionToolbar key={compatibleInput ? 'compatible' : 'standard'} {...model} />}
      </div>
      {mode === 'split' && <MarkdownSplitHandle settings={settings} split={displayAppearance.split} composing={() => composing.current || !!view.current?.compositionStarted} />}
      <div ref={pane} className="markdown-preview-pane" tabIndex={0}><MarkdownPreview store={store} onAnalysis={receiveAnalysis} renderContent={mode !== 'live'} codeLineNumbers={appearance.codeLineNumbers} onEditTable={!disabled && mode !== 'preview' ? openTable : undefined} onEditImage={!disabled && mode !== 'preview' ? openImage : undefined}
        resolveImageResize={!disabled && mode === 'split' && imageOpen === null && tableOpen === null ? resolveImageResize : undefined}
        resolveLinkEditor={!disabled && mode === 'split' ? model.resolveLinkEditor : undefined}
        onNavigateMermaid={model.locateMermaidSource}
        onSetTask={mode === 'split' && !disabled && tableOpen === null && imageOpen === null ? model.setPreviewTask : undefined}
        onNavigateHeading={(offset, version) => {
          if (version !== store.getState().session?.localVersion) { setNotice('目录正在更新，请稍后定位。'); return; }
          const entry = analysisRef.current?.analysis.derived?.outline.find(item => item.start === offset);
          if (entry) jump(entry);
        }} /></div>
      </div>
      </div>
    </div>
    <VectorCopy as="div" className="markdown-statistics" title="源码统计：包含 Markdown 标记和空白；CRLF/CR 按一个 LF 计；字符为 Unicode 码点（Emoji 序列可能多个）；中文为 Han 字符；英文为连续 A–Z 词，可含内部撇号或连字符。多选区合计，不含选区间的分隔。">
      <VectorCopy as="span">{analysis?.analysis.derived ? `源码 ${analysis.analysis.derived.stats.characters} 字符 · 中文 ${analysis.analysis.derived.stats.han} · 英文 ${analysis.analysis.derived.stats.english} 词` : '源码统计更新中…'}</VectorCopy>
      {selectionStats && <VectorCopy as="span">选区 {selectionStats.characters} 字符 · 中文 {selectionStats.han} · 英文 {selectionStats.english} 词</VectorCopy>}
      <details><VectorCopy as="summary">统计规则</VectorCopy>统计源码，含语法与空白；换行算一个字符，字符按 Unicode 码点；中文计 Han 字符，英文计 A–Z 连续词（可含内部撇号/连字符）。多选区分别统计后相加；不等于渲染后的字数。</details>
    </VectorCopy>
  </section>;
}
