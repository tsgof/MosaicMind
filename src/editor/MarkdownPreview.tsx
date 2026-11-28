import { videoCoverTargets } from '../application/markdownVideoCover';
import { VideoCoverEditing, type ResolveVideoCover } from './videoCoverEditing';
import { MarkdownMetadataScope, type ResolveMetadataEdit } from './markdownMetadataScope';
import type { MermaidLayout } from '../domain/mermaidLayout';
import { mermaidLayoutRange } from '../application/markdownMermaidLayout';
import { queryMarkdownCodeBodies } from '../application/markdownCodeBody';
import { CodeBodyScope, type CodeBodyScopeValue } from './PreviewCodeBodyButton';
import type { ResolveCodeBody } from './previewCodeBodyEditing';
import { usePreviewCodeBody } from './usePreviewCodeBody';
import { queryMarkdownCodeLanguages } from '../application/markdownCodeLanguage';
import { CodeLanguageScope, type CodeLanguageScopeValue, type ResolveCodeLanguage } from './PreviewCodeLanguage';
import { markdownListTextTargets } from '../application/markdownListText';
import { PreviewListTextScope, PreviewListTextStatus } from './PreviewListText';
import { useListTextEditing, type ResolveListText } from './useListTextEditing';
import { PreviewTableCellEditing } from './previewTableCellEditing';
import { usePreviewInlineCell } from './usePreviewInlineCell';
import { VectorButton } from '../ui/VectorButton';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { WorkspaceStore } from '../state/workspace';
import type { MarkdownParseResult } from '../services/markdownPipeline';
import { createMarkdownAnalyzer } from '../services/markdownPreviewClient';
import type { ResolveVersionedImageResize } from './usePreviewImageWidth';
import type { ResolveVersionedLinkEditor } from './PreviewObjectActions';
import { MermaidSourceNavigation, type ApplyMermaidLayout, type LocateMermaidSource } from './mermaidSourceNavigation';
import { headingNumbers, PreviewHeadingNumbers } from './previewHeadingNumbers';
import { PreviewTaskEditing, type SetPreviewTask } from './previewTaskEditing';
import type { ResolveVersionedTableActions } from './PreviewTableActions';
import { PreviewFormulaScope } from './previewFormulaScope';
import { markdownFormulaSources } from '../services/markdownFormulaSource';
import { ExternalVideoScope } from './externalVideoScope';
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
  tabMovesFocus = false,
  onEditTable,
  resolveTableActions,
  onEditImage,
  resolveImageResize,
  resolveVideoCover,
  enableImageViewer = false,
  resolveMetadataEdit,
  enableFormulaCopy = false,
  resolveLinkEditor,
  onNavigateHeading,
  onNavigateMermaid,
  onApplyMermaidLayout,
  onSetTask,
  listText,
  codeLanguage,
  codeBody,
}: {
  store: WorkspaceStore;
  onAnalysis?: (result: MarkdownParseResult | null, error?: string) => void;
  renderContent?: boolean;
  codeLineNumbers?: boolean;
  numberHeadings?: boolean;
  tabMovesFocus?: boolean;
  resolveTableActions?: ResolveVersionedTableActions | undefined;
  onEditTable?: ((offset: number, version: number) => void) | undefined;
  resolveLinkEditor?: ResolveVersionedLinkEditor | undefined;
  resolveVideoCover?: ResolveVideoCover | undefined;
  resolveImageResize?: ResolveVersionedImageResize | undefined;
  enableImageViewer?: boolean;
  resolveMetadataEdit?: ResolveMetadataEdit | undefined;
  enableFormulaCopy?: boolean;
  onEditImage?: ((offset: number, version: number) => void) | undefined;
  onSetTask?: SetPreviewTask | undefined;
  listText?: ResolveListText | undefined;
  codeLanguage?: ResolveCodeLanguage | undefined;
  codeBody?: ResolveCodeBody | undefined;
  onApplyMermaidLayout?: ApplyMermaidLayout | undefined;
  onNavigateMermaid?: ((position: Parameters<LocateMermaidSource>[0]) => void) | undefined;
  onNavigateHeading?: ((offset: number, version: number) => void) | undefined;
}) {
  const session = useStore(store, (state) => state.session);
  const source = useStore(store, (state) =>
    state.draft?.content.format === 'markdown' ? state.draft.content.source : '',
  );
  const closing = useStore(store, (state) => state.closing);
  const localVersion = useStore(store, (state) => state.session?.localVersion ?? 0);
  const revision = useStore(store, (state) => state.session?.baseRevision);
  const [result, setResult] = useState<{ sessionId: string; source: string; parsed: MarkdownParseResult } | null>(null);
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
      if (!session) return;
      if (!analyzer.current) { onAnalysis?.(null, '无法启动 Markdown 分析。'); return; }
      setError(null);
      void analyzer.current
        .analyze({ noteId: session.noteId, localVersion, source }, current)
        .then((next) => {
          if (current() && next.noteId === session.noteId && next.localVersion === localVersion) {
            setResult({ sessionId: session.sessionId, source, parsed: next });
            onAnalysis?.(next);
          }
        })
        .catch((error) => {
          if (current()) {
            setError(message(error));
            onAnalysis?.(null, message(error));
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
  const externalVideoScope = useMemo(() => {
    if (!renderContent || closing || updating || !session || !result || !currentResult) return null;
    return { key: `${session.sessionId}:${currentResult.localVersion}`, current: () => {
      const state = store.getState();
      return !state.closing && state.session === session && state.session.localVersion === currentResult.localVersion &&
        state.draft?.content.format === 'markdown' && state.draft.content.source === result.source;
    } };
  }, [renderContent, closing, updating, session, result, currentResult, store]);
  const formulaScope = useMemo(() => {
    if (!enableFormulaCopy || !renderContent || closing || !session || !result || !currentResult) return null;
    const { source: pinned } = result;
    return {
      targets: markdownFormulaSources(currentResult.analysis.ast, pinned),
      canCopy() {
        const state = store.getState();
        return !state.closing && state.session === session && session.localVersion === currentResult.localVersion &&
          state.draft?.content.format === 'markdown' && state.draft.content.source === pinned;
      },
    };
  }, [enableFormulaCopy, renderContent, closing, session, result, currentResult, store]);
  const coverEditing = useMemo(() => {
    if (!resolveVideoCover || closing || updating || !session || !currentResult || source.length > 262144 || !source.includes('mosaicmind:media:video/mp4')) return null;
    const { ast, exportTargets } = currentResult.analysis;
    const offsets = new Set(videoCoverTargets(source, ast, exportTargets?.targets).map(video => video.videoFrom));
    return offsets.size ? { has: (from: number) => offsets.has(from), open: (from: number) => resolveVideoCover(from, session.sessionId, localVersion) } : null;
  }, [resolveVideoCover, closing, updating, session, currentResult, source, localVersion]);
  const outline = currentResult?.analysis.derived?.outline;
  const numbers = useMemo(() => numberHeadings && outline ? headingNumbers(outline) : null, [numberHeadings, outline]);
  const renderedVersion = currentResult?.localVersion;
  // Keep the displayed snapshot's actions mounted. The handlers reject stale versions at invocation.
  const resize = useMemo(() => resolveImageResize && renderedVersion !== undefined
    ? (offset: number) => resolveImageResize(offset, renderedVersion) : undefined,
    [resolveImageResize, renderedVersion]);
  const editImage = useMemo(() => onEditImage && renderedVersion !== undefined ? editPreviewTable.bind(null, onEditImage, renderedVersion) : undefined,
    [onEditImage, renderedVersion]);
  const editTable = useMemo(() => onEditTable && renderedVersion !== undefined ? editPreviewTable.bind(null, onEditTable, renderedVersion) : undefined,
    [onEditTable, renderedVersion]);
  const resolveLink = useMemo(() => resolveLinkEditor && renderedVersion !== undefined ? (offset: number) => resolveLinkEditor(offset, renderedVersion) : undefined,
    [resolveLinkEditor, renderedVersion]);
  const mermaidScope = useMemo(() => {
    const version = currentResult?.localVersion;
    const canCopy = () => {
      const state = store.getState();
      return !state.closing && !!session && state.session === session && session.localVersion === version;
    };
    const locate: LocateMermaidSource | null = onNavigateMermaid ? position => {
      if (canCopy()) onNavigateMermaid(position);
    } : null;
    const edit = onApplyMermaidLayout && session && version !== undefined;
    const layoutTargets = new Set<number>();
    if (edit && currentResult && result && result.source.length <= 262144) for (const node of currentResult.analysis.ast.children) {
      const from = node.position?.start.offset, to = node.position?.end.offset;
      if (node.type === 'code' && node.lang?.toLowerCase() === 'mermaid' && node.position?.start.column === 1 &&
        from !== undefined && to !== undefined && mermaidLayoutRange(result.source, from, to)) layoutTargets.add(from);
    }
    return { locate, canCopy, layoutReady: !updating, ...(edit ? { layoutTargets, editLayout(from: number, layout: MermaidLayout) {
      if (!canCopy()) throw new Error('图表预览已过期，请等更新后重试。');
      onApplyMermaidLayout(from, layout, session.sessionId, version);
    } } : {}) };
  }, [store, onNavigateMermaid, onApplyMermaidLayout, session, currentResult, result, updating]);
  const listEditing = useListTextEditing(store, session, localVersion, revision, renderedVersion, closing ? undefined : listText);
  const listEnabled = !!listText;
  const listTextTargets = useMemo(() => listEnabled && result && currentResult ? new Map(
    markdownListTextTargets(result.source, currentResult.analysis.ast).map(target => [target.textOffset, target]),
  ) : undefined, [currentResult, listEnabled, result]);
  const sessionId = session?.sessionId;
  const metadataScope = useMemo(() => resolveMetadataEdit ? {
    begin: !closing && !updating && sessionId && renderedVersion !== undefined
      ? (raw: string) => resolveMetadataEdit(raw, sessionId, renderedVersion) : null,
  } : null, [resolveMetadataEdit, closing, updating, sessionId, renderedVersion]);
  const codeLanguageScope = useMemo<CodeLanguageScopeValue | null>(() => {
    if (!codeLanguage || closing || !result || !currentResult || !sessionId || renderedVersion === undefined) return null;
    return {
      targets: new Map(queryMarkdownCodeLanguages(result.source, currentResult.analysis.ast).map(target => [target.blockFrom, target])),
      begin: target => codeLanguage(target, sessionId, renderedVersion),
    };
  }, [closing, codeLanguage, currentResult, renderedVersion, result, sessionId]);
  const liveCode = usePreviewCodeBody(session, localVersion, renderedVersion, closing ? undefined : codeBody);
  const codeBodyScope = useMemo<CodeBodyScopeValue | null>(() => {
    if (!codeBody || closing || !result || !currentResult) return null;
    return { targets: new Map(queryMarkdownCodeBodies(result.source, currentResult.analysis.ast).map(target => [target.blockFrom, target])),
      ready: !updating, open: liveCode.start };
  }, [closing, codeBody, currentResult, result, liveCode.start, updating]);
  const tableActions = useMemo(() => resolveTableActions && sessionId && renderedVersion !== undefined
    ? (offset: number, nested?: boolean, tapd?: boolean) => resolveTableActions(offset, renderedVersion, sessionId, nested, tapd) : undefined,
    [resolveTableActions, renderedVersion, sessionId]);
  const cell = usePreviewInlineCell(store, session, localVersion, {
    enabled: !!resolveTableActions && !closing, tabMovesFocus, renderedVersion, previewFailed: !!error, tableActions,
  });
  const editTask = useMemo(() => onSetTask && session && renderedVersion !== undefined && source.length <= 262144
    ? (task: Parameters<SetPreviewTask>[0]) => {
      if (store.getState().session === session) onSetTask(task, renderedVersion);
    } : null, [onSetTask, renderedVersion, session, source.length, store]);
  return (
    <PreviewTableCellEditing value={cell.begin}>
    <section className="markdown-preview" aria-label="Markdown 预览" aria-busy={!error && updating}>
      <div className="preview-status" role="status">
        <span className="preview-state">{error ? '预览不可用' : updating ? '正在更新预览…' : '预览已更新'}</span>
        {!editTask && <span>任务状态只读</span>}
      </div>
      <details className="preview-limits">
        <summary>预览范围与安全降级</summary>
        <p>
          支持 CommonMark、GFM、公式、脚注、Mermaid，以及 Cherry
          的颜色、字号、上下标、下划线、高亮、提示面板、可折叠详情（+++ 标题，+++ 结束）与段落对齐。Front Matter 显示为元数据面板，隐藏分隔符，字段保持原文；HTML
          和未知扩展按原文显示；图表渲染失败时保留代码并显示错误。代码高亮限单块 16,384、每篇 65,536 个 UTF-16
          单元，超预算保留完整纯文本。仅加载本篇明确关联的受管 PNG/JPEG；音视频须手动加载，其余附件可另存副本。远程、相对、file:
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
          <CodeBodyScope value={codeBodyScope}>
          <CodeLanguageScope value={codeLanguageScope}>
          <PreviewListTextScope value={listEditing}>
          <PreviewBoundary resetKey={`${session?.sessionId}:${currentResult.localVersion}:${attempt}`}>
            <MermaidSourceNavigation value={mermaidScope}>
              <PreviewHeadingNumbers value={numbers}>
                <PreviewTaskEditing value={editTask}>
                    <PreviewFormulaScope value={formulaScope}>
                  <MarkdownMetadataScope value={metadataScope}>
                    <VideoCoverEditing value={coverEditing}>
                    <ExternalVideoScope value={externalVideoScope}>
                    <MarkdownPreviewContent
                      analysis={currentResult.analysis}
                      listTextTargets={listTextTargets}
                      noteId={session?.noteId}
                      accessAllowed={accessAllowed.current}
                      imageViewerScope={enableImageViewer && !closing && !updating && session ? `${session.sessionId}:${currentResult.localVersion}` : undefined}
                      codeLineNumbers={codeLineNumbers}
                      foldLongCode
                      previewFootnotes={!closing && !updating}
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
                    </ExternalVideoScope>
                    </VideoCoverEditing>
                  </MarkdownMetadataScope>
                    </PreviewFormulaScope>
                </PreviewTaskEditing>
              </PreviewHeadingNumbers>
            </MermaidSourceNavigation>
          </PreviewBoundary>
          </PreviewListTextScope>
          </CodeLanguageScope>
          </CodeBodyScope>
        )
      )}
      <PreviewListTextStatus model={listEditing} />
      {cell.entryError && <div role="alert">{cell.entryError}</div>}
      {cell.overlay}
      {liveCode.entryError && <div role="alert">{liveCode.entryError}</div>}
      {liveCode.overlay}
    </section>
    </PreviewTableCellEditing>
  );
}
