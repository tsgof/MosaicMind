import { VectorField } from '../ui/VectorField';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import '@xyflow/react/dist/style.css';
import { Plus, Trash2 } from 'lucide-react';
import { useContext, useEffect, useState } from 'react';
import { markdownSettings } from '../editor/markdownSettings';
import { structureModeContext, type MindMapNodeData } from './KnowledgeViewTypes';
import { shouldCreateStructureNodeOnTab } from './structureKeyboard';
export function MindMapNode({ data }: { data: MindMapNodeData }) {
  const structureMode = useContext(structureModeContext);
  const [name, setName] = useState(data.entity.name);
  useEffect(() => setName(data.entity.name), [data.entity.name]);
  return (
    <VectorCopy
      as="div"
      className="mindmap-node"
      tabIndex={0}
      onDoubleClick={() => data.onEditing(data.entity.id)}
      onKeyDown={(event) => {
        if (event.target instanceof HTMLInputElement) return;
        if (event.key === 'Escape' && structureMode.active) {
          event.preventDefault();
          structureMode.setActive(false);
          return;
        }
        if (
          shouldCreateStructureNodeOnTab(
            event.nativeEvent,
            structureMode.active,
            markdownSettings.getState().value.tabMovesFocus,
          )
        ) {
          event.preventDefault();
          data.onCreateSibling(data.entity);
        }
        if (event.key === 'Enter' && !data.editing) {
          event.preventDefault();
          data.onCreateChild(data.entity);
        }
      }}
    >
      {data.editing ? (
        <VectorField
          autoFocus
          aria-label="编辑实体名称"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => {
            if (name.trim() !== data.entity.name) data.onRename(data.entity, name);
            data.onEditing(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.blur();
            }
            if (event.key === 'Escape') {
              setName(data.entity.name);
              data.onEditing(null);
            }
          }}
        />
      ) : (
        <VectorButton type="button" className="mindmap-label" onClick={() => data.onChoose(data.entity)}>
          {data.entity.name}
          <small>{data.entity.kind}</small>
        </VectorButton>
      )}
      <VectorButton
        type="button"
        className="mindmap-add"
        aria-label={`为${data.entity.name}创建子节点`}
        onClick={() => data.onCreateChild(data.entity)}
      >
        <Plus size={13} />
      </VectorButton>
      <VectorButton
        type="button"
        className="mindmap-delete"
        aria-label={`删除${data.entity.name}`}
        onClick={() => data.onDelete(data.entity)}
      >
        <Trash2 size={13} />
      </VectorButton>
    </VectorCopy>
  );
}
