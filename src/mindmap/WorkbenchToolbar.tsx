import { VectorSelect } from '../ui/VectorSelect';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import {
  ArrowDownUp,
  ChevronDown,
  Circle,
  Download,
  GitBranch,
  Link2,
  List,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  Undo2,
  Upload,
} from 'lucide-react';
import { type MindmapDocument } from './domain';
import { type ExportFormat } from './export';
import './mindmap.css';
import type { WorkbenchModel } from './workbenchModel';
export function WorkbenchToolbar({ model }: { model: WorkbenchModel }) {
  const {
    workspace,
    searchReturn,
    searchSelection,
    state,
    s,
    d,
    folded,
    setFolded,
    setRename,
    exporting,
    menu,
    setMenu,
    exportFormat,
    setExportFormat,
    exportPreview,
    menuReturnRef,
    writable,
    button,
    importFile,
    focusSurface,
    startExport,
  } = model;
  return (
    <>
      <header className="map-toolbar">
        <VectorButton
          type="button"
          disabled={!s || s.composing}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const el = document.activeElement;
            searchReturn.current =
              el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
                ? el
                : document.querySelector<HTMLElement>('.map-canvas,[role="tree"]');
            searchSelection.current =
              el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
                ? [el.selectionStart, el.selectionEnd, el.selectionDirection]
                : null;
            workspace.search.open();
          }}
        >
          图内搜索 (Ctrl+F)
        </VectorButton>
        <VectorButton
          type="button"
          className="icon-button"
          aria-label={folded ? '显示导图列表' : '隐藏导图列表'}
          onClick={() => setFolded((v) => !v)}
        >
          {folded ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </VectorButton>
        <VectorButton
          type="button"
          className="map-document-title"
          title="重命名导图，名称与中心主题文字独立"
          disabled={!s || !!s.deletedAt || s.composing}
          onClick={() => s && setRename({ id: s.document.id, text: s.document.title })}
        >
          <GitBranch size={17} />
          <strong>{d?.title ?? '独立思维导图'}</strong>
          <ChevronDown size={12} />
        </VectorButton>
        <VectorCopy as="div" className="map-toolbar-history">
          <VectorButton
            type="button"
            aria-label="导图版本历史"
            disabled={!s || s.composing || state.closing}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void workspace.versions.open()}
          >
            历史
          </VectorButton>
          {button('undo', '撤销', <Undo2 size={16} />)}
          {button('redo', '重做', <Redo2 size={16} />)}
        </VectorCopy>
        <VectorCopy as="div" className="map-toolbar-main">
          {button('child', '子主题', <GitBranch size={16} />, true)}
          {button('sibling', '同级主题', <Plus size={16} />)}
          {button('free', '自由主题', <Circle size={15} />)}
          {button('relationship', '关系线', <Link2 size={16} />)}
          {button('collapse', '折叠 / 展开', <ArrowDownUp size={16} />)}
          {button('note', '备注', <MessageSquare size={16} />)}
        </VectorCopy>
        {d && (
          <VectorSelect
            aria-label="导图布局"
            disabled={!writable}
            value={d.layout}
            onChange={(e) =>
              workspace.command({ type: 'document', patch: { layout: e.target.value as MindmapDocument['layout'] } })
            }
          >
            <option value="bilateral">双向导图</option>
            <option value="right">右向逻辑树</option>
            <option value="free">自由布局</option>
          </VectorSelect>
        )}
        <VectorButton
          type="button"
          disabled={!s || s.composing}
          aria-label={s?.view.outline ? '切换画布' : '切换大纲'}
          onClick={() => {
            if (s) {
              workspace.view({ outline: !s.view.outline });
              requestAnimationFrame(focusSurface);
            }
          }}
        >
          {s?.view.outline ? <GitBranch size={16} /> : <List size={16} />}
          <span>{s?.view.outline ? '画布' : '大纲'}</span>
        </VectorButton>
        <VectorButton
          type="button"
          className="icon-button"
          id="map-more-actions"
          aria-label="导图更多操作"
          aria-haspopup="menu"
          aria-expanded={!!menu}
          aria-controls={menu ? 'map-command-popup' : undefined}
          onClick={(e) => {
            menuReturnRef.current = e.currentTarget;
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({ x: Math.max(8, Math.min(r.right - 290, innerWidth - 300)), y: r.bottom + 4 });
          }}
        >
          <MoreHorizontal size={18} />
        </VectorButton>
        <div className="map-toolbar-files">
          <VectorSelect
            aria-label="导出格式"
            value={exportFormat}
            disabled={!!exporting || !!exportPreview}
            title="图形格式先预览范围与版式；MosaicMap 始终保存完整源文件"
            onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
          >
            <option value="mosaicmap">MosaicMap 源文件</option>
            <option value="png">PNG 图片</option>
            <option value="jpeg">JPEG 图片</option>
            <option value="webp">WebP 图片</option>
            <option value="svg">SVG 矢量图</option>
            <option value="pdf">PDF 文档</option>
          </VectorSelect>
          <VectorButton type="button" aria-label="导入" onClick={() => void importFile()}>
            <Upload size={15} />
            <span>导入</span>
          </VectorButton>
          <VectorButton
            type="button"
            aria-label="导出"
            disabled={!s || s.composing || !!exporting || !!exportPreview}
            onClick={() => void startExport()}
          >
            <Download size={15} />
            <span>导出</span>
          </VectorButton>
        </div>
        <VectorButton
          type="button"
          className="icon-button"
          disabled={!s}
          aria-label={s?.view.inspector ? '关闭导图属性栏' : '显示导图属性栏'}
          onClick={() => s && workspace.view({ inspector: !s.view.inspector })}
        >
          {s?.view.inspector ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
        </VectorButton>
      </header>
    </>
  );
}
