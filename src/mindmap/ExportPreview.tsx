import { VectorSelect } from '../ui/VectorSelect';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { useEffect, useState } from 'react';
import type { MindmapDocument } from './domain';
import { generateExport, type Artifact, type ExportTheme, type GeneratedExport } from './export';
import { defaultExportOptions, type ExportOptions } from './exportPlan';
export interface ExportSnapshot {
  document: MindmapDocument;
  format: Artifact['format'];
  selection: string[];
  folds: Record<string, boolean>;
  theme: ExportTheme;
}
export function ExportPreview({
  snapshot,
  onExport,
  onClose,
}: {
  snapshot: ExportSnapshot;
  onExport(result: GeneratedExport): void;
  onClose(): void;
}) {
  const [options, setOptions] = useState<ExportOptions>(() => ({
    ...defaultExportOptions(),
    selection: snapshot.selection,
    folds: snapshot.folds,
  }));
  const [retry, setRetry] = useState(0),
    [result, setResult] = useState<{
      snapshot: ExportSnapshot;
      options: ExportOptions;
      retry: number;
      value: GeneratedExport;
    } | null>(null),
    [error, setError] = useState('');
  const [url, setUrl] = useState<{ result: GeneratedExport; value: string } | null>(null),
    [page, setPage] = useState(0);
  const ready =
    result?.snapshot === snapshot && result.options === options && result.retry === retry ? result.value : null;
  const [zoom, setZoom] = useState(1);
  const [progress, setProgress] = useState('');
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setError('');
    setProgress('');
    setResult(null);
    setPage(0);
    void generateExport(
      snapshot.document,
      snapshot.format,
      snapshot.theme,
      options,
      controller.signal,
      (completed, total) => {
        if (active && !controller.signal.aborted) setProgress(`已生成 ${completed} / ${total} 页`);
      },
    )
      .then((value) => {
        if (active && !controller.signal.aborted) setResult({ snapshot, options, retry, value });
      })
      .catch((e: unknown) => {
        if (active && !controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [snapshot, options, retry]);
  useEffect(() => {
    if (!ready || ready.previews.length) {
      setUrl(null);
      return;
    }
    const mime = ready.artifact.format === 'svg' ? 'image/svg+xml' : `image/${ready.artifact.format}`;
    const next = URL.createObjectURL(new Blob([new Uint8Array(ready.artifact.data)], { type: mime }));
    setUrl({ result: ready, value: next });
    return () => URL.revokeObjectURL(next);
  }, [ready]);
  const previewUrl = ready?.previews[page] || (url?.result === ready ? url?.value : '');
  const change = <K extends keyof ExportOptions>(key: K, value: ExportOptions[K]) =>
    setOptions((o) => ({ ...o, [key]: value }));
  return (
    <section className="map-export-preview" aria-label="导出预览与设置">
      <header>
        <VectorCopy as="h3">导出预览 · {snapshot.format.toUpperCase()}</VectorCopy>
        <VectorButton type="button" onClick={onClose}>
          关闭导出预览
        </VectorButton>
      </header>
      <VectorCopy as="p">
        使用打开预览时的固定快照；可继续编辑导图，后续修改不进入本次文件。范围和纸张变化会重新生成。
      </VectorCopy>
      <label>
        视觉范围
        <VectorSelect
          aria-label="导出范围"
          value={options.scope}
          onChange={(e) => change('scope', e.target.value as ExportOptions['scope'])}
        >
          <option value="current">保持当前折叠状态</option>
          <option value="expanded">完整展开导图</option>
          <option value="selection">选中分支</option>
        </VectorSelect>
      </label>
      <VectorCopy as="p" className="muted-copy">
        多选分支按子树合并去重并完整展开，保留整图布局位置；未选祖先与其他分支不包含。自由主题在当前/完整范围内均包含，选中范围仅包含所选自由主题及其子树。仅包含两端均在范围内的关系，跨范围关系不导出。MosaicMap
        源文件始终完整保存，不受这些设置影响。
      </VectorCopy>
      {snapshot.format === 'pdf' && (
        <div className="map-export-settings">
          <label>
            纸张
            <VectorSelect
              aria-label="PDF 纸张"
              value={options.paper}
              onChange={(e) => change('paper', e.target.value as ExportOptions['paper'])}
            >
              <option value="a4">A4</option>
              <option value="a3">A3</option>
              <option value="letter">Letter</option>
            </VectorSelect>
          </label>
          <label>
            方向
            <VectorSelect
              aria-label="PDF 方向"
              value={options.orientation}
              onChange={(e) => change('orientation', e.target.value as ExportOptions['orientation'])}
            >
              <option value="landscape">横向</option>
              <option value="portrait">纵向</option>
            </VectorSelect>
          </label>
          <label>
            版式
            <VectorSelect
              aria-label="PDF 分页模式"
              value={options.pdfMode}
              onChange={(e) => change('pdfMode', e.target.value as ExportOptions['pdfMode'])}
            >
              <option value="fit">整图缩放一页</option>
              <option value="pages">分页保持可读性</option>
            </VectorSelect>
          </label>
          <label>
            页边距 mm
            <VectorSelect
              aria-label="PDF 页边距"
              value={options.margin}
              onChange={(e) => change('margin', +e.target.value)}
            >
              <option value={8}>8</option>
              <option value={12}>12</option>
              <option value={20}>20</option>
              <option value={30}>30</option>
            </VectorSelect>
          </label>
        </div>
      )}
      {!ready && !error && (
        <VectorCopy as="p" role="status">
          正在生成实际导出预览…{progress && ` ${progress}`}
        </VectorCopy>
      )}
      {error && (
        <div role="alert">
          {error}
          <VectorButton type="button" onClick={() => setRetry((r) => r + 1)}>
            重试生成
          </VectorButton>
        </div>
      )}
      {ready && (
        <>
          <VectorCopy as="p">{ready.summary}</VectorCopy>
          {ready.warnings.map((w) => (
            <VectorCopy as="p" role="alert" key={w}>
              {w}
            </VectorCopy>
          ))}
          <nav aria-label="预览缩放">
            <VectorButton type="button" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z - 1))}>
              缩小预览
            </VectorButton>
            <span>{zoom * 100}%</span>
            <VectorButton type="button" disabled={zoom >= 4} onClick={() => setZoom((z) => Math.min(4, z + 1))}>
              放大预览
            </VectorButton>
          </nav>
          <div className="map-export-previews" tabIndex={0} aria-label="可滚动的实际导出预览">
            {previewUrl && (
              <img
                style={{ width: `${zoom * 100}%`, maxWidth: 'none' }}
                src={previewUrl}
                alt={`实际导出预览，第 ${page + 1} 页`}
              />
            )}
          </div>
          {ready.previews.length > 1 && (
            <nav aria-label="预览翻页">
              <VectorButton type="button" disabled={!page} onClick={() => setPage((p) => p - 1)}>
                上一页
              </VectorButton>
              <span>
                {page + 1} / {ready.previews.length}
              </span>
              <VectorButton
                type="button"
                disabled={page >= ready.previews.length - 1}
                onClick={() => setPage((p) => p + 1)}
              >
                下一页
              </VectorButton>
            </nav>
          )}
        </>
      )}
      <VectorCopy as="p" className="muted-copy">
        预算：最多 64 页、单页 1600 万像素、总计 6400 万像素、文件 64
        MiB。分页将每个节点及关系标签完整放在一页，页面保留至少 32px
        的坐标重叠和行列定位；跨页连线按相同画布坐标接续。长节点可能使相邻页缩放不同，超预算需缩小范围。备注不参与图面排版（SVG
        保留备注悬停提示）；不包含编辑标记或交互折叠按钮。
      </VectorCopy>
      <VectorCopy as="p">打印：导出 PDF 后，用系统 PDF 阅读器打开并打印；本应用不直接调用系统打印。</VectorCopy>
      <VectorButton
        type="button"
        disabled={!ready}
        onClick={() => {
          if (ready) onExport(ready);
        }}
      >
        使用此结果选择位置
      </VectorButton>
    </section>
  );
}
