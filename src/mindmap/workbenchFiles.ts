import { invoke } from '@tauri-apps/api/core';
import { importDocument, uid } from './domain';
import { type GeneratedExport } from './export';
import './mindmap.css';
import { browserStyleEnvironment } from './styles';
import type { useWorkbenchState } from './useWorkbenchState';
import { type MindmapWorkbenchProps } from './workbenchTypes';
export function createWorkbenchFiles(
  model: ReturnType<typeof useWorkbenchState>,
  { workspace, projectId, projectName }: MindmapWorkbenchProps,
) {
  const { s, setImporting, exporting, setExporting, exportFormat, exportPreview, setExportPreview, runAsync } = model;
  const importFile = () =>
    runAsync(async () => {
      const value = await invoke<{ name: string; exchange: unknown } | null>('mindmap_pick_import');
      if (!value) return;
      const document = importDocument(value.exchange, projectId);
      setImporting({ document, name: value.name, projectId, projectName });
    });
  const stageExport = (job: NonNullable<typeof exporting>) =>
    runAsync(async () => {
      setExporting(job);
      try {
        const result = await invoke<{ path: string } | null>('mindmap_stage_export', {
          id: job.id,
          exchange: job.exchange,
          artifact: job.artifact,
        });
        if (!result) {
          setExporting(null);
          return;
        }
        setExporting({ ...job, path: result.path, phase: '完整校验通过，等待发布' });
      } catch (e) {
        setExporting({ ...job, phase: '暂存结果未确认，可用原快照重试' });
        throw e;
      }
    });
  const exportGenerated = (result: GeneratedExport) => {
    if (!exportPreview) return;
    setExportPreview(null);
    void stageExport({
      id: uid(),
      exchange: null,
      artifact: result.artifact,
      format: result.artifact.format,
      path: null,
      phase: '选择位置与暂存',
      previews: [],
      summary: result.summary,
      warnings: result.warnings,
    });
  };
  const focusSurface = () => {
    const current = workspace.get();
    if (!current || current.composing || document.querySelector('dialog[open]')) return;
    const selector = current.edit
      ? '[aria-label="编辑主题文字"]'
      : current.view.outline
        ? '[role="tree"]'
        : '.map-canvas';
    document.querySelector<HTMLElement>(`.map-workbench ${selector}`)?.focus({ preventScroll: true });
  };
  const finishOutlineEdit = (commit: boolean) => {
    if (workspace.finishEdit(commit)) requestAnimationFrame(focusSurface);
  };
  const startExport = () => {
    if (!s || s.composing || exporting || exportPreview) return;
    const snapshot = structuredClone(workspace.visible()!);
    if (exportFormat !== 'mosaicmap') {
      setExportPreview({
        document: snapshot,
        format: exportFormat,
        selection: [...s.view.selection],
        folds: { ...s.navigationCollapsed },
        theme: browserStyleEnvironment(),
      });
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.map-export-preview select')?.focus());
      return;
    }
    void stageExport({
      id: uid(),
      exchange: { format: 'mosaicmind-mindmap', formatVersion: 1, document: snapshot },
      artifact: null,
      format: 'mosaicmap',
      path: null,
      phase: '选择位置与暂存',
      previews: [],
      summary: '完整源文件：包含所有主题、折叠状态、关系及备注。',
      warnings: [],
    });
  };

  return { importFile, stageExport, exportGenerated, focusSurface, finishOutlineEdit, startExport };
}
