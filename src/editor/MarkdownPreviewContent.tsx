import { PreviewCodeActions, PreviewLinkActions, type ResolveLinkEditor } from './PreviewObjectActions';
import { MarkdownMetadata } from './MarkdownMetadata';
import { PreviewHeadingNumber } from './PreviewHeadingNumber';
import { PreviewTaskCheckbox } from './PreviewTaskCheckbox';
import { VectorButton } from '../ui/VectorButton';
import { VectorDocument } from '../ui/VectorDocument';
import { PreviewTableActions, type ResolveTableActions } from './PreviewTableActions';
import { createElement, memo, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Element, RootContent } from 'hast';
import type { MarkdownAnalysis } from '../services/markdownPipeline';
import { previewTags } from '../services/markdownPreviewSchema';
import { externalMarkdownUrl, openMarkdownLink } from '../services/markdownLinks';
import { resourceId } from '../domain/resourceReferences';
import type { ResolveImageResize } from './usePreviewImageWidth';
import { ManagedAttachment, ManagedImage } from './ManagedResource';
import { managedImageCache } from '../services/resourceResolver';
import { previewCacheLimits } from '../services/markdownPreviewCache';
import { MermaidDiagram } from './MermaidDiagram';
import { isMathRoot, mathClass, mathStyle, mathTags, mathSvgAttributes } from '../services/markdownMath';
import { cherryStyle } from '../services/cherryStyles';
import 'katex/dist/katex.min.css';
import { defaultImagePresentation, imagePresentationSchema } from '../domain/markdownImagePresentation';

const allowedTags = new Set(previewTags);
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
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
async function activatePreviewLink(
  openLink: (url: string) => Promise<void>,
  setError: (error: string | null) => void,
  value: string,
) {
  setError(null);
  try {
    await openLink(value);
  } catch (error) {
    setError(message(error));
  }
}
export const MarkdownPreviewContent = memo(function MarkdownPreviewContent({
  analysis,
  openLink = openMarkdownLink,
  noteId,
  accessAllowed,
  imageViewerScope,
  codeLineNumbers = false,
  onEditTable,
  resolveTableActions,
  onEditImage,
  resolveImageResize,
  resolveLinkEditor,
  onNavigateHeading,
}: {
  analysis: MarkdownAnalysis;
  openLink?: (url: string) => Promise<void>;
  noteId?: string | undefined;
  accessAllowed?: (() => boolean) | undefined;
  imageViewerScope?: string | undefined;
  codeLineNumbers?: boolean;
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
    openLink: typeof openLink;
    accessAllowed: typeof accessAllowed;
    imageViewerScope: typeof imageViewerScope;
    codeLineNumbers: boolean;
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
    cache.current.openLink !== openLink ||
    cache.current.accessAllowed !== accessAllowed ||
    cache.current.imageViewerScope !== imageViewerScope ||
    cache.current.codeLineNumbers !== codeLineNumbers ||
    cache.current.onEditTable !== onEditTable ||
    cache.current.resolveTableActions !== resolveTableActions ||
    cache.current.onEditImage !== onEditImage ||
    cache.current.resolveImageResize !== resolveImageResize ||
    cache.current.resolveLinkEditor !== resolveLinkEditor
  )
    cache.current = { noteId, openLink, accessAllowed, imageViewerScope, codeLineNumbers, onEditTable, resolveTableActions, onEditImage, resolveImageResize, resolveLinkEditor, nodes: new Map() };
  function nodeView(node: RootContent, key: number, inMath = false, taskItem?: { from: number; label: string }, inLink = false): ReactNode {
    if (node.type === 'text') return node.value;
    if (node.type !== 'element') return null;
    inMath ||= isMathRoot(node.properties);
    if (!allowedTags.has(node.tagName) && !(inMath && mathTags.has(node.tagName))) return null;
    if (node.tagName === 'li') {
      const from = node.position?.start.offset;
      const isTask = Array.isArray(node.properties.className) && node.properties.className.includes('task-list-item');
      taskItem = from !== undefined && isTask ? { from, label: node.children.filter(child => child.type !== 'element' || !['ul', 'ol'].includes(child.tagName)).map(textValue).join('').trim().slice(0, 100) } : undefined;
    }
    const tableContainer = ['table', 'thead', 'tbody', 'tr'].includes(node.tagName);
    const children = node.children
      .filter((child) => !tableContainer || child.type !== 'text' || child.value.trim() !== '')
      .map((child, index) => nodeView(child, index, inMath, taskItem, inLink || node.tagName === 'a'));
    const location = {
      'data-source-start': node.position?.start.offset,
      'data-source-end': node.position?.end.offset,
    };
    const properties = node.properties;
    if (node.tagName === 'span' && noteId && typeof properties.dataResource === 'string') {
      const id = resourceId(properties.dataResource);
      if (id) {
        const parsed = imagePresentationSchema.safeParse({
          width: properties.dataImageWidth || null,
          align: properties.dataImageAlign ?? 'inline',
        });
        const offset = node.position?.start.offset;
        return (
          <span key={key} {...location} className="preview-managed-image">
            <ManagedImage
              key={`${noteId}:${id}`}
              noteId={noteId}
              viewerScope={inLink ? undefined : imageViewerScope}
              id={id}
              label={typeof properties.dataResourceLabel === 'string' ? properties.dataResourceLabel : '受管图片'}
              beginResize={resolveImageResize && offset !== undefined ? resolveImageResize.bind(null, offset) : undefined}
              presentation={parsed.success ? parsed.data : defaultImagePresentation}
            />
            {onEditImage && offset !== undefined && (
              <VectorButton type="button" className="preview-image-edit" onClick={onEditImage.bind(null, offset)}>
                调整图片
              </VectorButton>
            )}
          </span>
        );
      }
    }
    if (node.tagName === 'a') {
      const id = typeof properties.href === 'string' ? resourceId(properties.href) : null;
      if (id && noteId)
        return (
          <ManagedAttachment key={key} noteId={noteId} id={id} allowed={accessAllowed}>
            {children}
          </ManagedAttachment>
        );
      if (typeof properties.href === 'string' && /^#markdown-preview-[\w-]+$/.test(properties.href)) {
        const targetId =
          typeof properties.id === 'string' && /^markdown-preview-[\w-]+$/.test(properties.id)
            ? properties.id
            : undefined;
        return (
          <a
            key={key}
            {...location}
            id={targetId}
            href={properties.href}
            aria-label={typeof properties.ariaLabel === 'string' ? properties.ariaLabel : undefined}
            className={
              Array.isArray(properties.className) && properties.className.includes('data-footnote-backref')
                ? 'data-footnote-backref'
                : undefined
            }
          >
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
        <PreviewLinkActions key={`${offset}:${url}`} url={url} allowed={accessAllowed} resolve={offset === undefined ? undefined : resolveLinkEditor?.bind(null, offset)} />
        </span>
      ) : (
        <span key={key} {...location} className="preview-disabled-link">
          {children}（链接未启用）
        </span>
      );
    }
    if (node.tagName === 'input')
      return <PreviewTaskCheckbox key={key} itemFrom={taskItem?.from} label={taskItem?.label} checked={properties.checked === true} />;
    if (node.tagName === 'pre') {
      const code = node.children.find(
        (child): child is Element => child.type === 'element' && child.tagName === 'code',
      );
      if (Array.isArray(node.properties.className) && node.properties.className.includes('md-frontmatter') && code) {
        return <div key={key} {...location}><MarkdownMetadata source={code.children.map(textValue).join('')} /></div>;
      }
      const language = code?.properties.dataLanguage;
      if (typeof language === 'string' && language.toLowerCase() === 'mermaid' && code)
        return (
          <div key={key} {...location}>
            <MermaidDiagram source={code.children.map(textValue).join('')} position={node.position?.start} />
          </div>
        );
      const text = code?.children.map(textValue).join('') ?? '';
      const lines = codeLineNumbers ? text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').length : 0;
      return (
        <div key={key} {...location} className="preview-code">
          {code && <PreviewCodeActions value={text} language={language} allowed={accessAllowed} />}
          <pre className={codeLineNumbers ? 'preview-numbered-code' : undefined}>
            {codeLineNumbers && (
              <span className="preview-line-numbers" aria-hidden="true">
                {Array.from({ length: lines }, (_, i) => i + 1).join('\n')}
              </span>
            )}
            {children}
          </pre>
        </div>
      );
    }
    if (node.tagName === 'table') {
      const offset = node.position?.start.offset;
      const editable =
        (onEditTable || resolveTableActions) &&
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
                (/^hljs-[\w-]+$/.test(value) ||
                  /^(?:markdown-auto-toc|cherry-align|markdown-alert(?:-(?:note|tip|important|warning|caution))?|footnotes|sr-only|task-list-item|contains-task-list|md-image-placeholder)$/.test(
                    value,
                  )),
            )
            .join(' ')
        : undefined;
    const id =
      typeof properties.id === 'string' && /^markdown-preview-[\w-]+$/.test(properties.id) ? properties.id : undefined;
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
        ...(node.tagName === 'ol' && typeof properties.start === 'number' ? { start: properties.start } : {}),
        ...(['th', 'td'].includes(node.tagName) && ['left', 'center', 'right'].includes(String(properties.align))
          ? { align: properties.align }
          : {}),
      },
      ['br', 'hr'].includes(node.tagName) ? undefined : id && /^h[1-6]$/u.test(node.tagName) && node.position?.start.offset !== undefined
        ? <><PreviewHeadingNumber offset={node.position.start.offset} />{children}</> : children,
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
      <VectorDocument as="article"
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
          target?.scrollIntoView({ block: 'start' });
          target?.setAttribute('tabindex', '-1');
          target?.focus({ preventScroll: true });
        }}
      >
        {children}
      </VectorDocument>
    </>
  );
});
