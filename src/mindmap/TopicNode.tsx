import { VectorTextarea } from '../ui/VectorTextarea';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { memo, useEffect, useRef } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { FileText, LockKeyhole } from 'lucide-react';
import type { Topic } from './domain';
import type { MindmapWorkspace } from './workspace';
import { markdownSettings } from '../editor/markdownSettings';
export type TopicFlowNode = Node<
  {
    topic: Topic;
    descendantCount: number;
    side: 'left' | 'right';
    branchColor: string;
    edit: string | null;
    workspace: MindmapWorkspace;
    drop: boolean;
    searchActive?: boolean;
    relationEndpoint?: boolean;
    endpointCandidate?: boolean;
    hiddenRelations?: { total: number; internal: number } | undefined;
  },
  'topic'
>;
function TopicNodeView({ data, selected }: NodeProps<TopicFlowNode>) {
  const { topic: t, workspace, edit } = data,
    ref = useRef<HTMLTextAreaElement>(null),
    compositionEpoch = useRef(0),
    editing = edit !== null;
  const ownsInput = () => workspace.get()?.document.id === t.mapId && workspace.get()?.edit?.topicId === t.id;
  useEffect(() => {
    if (editing) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [editing]);
  return (
    <>
      <Handle type="target" position={data.side === 'left' ? Position.Right : Position.Left} isConnectable={false} />
      {t.role === 'main' ? (
        <>
          <Handle id="left" type="source" position={Position.Left} isConnectable={false} />
          <Handle id="right" type="source" position={Position.Right} isConnectable={false} />
        </>
      ) : (
        <Handle
          id="out"
          type="source"
          position={data.side === 'left' ? Position.Left : Position.Right}
          isConnectable={false}
        />
      )}
      <VectorCopy
        as="div"
        className={`map-topic ${t.role === 'main' ? 'map-topic-root' : ''} ${selected ? 'is-selected' : ''} ${data.searchActive ? 'is-search-active' : ''} ${data.drop ? 'is-drop-target' : ''} ${data.relationEndpoint ? 'is-relation-endpoint' : ''} ${data.endpointCandidate ? 'is-endpoint-candidate' : ''}`}
        data-shape={t.style.shape ?? 'rounded'}
        style={{
          fontSize: t.style.fontSize,
          fontWeight: t.style.bold ? 600 : 400,
          color: t.style.color ?? undefined,
          background: t.style.fill ?? undefined,
          borderColor: t.style.border ?? data.branchColor,
        }}
      >
        {t.style.shape === 'diamond' && (
          <svg className="map-topic-diamond" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <polygon
              points="50,1 99,50 50,99 1,50"
              fill={t.style.fill ?? 'var(--surface)'}
              stroke={t.style.border ?? data.branchColor}
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
        {edit !== null ? (
          <VectorTextarea
            ref={ref}
            className="map-topic-input nodrag nopan nowheel"
            aria-label="编辑主题文字"
            value={edit}
            maxLength={4096}
            onChange={(e) => {
              if (ownsInput()) workspace.input(e.target.value);
            }}
            onCompositionStart={() => {
              compositionEpoch.current++;
              if (ownsInput()) workspace.composition(true);
            }}
            onCompositionEnd={() => {
              const epoch = compositionEpoch.current;
              setTimeout(() => {
                if (compositionEpoch.current === epoch && ownsInput()) workspace.composition(false);
              }, 0);
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (!ownsInput()) return;
              if (e.nativeEvent.isComposing || e.keyCode === 229 || workspace.get()?.composing || e.defaultPrevented)
                return;
              if (e.repeat) {
                if (e.key === 'Enter') e.preventDefault();
                return;
              }
              if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault();
                workspace.addRelative('sibling', true);
              }
              if (e.key === 'Tab') {
                const current = workspace.get();
                if (
                  !e.ctrlKey &&
                  !e.metaKey &&
                  !e.altKey &&
                  current?.operationMode &&
                  !markdownSettings.getState().value.tabMovesFocus
                ) {
                  e.preventDefault();
                  if (e.shiftKey) workspace.levelUpEdit();
                  else workspace.addRelative('child', true);
                }
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                const canvas = e.currentTarget.closest<HTMLElement>('.map-canvas');
                workspace.finishEdit(false);
                requestAnimationFrame(() => canvas?.focus({ preventScroll: true }));
              }
            }}
            onBlur={() => {
              if (
                ownsInput() &&
                !workspace.get()?.composing &&
                !workspace.search.store.getState().open &&
                !workspace.versions.store.getState().open
              )
                workspace.finishEdit(true);
            }}
          />
        ) : (
          <VectorCopy as="span" className="map-topic-text">
            {t.text || '空主题'}
          </VectorCopy>
        )}
        {data.hiddenRelations && (
          <VectorButton
            type="button"
            className="map-hidden-relations nodrag nopan"
            aria-label={`查看隐藏关系 ${data.hiddenRelations.total} 条，其中内部 ${data.hiddenRelations.internal} 条`}
            onClick={(e) => {
              e.stopPropagation();
              if (!workspace.get()?.composing) {
                workspace.select([t.id]);
                workspace.view({ inspector: true });
              }
            }}
          >
            关系 {data.hiddenRelations.total} · 内部 {data.hiddenRelations.internal}
          </VectorButton>
        )}
        {(t.note || t.locked || t.collapsed) && (
          <VectorCopy as="span" className="map-topic-badges">
            {t.note && <FileText size={12} aria-label="有备注" />}
            {t.locked && <LockKeyhole size={12} aria-label="位置已锁定" />}
            {t.collapsed && <span title="隐藏的后代主题数量">+{data.descendantCount}</span>}
          </VectorCopy>
        )}
      </VectorCopy>
    </>
  );
}
export const TopicNode = memo(TopicNodeView);
