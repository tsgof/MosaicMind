import { VectorBox } from '../ui/VectorBox';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { Background, Controls, ReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { GitBranch, LoaderCircle, Plus, Redo2, Trash2, Undo2, WandSparkles } from 'lucide-react';
import { markdownSettings } from '../editor/markdownSettings';
import { structureModeContext, type KnowledgeViewsProps } from './KnowledgeViewTypes';
import { shouldCreateStructureNodeOnTab } from './structureKeyboard';
import { useKnowledgeMindmap } from './useKnowledgeMindmap';
export function MindMapView(props: Omit<KnowledgeViewsProps, 'view' | 'onRelationSelect'>) {
  const {
    entities,
    nonTree,
    layoutDirty,
    previewAutomaticLayout,
    taskProgress,
    layoutTask,
    undoEntries,
    undoMindmap,
    redoEntries,
    redoMindmap,
    structureMode,
    setStructureMode,
    root,
    projectId,
    createNode,
    layoutPreview,
    applyAutomaticLayout,
    setLayoutPreview,
    layoutError,
    persistMindmapDraft,
    structureModeValue,
    nodes,
    edges,
    nodeTypes,
    smallScreen,
    onNodesChange,
    onEdgesChange,
    relations,
    repository,
    refreshHistory,
    store,
    setLayoutError,
    onNodeDragStart,
    onNodeDragStop,
    createTreeRelation,
    onEntitySelect,
    state,
  } = useKnowledgeMindmap(props);
  return (
    <section className="explorer-view mindmap-view" aria-label="思维导图视图">
      <VectorBox as="header" className="explorer-toolbar">
        <VectorCopy as="strong">
          <GitBranch size={15} />
          层级视图
        </VectorCopy>
        <VectorCopy as="span">
          {entities.length} 个实体 · {nonTree.length} 条非树关系已折叠
        </VectorCopy>
        {layoutDirty && (
          <VectorCopy as="span" className="canvas-save-state">
            未保存
          </VectorCopy>
        )}
        <VectorButton
          type="button"
          className="icon-button mindmap-auto-layout"
          title="预览自动布局"
          aria-label="预览自动布局"
          onClick={() => void previewAutomaticLayout()}
        >
          <WandSparkles size={15} />
        </VectorButton>
        {taskProgress !== null && (
          <>
            <progress className="layout-progress" aria-label="自动布局进度" value={taskProgress} max={1} />
            <VectorButton
              type="button"
              className="icon-button"
              title="取消自动布局"
              aria-label="取消自动布局"
              onClick={() => layoutTask.current?.cancel()}
            >
              <Trash2 size={14} />
            </VectorButton>
          </>
        )}
        <VectorButton
          type="button"
          className="icon-button"
          title="撤销布局"
          aria-label="撤销布局"
          disabled={!undoEntries.length}
          onClick={() => void undoMindmap()}
        >
          <Undo2 size={15} />
        </VectorButton>
        <VectorButton
          type="button"
          className="icon-button"
          title="重做布局"
          aria-label="重做布局"
          disabled={!redoEntries.length}
          onClick={() => void redoMindmap()}
        >
          <Redo2 size={15} />
        </VectorButton>
        <VectorButton
          type="button"
          className="icon-button"
          aria-pressed={structureMode}
          title="结构编辑模式：Tab 新增同级节点，Esc 退出"
          onClick={() => setStructureMode((value) => !value)}
        >
          结构编辑
        </VectorButton>
        <VectorButton
          type="button"
          className="icon-button"
          title="新建子节点"
          aria-label="新建子节点"
          disabled={!root || projectId === undefined}
          onClick={() => root && void createNode(root)}
        >
          <Plus size={16} />
        </VectorButton>
      </VectorBox>
      {layoutPreview && (
        <VectorBox copy as="div" className="layout-preview">
          <VectorCopy as="span">
            布局预览 · {layoutPreview.algorithm} · 移动 {layoutPreview.movedNodes.length} 个节点 · 冲突{' '}
            {layoutPreview.conflicts.length}
          </VectorCopy>
          <VectorButton
            type="button"
            className="primary-button"
            disabled={!layoutPreview.movedNodes.length}
            onClick={() => void applyAutomaticLayout()}
          >
            应用
          </VectorButton>
          <VectorButton type="button" onClick={() => setLayoutPreview(null)}>
            取消
          </VectorButton>
          {layoutPreview.conflicts.length > 0 && (
            <VectorCopy as="small">{layoutPreview.conflicts.slice(0, 2).join('；')}</VectorCopy>
          )}
        </VectorBox>
      )}
      {layoutError && (
        <VectorBox copy as="p" className="explorer-error" role="alert">
          {layoutError}
          <VectorButton type="button" onClick={() => void persistMindmapDraft()}>
            重试
          </VectorButton>
        </VectorBox>
      )}
      <structureModeContext.Provider value={structureModeValue}>
        <VectorCopy
          as="div"
          className="mindmap-stage"
          onDoubleClick={(event) => {
            if ((event.target as HTMLElement).closest('.react-flow__pane') && root) void createNode(root);
          }}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget || !root) return;
            if (event.key === 'Escape' && structureMode) {
              event.preventDefault();
              setStructureMode(false);
              return;
            }
            if (event.key === 'Enter') {
              event.preventDefault();
              void createNode(root);
            }
            if (
              shouldCreateStructureNodeOnTab(
                event.nativeEvent,
                structureMode,
                markdownSettings.getState().value.tabMovesFocus,
              )
            ) {
              event.preventDefault();
              void createNode(root);
            }
          }}
          tabIndex={0}
          aria-label="思维导图画布"
        >
          {root ? (
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              nodesDraggable={!smallScreen}
              selectionOnDrag={!smallScreen}
              onNodesChange={onNodesChange}
              onEdgesChange={(changes) => {
                onEdgesChange(changes);
                for (const change of changes)
                  if (change.type === 'remove') {
                    const relation = relations.find((item) => item.id === change.id);
                    if (relation)
                      void repository
                        .deleteRelation(
                          projectId ?? null,
                          relation.id,
                          relation.revision,
                          crypto.randomUUID(),
                          'mindmap',
                        )
                        .then(async () => {
                          await refreshHistory();
                          await store.getState().focus(root.id, 2);
                        })
                        .catch((cause) =>
                          setLayoutError(cause instanceof Error ? cause.message : '无法删除层级关系。'),
                        );
                  }
              }}
              onNodeDragStart={onNodeDragStart}
              onNodeDragStop={onNodeDragStop}
              onConnect={(connection) => void createTreeRelation(connection)}
              fitView
              proOptions={{ hideAttribution: true }}
            >
              <Background color="var(--border)" gap={24} />
              <Controls />
            </ReactFlow>
          ) : (
            <div className="graph-empty">
              <VectorCopy as="h2">还没有可用于思维导图的实体</VectorCopy>
              <VectorCopy as="p">先从素材审核确认实体，或创建项目实体。</VectorCopy>
              <VectorButton
                className="primary-button"
                type="button"
                disabled={projectId === undefined}
                onClick={() =>
                  void repository
                    .createEntity({ projectId: projectId ?? null, name: '新实体', kind: '概念' })
                    .then((entity) => store.getState().focus(entity.id, 1))
                }
              >
                <Plus size={15} />
                创建根实体
              </VectorButton>
            </div>
          )}
          {nonTree.length > 0 && (
            <VectorBox copy as="div" className="non-tree-relations" aria-label="折叠的非树关系">
              <VectorCopy as="strong">非树关系</VectorCopy>
              {nonTree.slice(0, 5).map((relation) => (
                <VectorButton
                  key={relation.id}
                  type="button"
                  onClick={() => {
                    const target = entities.find((entity) => entity.id === relation.sourceEntityId);
                    if (target) onEntitySelect(target);
                  }}
                >
                  {relation.kind} · {relation.sourceEntityId.slice(0, 6)} → {relation.targetEntityId.slice(0, 6)}
                </VectorButton>
              ))}
            </VectorBox>
          )}
          {state.loading && (
            <VectorBox copy as="span" className="view-loading">
              <LoaderCircle size={15} />
              正在加载
            </VectorBox>
          )}
        </VectorCopy>
      </structureModeContext.Provider>
    </section>
  );
}
