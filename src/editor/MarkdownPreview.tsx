import { VectorButton } from '../ui/VectorButton';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { WorkspaceStore } from '../state/workspace';
import type { MarkdownParseResult } from '../services/markdownPipeline';
import { createMarkdownAnalyzer } from '../services/markdownPreviewClient';
import type { ResolveVersionedImageResize } from './usePreviewImageWidth';
import type { ResolveVersionedLinkEditor } from './PreviewObjectActions';
import { MermaidSourceNavigation, type LocateMermaidSource } from './mermaidSourceNavigation';
import { headingNumbers, PreviewHeadingNumbers } from './previewHeadingNumbers';
import { PreviewTaskEditing, type SetPreviewTask } from './previewTaskEditing';
import type { ResolveVersionedTableActions } from './PreviewTableActions';
import { MarkdownPreviewContent } from './MarkdownPreviewContent';
export { MarkdownPreviewContent } from './MarkdownPreviewContent';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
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

export function MarkdownPreview({
  store,
  onAnalysis,
  renderContent = true,
  codeLineNumbers = false,
  numberHeadings = false,
  onEditTable,
  resolveTableActions,
  onEditImage,
  resolveImageResize,
  enableImageViewer = false,
  resolveLinkEditor,
  onNavigateHeading,
  onNavigateMermaid,
  onSetTask,
}: {
  store: WorkspaceStore;
  onAnalysis?: (result: MarkdownParseResult | null) => void;
  renderContent?: boolean;
  codeLineNumbers?: boolean;
  numberHeadings?: boolean;
  resolveTableActions?: ResolveVersionedTableActions | undefined;
  onEditTable?: ((offset: number, version: number) => void) | undefined;
  resolveLinkEditor?: ResolveVersionedLinkEditor | undefined;
  resolveImageResize?: ResolveVersionedImageResize | undefined;
  enableImageViewer?: boolean;
  onEditImage?: ((offset: number, version: number) => void) | undefined;
  onSetTask?: SetPreviewTask | undefined;
  onNavigateMermaid?: ((position: Parameters<LocateMermaidSource>[0]) => void) | undefined;
  onNavigateHeading?: ((offset: number, version: number) => void) | undefined;
}) {
  const session = useStore(store, (state) => state.session);
  const source = useStore(store, (state) =>
    state.draft?.content.format === 'markdown' ? state.draft.content.source : '',
  );
  const closing = useStore(store, (state) => state.closing);
  const localVersion = useStore(store, (state) => state.session?.localVersion ?? 0);
  const [result, setResult] = useState<{ sessionId: string; parsed: MarkdownParseResult } | null>(null);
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
            setResult({ sessionId: session.sessionId, parsed: next });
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

  const currentResult = result && result.sessionId === session?.sessionId ? result.parsed : null;
  const updating = currentResult?.localVersion !== localVersion;
  const outline = currentResult?.analysis.derived?.outline;
  const numbers = useMemo(() => numberHeadings && outline ? headingNumbers(outline) : null, [numberHeadings, outline]);
  const resize = useMemo(() => resolveImageResize && !updating
    ? (offset: number) => resolveImageResize(offset, localVersion) : undefined,
    [resolveImageResize, localVersion, updating]);
  const editImage = useMemo(() => onEditImage && !updating ? editPreviewTable.bind(null, onEditImage, localVersion) : undefined,
    [onEditImage, localVersion, updating]);
  const editTable = useMemo(() => onEditTable && !updating ? editPreviewTable.bind(null, onEditTable, localVersion) : undefined,
    [onEditTable, localVersion, updating]);
  const resolveLink = useMemo(() => resolveLinkEditor && !updating ? (offset: number) => resolveLinkEditor(offset, localVersion) : undefined,
    [resolveLinkEditor, localVersion, updating]);
  const locateMermaid = useMemo<LocateMermaidSource | null>(() =>
    onNavigateMermaid && session && !updating ? position => {
      const state = store.getState();
      if (!state.closing && state.session === session && session.localVersion === localVersion) onNavigateMermaid(position);
    } : null, [store, onNavigateMermaid, session, localVersion, updating]);
  const renderedVersion = currentResult?.localVersion;
  const sessionId = session?.sessionId;
  const tableActions = useMemo(() => resolveTableActions && sessionId && renderedVersion !== undefined
    ? (offset: number) => resolveTableActions(offset, renderedVersion, sessionId) : undefined,
    [resolveTableActions, renderedVersion, sessionId]);
  const editTask = useMemo(() => onSetTask && session && renderedVersion !== undefined && source.length <= 262144
    ? (task: Parameters<SetPreviewTask>[0]) => {
      if (store.getState().session === session) onSetTask(task, renderedVersion);
    } : null, [onSetTask, renderedVersion, session, source.length, store]);
  return (
    <section className="markdown-preview" aria-label="Markdown 预览" aria-busy={!error && updating}>
      <div className="preview-status" role="status">
        <span className="preview-state">{error ? '预览不可用' : updating ? '正在更新预览…' : '预览已更新'}</span>
        <span>CommonMark / GFM · {editTask ? '可切换任务状态' : '任务状态只读'}</span>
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
            <MermaidSourceNavigation value={locateMermaid}>
              <PreviewHeadingNumbers value={numbers}>
                <PreviewTaskEditing value={editTask}>
                  <MarkdownPreviewContent
                    analysis={currentResult.analysis}
                    noteId={session?.noteId}
                    accessAllowed={accessAllowed.current}
                    imageViewerScope={enableImageViewer && !closing && !updating && session ? `${session.sessionId}:${currentResult.localVersion}` : undefined}
                    codeLineNumbers={codeLineNumbers}
                    resolveLinkEditor={resolveLink}
                    resolveImageResize={resize}
                    onEditImage={editImage}
                    onNavigateHeading={
                      onNavigateHeading
                        ? editPreviewTable.bind(null, onNavigateHeading, currentResult.localVersion)
                        : undefined
                    }
                    onEditTable={editTable}
                    resolveTableActions={tableActions}
                  />
                </PreviewTaskEditing>
              </PreviewHeadingNumbers>
            </MermaidSourceNavigation>
          </PreviewBoundary>
        )
      )}
    </section>
  );
}
