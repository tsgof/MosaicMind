import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { Circle, Maximize2, Minus, Plus } from 'lucide-react';
import './mindmap.css';
import type { WorkbenchModel } from './workbenchModel';
import { phaseLabels } from './workbenchTypes';
export function WorkbenchStatus({ model }: { model: WorkbenchModel }) {
  const { workspace, s, d, layoutTime, setShortcutHelp, canvas, toggleStructureMode, focusSurface } = model;
  return (
    <>
      <footer className="map-status">
        <VectorCopy as="span" role="status" data-map-save={s?.phase ?? 'none'}>
          {s ? phaseLabels[s.phase] : '独立导图 · 本机工作区'}
        </VectorCopy>
        {d && (
          <>
            <VectorCopy as="span">
              {d.topics.length} 主题 · {d.relationships.length} 关系
            </VectorCopy>
            <VectorButton
              type="button"
              aria-pressed={Boolean(s?.operationMode)}
              title="结构编辑模式：Tab 新增子主题、Shift+Tab 升级（大纲中为降级 / 升级）；主题输入中 Tab 新增子主题；Esc 退出模式"
              onClick={() => {
                const enabling = !workspace.get()?.operationMode;
                toggleStructureMode();
                if (enabling) focusSurface();
              }}
            >
              结构编辑 · {s?.operationMode ? '开' : '关'}
            </VectorButton>
            <VectorButton type="button" title="快捷键帮助 · F1" onClick={() => setShortcutHelp(true)}>
              快捷键帮助 · F1
            </VectorButton>
            <div className="map-view-controls">
              <VectorButton type="button" aria-label="缩小导图" onClick={() => canvas?.zoom(-0.1)}>
                <Minus size={14} />
              </VectorButton>
              <VectorCopy as="span">{Math.round((s?.view.viewport.zoom ?? 1) * 100)}%</VectorCopy>
              <VectorButton type="button" aria-label="放大导图" onClick={() => canvas?.zoom(0.1)}>
                <Plus size={14} />
              </VectorButton>
              <VectorButton type="button" title="适应全图" aria-label="适应全图" onClick={() => canvas?.fit()}>
                <Maximize2 size={14} />
              </VectorButton>
              <VectorButton
                type="button"
                title="定位中心主题"
                aria-label="定位中心主题"
                onClick={() => canvas?.center()}
              >
                <Circle size={14} />
              </VectorButton>
            </div>
          </>
        )}
        {layoutTime && (
          <VectorCopy as="span" className="map-layout-time" title="最近一次布局总耗时与 Worker 耗时">
            {layoutTime}
          </VectorCopy>
        )}
      </footer>
    </>
  );
}
