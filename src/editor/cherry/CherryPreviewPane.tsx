import { MarkdownMediaScope } from '../markdownMediaScope';
import { MarkdownPreview } from '../MarkdownPreview';
import type { useCherryController } from './useCherryController';
import './cherryMobilePreview.css';
import { ImageStyleScope } from './imageStyleScope';
import { useImageStylePopup } from './useImageStylePopup';
import { CherryImageStylePopup } from './CherryImageStylePopup';
import { PreviewCodeWrap } from '../previewCodeWrap';
import '../previewCodeAppearance.css';
import { usePreviewSourceHighlight } from './usePreviewSourceHighlight';

export function CherryPreviewPane({ model }: { model: ReturnType<typeof useCherryController> }) {
  const { pane, store, mobilePreview, mode, disabled, appearance, receiveAnalysis, openTable, openImage,
    resolveImageResize, tableOpen, imageOpen, setNotice, analysisRef, jump } = model;
  const visiblePreview = mode === 'split' || mode === 'preview';
  const writableSplit = mode === 'split' && !disabled;
  const imageStyle = useImageStylePopup(model);
  usePreviewSourceHighlight(model);
  return <>
    <div ref={pane} className="markdown-preview-pane" tabIndex={0} data-mobile-preview={mobilePreview.enabled || undefined}
      data-code-theme={visiblePreview ? appearance.codeAppearance.theme : undefined} data-code-wrap={visiblePreview && appearance.codeAppearance.wrap || undefined}>
      <PreviewCodeWrap.Provider value={visiblePreview && appearance.codeAppearance.wrap}>
      <MarkdownMediaScope value={visiblePreview}>
      <ImageStyleScope value={imageStyle.open}>
      <MarkdownPreview store={store} onAnalysis={receiveAnalysis} renderContent={mode !== 'live'} tabMovesFocus={appearance.tabMovesFocus}
        codeLineNumbers={appearance.codeLineNumbers} numberHeadings={visiblePreview && appearance.previewHeadingNumbers}
        onEditTable={!disabled && mode !== 'preview' ? openTable : undefined}
        onEditImage={!disabled && mode !== 'preview' ? openImage : undefined}
        enableImageViewer={visiblePreview}
        resolveVideoCover={writableSplit && imageOpen === null && tableOpen === null ? model.resolveVideoCover : undefined}
        resolveMetadataEdit={writableSplit ? model.resolveMetadataEdit : undefined}
        enableFormulaCopy={visiblePreview}
        resolveTableActions={writableSplit ? model.resolveTableActions : undefined}
        resolveImageResize={writableSplit && imageOpen === null && tableOpen === null ? resolveImageResize : undefined}
        resolveLinkEditor={writableSplit ? model.resolveLinkEditor : undefined}
        onNavigateMermaid={model.locateMermaidSource}
        onApplyMermaidLayout={writableSplit ? model.applyMermaidLayout : undefined}
        codeLanguage={writableSplit ? model.resolveCodeLanguage : undefined}
        codeBody={writableSplit ? model.resolveCodeBody : undefined}
        listText={writableSplit ? model.resolveListText : undefined}
        onSetTask={writableSplit && tableOpen === null && imageOpen === null ? model.setPreviewTask : undefined}
        onNavigateHeading={(offset, version) => {
          if (version !== store.getState().session?.localVersion) { setNotice('目录正在更新，请稍后定位。'); return; }
          const entry = analysisRef.current?.analysis.derived?.outline.find(item => item.start === offset);
          if (entry) jump(entry);
        }} />
      </ImageStyleScope>
      </MarkdownMediaScope>
      </PreviewCodeWrap.Provider>
    </div>
    {imageStyle.visible && pane.current && <CherryImageStylePopup pane={pane.current} offset={imageStyle.visible.image.from}
      presentation={imageStyle.visible.image.presentation} apply={imageStyle.apply} dismiss={imageStyle.dismiss} />}
    {mobilePreview.visible && <button type="button" className="markdown-mobile-preview-toggle" title="移动端预览"
      aria-label="移动端预览" aria-pressed={mobilePreview.enabled} onClick={mobilePreview.toggle}>
      {/* Cherry Markdown 0.11.13: sass/icons/uEA52-phone.svg (Apache-2.0). */}
      <svg viewBox="1 1 22 22" fill="currentColor" aria-hidden="true" width="14" height="14">
        <path fillRule="evenodd" d="M6 3.5H18V20.5H6V3.5ZM5.5 2C4.94772 2 4.5 2.44772 4.5 3V21C4.5 21.5523 4.94772 22 5.5 22H18.5C19.0523 22 19.5 21.5523 19.5 21V3C19.5 2.44772 19.0523 2 18.5 2H5.5Z" />
        <path d="M13 18C13 18.5523 12.5523 19 12 19C11.4477 19 11 18.5523 11 18C11 17.4477 11.4477 17 12 17C12.5523 17 13 17.4477 13 18Z" />
        <path d="M8.75 6C8.75 6.41421 9.08579 6.75 9.5 6.75H14.5C14.9142 6.75 15.25 6.41421 15.25 6C15.25 5.58579 14.9142 5.25 14.5 5.25H9.5C9.08579 5.25 8.75 5.58579 8.75 6Z" />
      </svg>
    </button>}
  </>;
}
