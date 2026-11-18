import { MarkdownMetadata } from './MarkdownMetadata';
import { VectorToggle } from '../ui/VectorToggle';
import { VectorDocument } from '../ui/VectorDocument';
import { VectorButton } from '../ui/VectorButton';
import { Component, createElement, memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { Element, RootContent } from 'hast';
import type { WorkspaceStore } from '../state/workspace';
import type { MarkdownAnalysis, MarkdownParseResult } from '../services/markdownPipeline';
import { createMarkdownAnalyzer } from '../services/markdownPreviewClient';
import { previewTags } from '../services/markdownPreviewSchema';
import { externalMarkdownUrl, openMarkdownLink } from '../services/markdownLinks';
import { resourceId } from '../domain/resourceReferences';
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
function editPreviewTable(edit: (offset: number, version: number) => void, version: number, offset: number) {
  edit(offset, version);
}

class PreviewBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { error: string | null; resetKey: string }
> {
  override state = { error: null as string | null, resetKey: '' };
  static getDerivedStateFromProps(props: { resetKey: string }, state: { resetKey: string }) {
    return props.resetKey !== state.resetKey ? { error: null, resetKey: props.resetKey } : null;
  }
  static getDerivedStateFromError(error: unknown) {
    return { error: message(error) };
  }
  override render() {
    return this.state.error ? (
      <p role="alert">预览显示失败：{this.state.error}。源码仍可编辑和保存。</p>
    ) : (
      this.props.children
    );
  }
}

export const MarkdownPreviewContent = memo(function MarkdownPreviewContent({
  analysis,
  openLink = openMarkdownLink,
  noteId,
  accessAllowed,
  codeLineNumbers = false,
  onEditTable,
  onEditImage,
  onNavigateHeading,
}: {
  analysis: MarkdownAnalysis;
  openLink?: (url: string) => Promise<void>;
  noteId?: string | undefined;
  accessAllowed?: (() => boolean) | undefined;
  codeLineNumbers?: boolean;
  onEditTable?: ((offset: number) => void) | undefined;
  onEditImage?: ((offset: number) => void) | undefined;
  onNavigateHeading?: ((offset: number) => void) | undefined;
}) {
  const [linkError, setLinkError] = useState<string | null>(null);
  usePreviewImages(noteId);
  const cache = useRef<{
    noteId: typeof noteId;
    openLink: typeof openLink;
    accessAllowed: typeof accessAllowed;
    codeLineNumbers: boolean;
    onEditTable: typeof onEditTable;
    onEditImage: typeof onEditImage;
    nodes: Map<string, ReactNode>;
  } | null>(null);
  if (
    !cache.current ||
    cache.current.noteId !== noteId ||
    cache.current.openLink !== openLink ||
    cache.current.accessAllowed !== accessAllowed ||
    cache.current.codeLineNumbers !== codeLineNumbers ||
    cache.current.onEditTable !== onEditTable ||
    cache.current.onEditImage !== onEditImage
  )
    cache.current = { noteId, openLink, accessAllowed, codeLineNumbers, onEditTable, onEditImage, nodes: new Map() };
  function nodeView(node: RootContent, key: number, inMath = false): ReactNode {
    if (node.type === 'text') return node.value;
    if (node.type !== 'element') return null;
    inMath ||= isMathRoot(node.properties);
    if (!allowedTags.has(node.tagName) && !(inMath && mathTags.has(node.tagName))) return null;
    const tableContainer = ['table', 'thead', 'tbody', 'tr'].includes(node.tagName);
    const children = node.children
      .filter((child) => !tableContainer || child.type !== 'text' || child.value.trim() !== '')
      .map((child, index) => nodeView(child, index, inMath));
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
              noteId={noteId}
              id={id}
              label={typeof properties.dataResourceLabel === 'string' ? properties.dataResourceLabel : '受管图片'}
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
      return url ? (
        <VectorButton
          key={key}
          {...location}
          type="button"
          role="link"
          className="preview-link"
          title={url}
          onClick={activatePreviewLink.bind(null, openLink, setLinkError, url)}
        >
          {children}
        </VectorButton>
      ) : (
        <span key={key} {...location} className="preview-disabled-link">
          {children}（链接未启用）
        </span>
      );
    }
    if (node.tagName === 'input')
      return (
        <VectorToggle
          key={key}
          {...location}
          type="checkbox"
          disabled
          checked={properties.checked === true}
          aria-label="只读任务状态"
        />
      );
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
            <MermaidDiagram source={code.children.map(textValue).join('')} />
          </div>
        );
      const text = codeLineNumbers && code ? code.children.map(textValue).join('') : '';
      const lines = codeLineNumbers ? text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').length : 0;
      return (
        <div key={key} {...location} className="preview-code">
          {typeof language === 'string' && language && <div className="preview-language">{language}</div>}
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
        onEditTable &&
        offset !== undefined &&
        analysis.ast.children.some((child) => child.type === 'table' && child.position?.start.offset === offset);
      return (
        <div key={key} {...location} className="preview-table">
          {editable && (
            <VectorButton type="button" className="preview-table-edit" onClick={onEditTable.bind(null, offset)}>
              编辑表格
            </VectorButton>
          )}
          <table>{children}</table>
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
      ['br', 'hr'].includes(node.tagName) ? undefined : children,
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

export function MarkdownPreview({
  store,
  onAnalysis,
  renderContent = true,
  codeLineNumbers = false,
  onEditTable,
  onEditImage,
  onNavigateHeading,
}: {
  store: WorkspaceStore;
  onAnalysis?: (result: MarkdownParseResult | null) => void;
  renderContent?: boolean;
  codeLineNumbers?: boolean;
  onEditTable?: ((offset: number, version: number) => void) | undefined;
  onEditImage?: ((offset: number, version: number) => void) | undefined;
  onNavigateHeading?: ((offset: number, version: number) => void) | undefined;
}) {
  const session = useStore(store, (state) => state.session);
  const source = useStore(store, (state) =>
    state.draft?.content.format === 'markdown' ? state.draft.content.source : '',
  );
  const localVersion = useStore(store, (state) => state.session?.localVersion ?? 0);
  const [result, setResult] = useState<MarkdownParseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const analyzer = useRef<ReturnType<typeof createMarkdownAnalyzer> | null>(null);
  const accessAllowed = useRef(() => !store.getState().closing);

  useEffect(() => {
    try {
      analyzer.current = createMarkdownAnalyzer({ latest: true });
    } catch (error) {
      setError(message(error));
    }
    return () => {
      analyzer.current?.dispose();
      analyzer.current = null;
    };
  }, [attempt]);

  useEffect(() => {
    let cancelled = false;
    onAnalysis?.(null);
    const current = () => !cancelled && store.getState().session === session && session?.localVersion === localVersion;
    const timer = setTimeout(() => {
      if (!session || !analyzer.current) return;
      setError(null);
      void analyzer.current
        .analyze({ noteId: session.noteId, localVersion, source }, current)
        .then((next) => {
          if (current() && next.noteId === session.noteId && next.localVersion === localVersion) {
            setResult(next);
            onAnalysis?.(next);
          }
        })
        .catch((error) => {
          if (current()) {
            setError(message(error));
            onAnalysis?.(null);
          }
        });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [store, session, source, localVersion, attempt, onAnalysis]);

  const currentResult = result?.noteId === session?.noteId ? result : null;
  const updating = currentResult?.localVersion !== localVersion;
  return (
    <section className="markdown-preview" aria-label="Markdown 预览" aria-busy={!error && updating}>
      <div className="preview-status" role="status">
        <span className="preview-state">{error ? '预览不可用' : updating ? '正在更新预览…' : '预览已更新'}</span>
        <span>CommonMark / GFM · 任务状态只读</span>
      </div>
      <details className="preview-limits">
        <summary>预览范围与安全降级</summary>
        <p>
          支持 CommonMark、GFM、公式、脚注、Mermaid，以及 Cherry
          的颜色、字号、上下标、下划线、高亮、提示面板与段落对齐。Front Matter 显示为元数据面板，隐藏分隔符，字段保持原文；HTML
          和未知扩展按原文显示；图表渲染失败时保留代码并显示错误。代码高亮限单块 16,384、每篇 65,536 个 UTF-16
          单元，超预算保留完整纯文本。仅加载本篇明确关联的受管 PNG/JPEG；附件由用户另存副本。远程、相对、file:
          及其他未知图片显示地址占位，不请求网络或相邻文件。HTTP/HTTPS 链接交给系统浏览器。
        </p>
      </details>
      {error ? (
        <div role="alert" className="preview-error">
          预览解析失败：{error}。源码仍可编辑和保存。
          <VectorButton
            type="button"
            onClick={() => {
              setError(null);
              setAttempt((value) => value + 1);
            }}
          >
            重试预览
          </VectorButton>
        </div>
      ) : (
        renderContent &&
        currentResult && (
          <PreviewBoundary resetKey={`${session?.sessionId}:${currentResult.localVersion}:${attempt}`}>
            <MarkdownPreviewContent
              analysis={currentResult.analysis}
              noteId={session?.noteId}
              accessAllowed={accessAllowed.current}
              codeLineNumbers={codeLineNumbers}
              onEditImage={
                onEditImage && !updating
                  ? editPreviewTable.bind(null, onEditImage, currentResult.localVersion)
                  : undefined
              }
              onNavigateHeading={
                onNavigateHeading
                  ? editPreviewTable.bind(null, onNavigateHeading, currentResult.localVersion)
                  : undefined
              }
              onEditTable={
                onEditTable && !updating
                  ? editPreviewTable.bind(null, onEditTable, currentResult.localVersion)
                  : undefined
              }
            />
          </PreviewBoundary>
        )
      )}
    </section>
  );
}
