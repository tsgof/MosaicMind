import './markdownTimeline.css';
import './markdownColumns.css';
import { cherryTabClasses, cherryColumnClasses, cherryColumnCountClass, cherryTimelineClass } from '../services/cherryPanels';
import { PreviewFormula } from './PreviewFormula';
import { PreviewListText } from './PreviewListText';
import type { MarkdownListTextTarget } from '../application/markdownListText';
import { PreviewCodeActions, PreviewLinkActions, type ResolveLinkEditor } from './PreviewObjectActions';
import { FoldablePreviewCode } from './PreviewCodeFold';
import { MarkdownMetadata } from './MarkdownMetadata';
import { PreviewHeadingNumber } from './PreviewHeadingNumber';
import { PreviewTaskCheckbox } from './PreviewTaskCheckbox';
import { VectorButton } from '../ui/VectorButton';
import { PreviewFootnoteDocument } from './PreviewFootnoteDocument';
import { footnoteDefinition, isPreviewAnchorId } from './previewFootnotes';
import { PreviewTableActions, type ResolveTableActions } from './PreviewTableActions';
import { createElement, memo, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Element, RootContent } from 'hast';
import type { MarkdownAnalysis } from '../services/markdownPipeline';
import { previewTags } from '../services/markdownPreviewSchema';
import { activatePreviewLink, externalMarkdownUrl, openMarkdownLink } from '../services/markdownLinks';
import { resourceId } from '../domain/resourceReferences';
import type { ResolveImageResize } from './usePreviewImageWidth';
import { ManagedImage } from './ManagedResource';
import { PreviewResourceLink } from './PreviewResourceLink';
import { managedImageCache } from '../services/resourceResolver';
import { previewCacheLimits } from '../services/markdownPreviewCache';
import { MermaidDiagram } from './MermaidDiagram';
import { isMathRoot, mathClass, mathStyle, mathTags, mathSvgAttributes } from '../services/markdownMath';
import { cherryStyle } from '../services/cherryStyles';
import 'katex/dist/katex.min.css';
import { MarkdownPreviewTabs } from './MarkdownPreviewTabs';
import { revealFootnoteBacklink, revealPreviewTarget } from './previewDisclosureTarget';
import './markdownDetails.css';
import { defaultImagePresentation, imageFloatSide, imagePresentationSchema } from '../domain/markdownImagePresentation';

const allowedTags = new Set(previewTags);
const textValue = (node: RootContent): string =>
  node.type === 'text' ? node.value : node.type === 'element' ? node.children.map(textValue).join('') : '';
// These bound callbacks must not close over a render's complete analysis.
// Effects and cached link elements can outlive that render for the same note.
function usePreviewImages(noteId: string | undefined) {
  useEffect(
    () => () => {
      if (noteId) managedImageCache.clear(noteId);
    },
    [noteId],
  );
}
export const MarkdownPreviewContent = memo(function MarkdownPreviewContent({
  analysis,
  listTextTargets,
  openLink = openMarkdownLink,
  noteId,
  accessAllowed,
  imageViewerScope,
  codeLineNumbers = false,
  foldLongCode = false,
  previewFootnotes = false,
  onEditTable,
  resolveTableActions,
  onEditImage,
  resolveImageResize,
  resolveLinkEditor,
  onNavigateHeading,
}: {
  analysis: MarkdownAnalysis;
  listTextTargets?: ReadonlyMap<number, MarkdownListTextTarget> | undefined;
  openLink?: (url: string) => Promise<void>;
  noteId?: string | undefined;
  accessAllowed?: (() => boolean) | undefined;
  imageViewerScope?: string | undefined;
  codeLineNumbers?: boolean;
  foldLongCode?: boolean;
  previewFootnotes?: boolean;
  resolveTableActions?: ResolveTableActions | undefined;
  onEditTable?: ((offset: number) => void) | undefined;
  resolveLinkEditor?: ResolveLinkEditor | undefined;
  resolveImageResize?: ResolveImageResize | undefined;
  onEditImage?: ((offset: number) => void) | undefined;
  onNavigateHeading?: ((offset: number) => void) | undefined;
}) {
  const [linkError, setLinkError] = useState<string | null>(null);
  usePreviewImages(noteId);
  const cache = useRef<{
    noteId: typeof noteId;
    listTextTargets: typeof listTextTargets;
    openLink: typeof openLink;
    accessAllowed: typeof accessAllowed;
    imageViewerScope: typeof imageViewerScope;
    codeLineNumbers: boolean;
    foldLongCode: boolean;
    previewFootnotes: boolean;
    onEditTable: typeof onEditTable;
    resolveTableActions: typeof resolveTableActions;
    onEditImage: typeof onEditImage;
    resolveImageResize: typeof resolveImageResize;
    resolveLinkEditor: typeof resolveLinkEditor;
    nodes: Map<string, ReactNode>;
  } | null>(null);
  if (
    !cache.current ||
    cache.current.noteId !== noteId ||
    cache.current.listTextTargets !== listTextTargets ||
    cache.current.openLink !== openLink ||
    cache.current.accessAllowed !== accessAllowed ||
    cache.current.imageViewerScope !== imageViewerScope ||
    cache.current.codeLineNumbers !== codeLineNumbers ||
    cache.current.foldLongCode !== foldLongCode ||
    cache.current.previewFootnotes !== previewFootnotes ||
    cache.current.onEditTable !== onEditTable ||
    cache.current.resolveTableActions !== resolveTableActions ||
    cache.current.onEditImage !== onEditImage ||
    cache.current.resolveImageResize !== resolveImageResize ||
    cache.current.resolveLinkEditor !== resolveLinkEditor
  )
    cache.current = { noteId, listTextTargets, openLink, accessAllowed, imageViewerScope, codeLineNumbers, foldLongCode, previewFootnotes, onEditTable, resolveTableActions, onEditImage, resolveImageResize, resolveLinkEditor, nodes: new Map() };
  function nodeView(node: RootContent, key: number, inMath = false, taskItem?: { from: number; label: string }, inLink = false, inFootnoteCard = false, prefix?: ReactNode): ReactNode {
    if (node.type === 'text') {
      const offset = node.position?.start.offset;
      const target = !inFootnoteCard && offset !== undefined ? listTextTargets?.get(offset) : undefined;
      return target ? <PreviewListText key={key} target={target} text={node.value} /> : node.value;
    }
    if (node.type !== 'element') return null;
    inMath ||= isMathRoot(node.properties);
    if (!allowedTags.has(node.tagName) && !(inMath && mathTags.has(node.tagName))) return null;
    if (node.tagName === 'li') {
      const from = node.position?.start.offset;
      const isTask = Array.isArray(node.properties.className) && node.properties.className.includes('task-list-item');
      taskItem = from !== undefined && isTask ? { from, label: node.children.filter(child => child.type !== 'element' || !['ul', 'ol'].includes(child.tagName)).map(textValue).join('').trim().slice(0, 100) } : undefined;
    }
    if (node.tagName === 'div' && Array.isArray(node.properties.className) && node.properties.className.includes(cherryTabClasses.group))
      return <MarkdownPreviewTabs key={`${noteId}:${key}:${node.position?.start.offset}`} nodes={node.children} render={(child, i) => nodeView(child, i, inMath, taskItem, inLink, inFootnoteCard)} />;
    const tableContainer = ['table', 'thead', 'tbody', 'tr'].includes(node.tagName);
    const children = node.children
      .filter((child) => !tableContainer || child.type !== 'text' || child.value.trim() !== '')
      .map((child, index) => nodeView(child, index, inMath, taskItem, inLink || node.tagName === 'a', inFootnoteCard));
    const location = {
      'data-source-start': inFootnoteCard ? undefined : node.position?.start.offset,
      'data-source-end': inFootnoteCard ? undefined : node.position?.end.offset,
    };
    const properties = node.properties;
    if (node.tagName === 'span' && properties.role === 'math' && typeof properties.ariaLabel === 'string') {
      return <PreviewFormula key={key} label={properties.ariaLabel} from={inLink ? undefined : location['data-source-start']}
        to={location['data-source-end']}>{children}</PreviewFormula>;
    }
    if (node.tagName === 'span' && noteId && typeof properties.dataResource === 'string') {
      const id = resourceId(properties.dataResource);
      if (id && inFootnoteCard) return <span key={key}>{typeof properties.dataResourceLabel === 'string' ? properties.dataResourceLabel : '受管图片'}</span>;
      if (id) {
        const parsed = imagePresentationSchema.safeParse({
          width: properties.dataImageWidth || null,
          align: properties.dataImageAlign ?? 'inline',
        });
        const offset = node.position?.start.offset;
        const presentation = parsed.success ? parsed.data : defaultImagePresentation;
        const float = !inLink && imageFloatSide(presentation.align);
        const adjust = onEditImage && offset !== undefined && (
          <VectorButton type="button" className="preview-image-edit" onClick={onEditImage.bind(null, offset)}>调整图片</VectorButton>
        );
        return (
          <span key={key} {...location} className="preview-managed-image">
            <ManagedImage
              key={`${noteId}:${id}`}
              noteId={noteId}
              viewerScope={inLink ? undefined : imageViewerScope}
              id={id}
              label={typeof properties.dataResourceLabel === 'string' ? properties.dataResourceLabel : '受管图片'}
              beginResize={resolveImageResize && offset !== undefined ? resolveImageResize.bind(null, offset) : undefined}
              presentation={presentation} allowFloat={!inLink} floatActions={float ? adjust : undefined}
            />
            {!float && adjust}
          </span>
        );
      }
    }
    if (node.tagName === 'a') {
      const id = typeof properties.href === 'string' ? resourceId(properties.href) : null;
      if (id && inFootnoteCard) return <span key={key}>{children}</span>;
      if (id && noteId)
        return (
          <PreviewResourceLink key={key} noteId={noteId} id={id} title={properties.title} allowed={accessAllowed}>{children}</PreviewResourceLink>
        );
      if (typeof properties.href === 'string' && properties.href.startsWith('#') && isPreviewAnchorId(properties.href.slice(1))) {
        const targetId = !inFootnoteCard && isPreviewAnchorId(properties.id) ? properties.id : undefined;
        const backref = Array.isArray(properties.className) && properties.className.includes('data-footnote-backref');
        if (inFootnoteCard && backref) return null;
        const footnoteLabel = !inFootnoteCard && previewFootnotes && targetId && typeof properties.dataFootnoteLabel === 'string'
          ? properties.dataFootnoteLabel : undefined;
        return (
          <a key={key} {...location} id={targetId} href={properties.href}
            aria-label={footnoteLabel !== undefined ? `脚注 ${textValue(node)}` : typeof properties.ariaLabel === 'string' ? properties.ariaLabel : undefined}
            className={backref ? 'data-footnote-backref' : undefined}
            onClick={backref ? revealFootnoteBacklink : undefined}
            data-preview-footnote-label={footnoteLabel}
            aria-keyshortcuts={footnoteLabel !== undefined ? 'ArrowDown' : undefined}>
            {children}
          </a>
        );
      }
      const url = typeof properties.href === 'string' ? externalMarkdownUrl(properties.href) : null;
      // No href: middle-click, context menus, drag/drop and browser defaults cannot navigate the WebView.
      const offset = node.position?.start.offset;
      return url ? (
        <span key={key}>
        <VectorButton
          {...location}
          type="button"
          role="link"
          className="preview-link"
          title={url}
          onClick={activatePreviewLink.bind(null, openLink, setLinkError, url)}
        >
          {children}
        </VectorButton>
        {!inFootnoteCard && <PreviewLinkActions key={`${offset}:${url}`} url={url} allowed={accessAllowed} resolve={offset === undefined ? undefined : resolveLinkEditor?.bind(null, offset)} />}
        </span>
      ) : (
        <span key={key} {...location} className="preview-disabled-link">
          {children}（链接未启用）
        </span>
      );
    }
    if (node.tagName === 'input' && inFootnoteCard) return <input key={key} type="checkbox" checked={properties.checked === true} disabled />;
    if (node.tagName === 'input')
      return <PreviewTaskCheckbox key={key} itemFrom={taskItem?.from} label={taskItem?.label} checked={properties.checked === true} />;
    if (node.tagName === 'pre') {
      if (inFootnoteCard) return <pre key={key}>{children}</pre>;
      const code = node.children.find(
        (child): child is Element => child.type === 'element' && child.tagName === 'code',
      );
      if (Array.isArray(node.properties.className) && node.properties.className.includes('md-frontmatter') && code) {
        return <div key={key} {...location}><MarkdownMetadata key={noteId} source={code.children.map(textValue).join('')} /></div>;
      }
      const language = code?.properties.dataLanguage;
      if (typeof language === 'string' && language.toLowerCase() === 'mermaid' && code)
        return (
          <div key={key} {...location}>
            <MermaidDiagram key={noteId} source={code.children.map(textValue).join('')} position={node.position?.start} metadata={properties.dataMermaidLayout} />
          </div>
        );
      const text = code?.children.map(textValue).join('') ?? '';
      const lines = codeLineNumbers ? text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').length : 0;
      const body = (
          <pre className={codeLineNumbers ? 'preview-numbered-code' : undefined}>
            {codeLineNumbers && (
              <span className="preview-line-numbers" aria-hidden="true">
                {Array.from({ length: lines }, (_, i) => i + 1).join('\n')}
              </span>
            )}
            {children}
          </pre>
      );
      if (foldLongCode && properties.dataFoldableCode === true) {
        return <FoldablePreviewCode key={`${noteId}:${key}:${location['data-source-start']}`} location={location}
          value={text} language={language} allowed={accessAllowed}>{body}</FoldablePreviewCode>;
      }
      return <div key={key} {...location} className="preview-code">
        {code && <PreviewCodeActions blockFrom={location['data-source-start']} value={text} language={language} allowed={accessAllowed} />}
        {body}
      </div>;
    }
    if (node.tagName === 'table') {
      const offset = node.position?.start.offset;
      const editable =
        !inFootnoteCard && (onEditTable || resolveTableActions) &&
        offset !== undefined &&
        analysis.ast.children.some((child) => child.type === 'table' && child.position?.start.offset === offset);
      return (
        <div key={key} {...location} className="preview-table">
          {editable ? <PreviewTableActions offset={offset} onEditTable={onEditTable} resolve={resolveTableActions}>
            {children}
          </PreviewTableActions> : <table>{children}</table>}
        </div>
      );
    }
    const className = inMath
      ? mathClass(properties.className)
      : Array.isArray(properties.className)
        ? properties.className
            .filter(
              (value) =>
                typeof value === 'string' &&
                (value === cherryColumnClasses.group || value === cherryColumnClasses.item || cherryColumnCountClass.test(value) || cherryTimelineClass.test(value) || /^hljs-[\w-]+$/.test(value) ||
                  /^(?:markdown-auto-toc|cherry-align|cherry-detail(?:__single|__multiple|-body)?|markdown-alert(?:-(?:note|tip|important|warning|caution))?|footnotes|sr-only|task-list-item|contains-task-list|md-image-placeholder)$/.test(
                    value,
                  )),
            )
            .join(' ')
        : undefined;
    const id = !inFootnoteCard && isPreviewAnchorId(properties.id) ? properties.id : undefined;
    return createElement(
      node.tagName,
      {
        key,
        ...location,
        style: cherryStyle(properties),
        ...(id ? { id } : {}),
        ...(className ? { className } : {}),
        ...(node.tagName === 'nav' && properties.ariaLabel === '自动目录' ? { 'aria-label': '自动目录' } : {}),
        ...(inMath
          ? {
              style: Object.fromEntries(
                Object.entries(mathStyle(properties.style) ?? {}).map(([name, value]) => [
                  name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()),
                  value,
                ]),
              ),
              ...Object.fromEntries(
                mathSvgAttributes
                  .filter((name) => properties[name] !== undefined)
                  .map((name) => [name, properties[name]]),
              ),
            }
          : {}),
        ...(node.tagName === 'details' ? { open: properties.open === true } : {}),
        ...(node.tagName === 'ol' && typeof properties.start === 'number' ? { start: properties.start } : {}),
        ...(['th', 'td'].includes(node.tagName) && ['left', 'center', 'right'].includes(String(properties.align))
          ? { align: properties.align }
          : {}),
      },
      ['br', 'hr'].includes(node.tagName) ? undefined : id && /^h[1-6]$/u.test(node.tagName) && node.position?.start.offset !== undefined
        ? <><PreviewHeadingNumber offset={node.position.start.offset} />{children}</> : prefix ? <>{prefix}{children}</> : children,
    );
  }
  const nextCache = new Map<string, ReactNode>();
  let cacheBytes = 0;
  const children = analysis.tree.children.map((node, index) => {
    const signature = analysis.previewKeys?.[index];
    const key = signature ? `${index}:${signature}` : undefined;
    const rendered = key && cache.current!.nodes.has(key) ? cache.current!.nodes.get(key) : nodeView(node, index);
    if (key && nextCache.size < previewCacheLimits.entries && cacheBytes + key.length * 2 <= previewCacheLimits.bytes) {
      nextCache.set(key, rendered);
      cacheBytes += key.length * 2;
    }
    return rendered;
  });
  cache.current.nodes = nextCache;
  return (
    <>
      {linkError && <p role="alert">链接打开失败：{linkError}</p>}
      <PreviewFootnoteDocument snapshot={analysis} renderFootnote={previewFootnotes ? (hash, backlink) => {
        const target = footnoteDefinition(analysis.tree, hash);
        if (!target) return null;
        const first = target.children.findIndex(node => node.type === 'element' || node.type === 'text' && /\S/u.test(node.value));
        const inlineBacklink = target.children[first]?.type === 'element' && target.children[first].tagName === 'p';
        return <>{!inlineBacklink && backlink}{target.children.map((node, index) =>
          nodeView(node, index, false, undefined, false, true, inlineBacklink && index === first ? backlink : undefined))}</>;
      } : undefined}
        className="markdown-preview-body"
        data-cache-entries={nextCache.size}
        data-cache-bytes={cacheBytes}
        onClick={(event) => {
          const link = (event.target as HTMLElement).closest<HTMLAnchorElement>(
            'a[href^="#markdown-preview-heading-"]',
          );
          if (!link || !event.currentTarget.contains(link)) return;
          event.preventDefault();
          const id = link.getAttribute('href')!.slice(1),
            offset = Number(id.slice('markdown-preview-heading-'.length));
          if (!analysis.derived?.outline.some((entry) => entry.start === offset)) return;
          if (onNavigateHeading) {
            onNavigateHeading(offset);
            return;
          }
          const target = event.currentTarget.querySelector<HTMLElement>(`[id="${id}"]`);
          revealPreviewTarget(target);
          target?.scrollIntoView({ block: 'start' });
          target?.setAttribute('tabindex', '-1');
          target?.focus({ preventScroll: true });
        }}
      >
        {children}
      </PreviewFootnoteDocument>
    </>
  );
});
