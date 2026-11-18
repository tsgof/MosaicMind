import { useState } from 'react';
import { VectorButton } from '../ui/VectorButton';
import { WorkspaceDialog } from '../workbench/WorkspaceDialog';
import './mermaidViewer.css';

export function MermaidViewer({ url, close }: { url: string; close: () => void }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <WorkspaceDialog title="Mermaid 图表" close={close} className="mermaid-viewer">
      <div className="mermaid-viewer-actions">
        <VectorButton type="button" onClick={close}>关闭</VectorButton>
        <VectorButton type="button" aria-pressed={expanded} onClick={() => setExpanded(value => !value)}>
          200% 缩放
        </VectorButton>
      </div>
      <div className="mermaid-viewer-scroll" role="region" aria-label="图表查看区域" tabIndex={0}>
        <img src={url} alt="Mermaid 图表" style={{ width: expanded ? '200%' : '100%' }} />
      </div>
    </WorkspaceDialog>
  );
}
