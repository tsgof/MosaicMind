import { memo, useEffect, useRef } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { FileText, LockKeyhole } from 'lucide-react';
import type { Topic } from './domain';
import type { MindmapWorkspace } from './workspace';
export type TopicFlowNode = Node<
  {
    topic: Topic;
    descendantCount: number;
    side: 'left' | 'right';
    branchColor: string;
    edit: string | null;
    workspace: MindmapWorkspace;
    drop: boolean;
  },
  'topic'
>;
function TopicNodeView({ data, selected }: NodeProps<TopicFlowNode>) {
  const { topic: t, workspace, edit } = data,
    ref = useRef<HTMLTextAreaElement>(null),
    editing = edit !== null;
  const ownsInput = () => workspace.get()?.document.id === t.mapId && workspace.get()?.edit?.topicId === t.id;
  useEffect(() => {
    if (editing) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [editing]);
  return (
    <div
      className={`map-topic ${t.role === 'main' ? 'map-topic-root' : ''} ${selected ? 'is-selected' : ''} ${data.drop ? 'is-drop-target' : ''}`}
      style={{
        fontSize: t.style.fontSize,
        fontWeight: t.style.bold ? 600 : 400,
        color: t.style.color ?? undefined,
        background: t.style.fill ?? undefined,
        borderColor: t.style.border ?? data.branchColor,
      }}
    >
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
      {edit !== null ? (
        <textarea
          ref={ref}
          className="map-topic-input nodrag nopan nowheel"
          aria-label="编辑主题文字"
          value={edit}
          maxLength={4096}
          onChange={(e) => { if (ownsInput()) workspace.input(e.target.value); }}
          onCompositionStart={() => { if (ownsInput()) workspace.composition(true); }}
          onCompositionEnd={() => {
            setTimeout(() => { if (ownsInput()) workspace.composition(false); }, 0);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (!ownsInput()) return;
            if (
              e.nativeEvent.isComposing ||
              e.keyCode === 229 ||
              workspace.get()?.composing ||
              e.repeat ||
              e.defaultPrevented
            )
              return;
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              const canvas = e.currentTarget.closest<HTMLElement>('.map-canvas');
              workspace.finishEdit(true);
              requestAnimationFrame(() => canvas?.focus({ preventScroll: true }));
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              const canvas = e.currentTarget.closest<HTMLElement>('.map-canvas');
              workspace.finishEdit(false);
              requestAnimationFrame(() => canvas?.focus({ preventScroll: true }));
            }
          }}
          onBlur={() => {
            if (ownsInput() && !workspace.get()?.composing) workspace.finishEdit(true);
          }}
        />
      ) : (
        <span className="map-topic-text">{t.text || '空主题'}</span>
      )}
      {(t.note || t.locked || t.collapsed) && (
        <span className="map-topic-badges">
          {t.note && <FileText size={12} aria-label="有备注" />}
          {t.locked && <LockKeyhole size={12} aria-label="位置已锁定" />}
          {t.collapsed && <span title="隐藏的后代主题数量">+{data.descendantCount}</span>}
        </span>
      )}
    </div>
  );
}
export const TopicNode = memo(TopicNodeView);
