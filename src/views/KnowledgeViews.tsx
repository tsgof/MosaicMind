import { VectorBox } from '../ui/VectorBox';
import { VectorCopy } from '../ui/VectorCopy';
import '@xyflow/react/dist/style.css';
import { Plus } from 'lucide-react';
import { CanvasView } from './CanvasView';
import { GraphView } from './KnowledgeGraphView';
import { MindMapView } from './KnowledgeMindmapView';
import { type KnowledgeViewsProps } from './KnowledgeViewTypes';
import { TimelineView } from './TimelineView';
export function KnowledgeViews(props: KnowledgeViewsProps) {
  if (props.view === 'graph') return <GraphView {...props} />;
  if (props.view === 'mindmap') return <MindMapView {...props} />;
  if (props.view === 'timeline')
    return (
      <TimelineView
        projectId={props.projectId}
        repository={props.repository}
        onEntitySelect={props.onEntitySelect}
        {...(props.onOpenNote ? { onOpenNote: props.onOpenNote } : {})}
        {...(props.onSelectAsset ? { onSelectAsset: props.onSelectAsset } : {})}
        {...(props.onEventSelect ? { onEventSelect: props.onEventSelect } : {})}
      />
    );
  if (props.view === 'canvas')
    return (
      <CanvasView
        projectId={props.projectId}
        repository={props.repository}
        store={props.store}
        onEntitySelect={props.onEntitySelect}
        onRelationSelect={props.onRelationSelect}
        {...(props.onOpenNote ? { onOpenNote: props.onOpenNote } : {})}
        {...(props.onSelectAsset ? { onSelectAsset: props.onSelectAsset } : {})}
        {...(props.onEventSelect ? { onEventSelect: props.onEventSelect } : {})}
        {...(props.onCreateNote ? { onCreateNote: props.onCreateNote } : {})}
      />
    );
  return (
    <div className="view-empty">
      <VectorBox className="empty-icon">
        <Plus size={20} />
      </VectorBox>
      <VectorCopy as="h2">请选择一个视图</VectorCopy>
    </div>
  );
}
