import { useCallback, useState } from 'react';
import { useVectorFlowChrome } from '../ui/useVectorFlowChrome';
import { VectorBox } from '../ui/VectorBox';
import { VectorField } from '../ui/VectorField';
import { VectorPaintInput } from '../ui/VectorPaintInput';
import { VectorSelect } from '../ui/VectorSelect';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { Background,Controls,ReactFlow,type OnSelectionChangeFunc } from '@xyflow/react';
import { ChevronsDownUp,ExternalLink,Group,LoaderCircle,Plus,Redo2,RefreshCw,Undo2,WandSparkles,X } from 'lucide-react';
import { initialViewport,type CanvasViewProps } from './CanvasViewTypes';
import { useCanvasController } from './useCanvasController';
export function CanvasView(props: CanvasViewProps) {
const chrome = useVectorFlowChrome<HTMLDivElement>();
const [interactive, setInteractive] = useState(true);
const { canvases, setCanvases, canvas, sources, setSources, nodes, onNodesChange, edges, onEdgesChange, selectedNodeIds, setSelectedNodeIds, connectionSourceId, setConnectionSourceId, connectionTargetId, setConnectionTargetId, selectedSource, setSelectedSource, canvasName, setCanvasName, creatingCanvas, projectLoaded, setProjectLoaded, addingSource, connecting, saveState, createKind, setCreateKind, error, setError, dirty, preview, setPreview, undoEntries, redoEntries, taskProgress, layoutTask, loading, setLoading, smallScreen, selectedEdgeIds, setSelectedEdgeIds, flow, nodesRef, viewportRef, dirtyRef, failedWrites, loadTarget, createIntent, addIntent, connectIntent, sourceMap, reloadSources, loadCanvas, savePending, scheduleSave, makeSourceNode, addSelectedSource, createNamedCanvas, onConnect, onNodeClick, openSelectedSource, selectCanvas, connectSelectedNodes, removeSelected, updateSelectedNodes, computePreview, applyPreview, undoLayout, redoLayout, removeSelectedEdges, onKeyDown, selectedNode, selectedSourceInfo, projectId, repository, onEntitySelect, onCreateNote } = useCanvasController(props);
const onSelectionChange = useCallback<OnSelectionChangeFunc>(({ nodes, edges }) => {
  setSelectedNodeIds(nodes.map(node => node.id));
  setSelectedEdgeIds(edges.map(edge => edge.id));
}, [setSelectedNodeIds, setSelectedEdgeIds]);
return <section className="explorer-view canvas-view" aria-label="知识画布视图">
    <VectorBox as="header" className="explorer-toolbar canvas-toolbar">
      <VectorCopy as="strong" className="canvas-view-label">知识画布</VectorCopy>
      {canvases.length > 0 && <VectorSelect aria-label="切换知识画布" value={canvas?.id ?? ''} disabled={creatingCanvas || addingSource || connecting || !!createIntent.current || !!addIntent.current || !!connectIntent.current} onChange={event => void selectCanvas(canvases.find(item => item.id === event.target.value))}><option value="">选择画布</option>{canvases.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</VectorSelect>}
      <VectorField className="canvas-name-input" aria-label="新知识画布名称" disabled={!!createIntent.current && !creatingCanvas} value={canvasName} maxLength={200} onChange={event => setCanvasName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); void createNamedCanvas(); } }} placeholder="画布名称" />
      <VectorButton type="button" className="icon-button" aria-label="新建知识画布" title="新建知识画布" disabled={projectId === undefined || !projectLoaded || loading || !canvasName.trim() || creatingCanvas || (failedWrites.current.size > 0 && !failedWrites.current.has('create'))} onClick={() => void createNamedCanvas()}><Plus size={15}/></VectorButton>
      {canvas && <><VectorSelect aria-label="添加知识来源" value={selectedSource} disabled={addingSource || !!addIntent.current} onChange={event => setSelectedSource(event.target.value)}><option value="">选择项目来源</option>{sources.map(source => <option key={`${source.sourceType}:${source.sourceId}`} value={`${source.sourceType}:${source.sourceId}`}>{source.title} · {source.subtitle}</option>)}</VectorSelect>
      <VectorButton type="button" className="icon-button" aria-label="添加来源节点" title="添加来源节点" disabled={!selectedSource || addingSource || (failedWrites.current.size > 0 && !failedWrites.current.has('source'))} onClick={() => void addSelectedSource()}><Plus size={16}/></VectorButton></>}
      <VectorSelect aria-label="双击空白处创建" value={createKind} onChange={event => setCreateKind(event.target.value as 'entity' | 'note')}><option value="entity">双击创建实体</option><option value="note">双击创建笔记</option></VectorSelect>
      <VectorButton type="button" className="icon-button" aria-label="预览自动布局" title="预览自动布局" disabled={failedWrites.current.size > 0} onClick={computePreview}><WandSparkles size={16}/></VectorButton>
      {taskProgress !== null && <><progress className="layout-progress" aria-label="自动布局进度" value={taskProgress} max={1}/><VectorButton type="button" className="icon-button" aria-label="取消自动布局" title="取消自动布局" onClick={() => layoutTask.current?.cancel()}><X size={14}/></VectorButton></>}
      <VectorButton type="button" className="icon-button" aria-label="撤销布局" title="撤销布局" disabled={!undoEntries.length || failedWrites.current.size > 0} onClick={() => void undoLayout()}><Undo2 size={15}/></VectorButton>
      <VectorButton type="button" className="icon-button" aria-label="重做布局" title="重做布局" disabled={!redoEntries.length || failedWrites.current.size > 0} onClick={() => void redoLayout()}><Redo2 size={15}/></VectorButton>
      <VectorButton type="button" className="icon-button" aria-label="打开选中来源" title="打开选中来源" disabled={!selectedNodeIds.length || !selectedSourceInfo || failedWrites.current.size > 0} onClick={() => void openSelectedSource()}><ExternalLink size={15}/></VectorButton>
      <VectorButton type="button" className="icon-button" aria-label="删除选中节点" title="从画布移除选中来源" disabled={!selectedNodeIds.length || failedWrites.current.size > 0} onClick={() => void removeSelected()}><X size={15}/></VectorButton>
      <VectorButton type="button" className="icon-button" aria-label="删除选中连接" title="删除选中连接" disabled={!selectedEdgeIds.length || failedWrites.current.size > 0} onClick={() => void removeSelectedEdges()}><X size={15}/></VectorButton>
      <VectorButton type="button" className="icon-button canvas-batch-action" aria-label="分组所选节点" title="分组所选节点" disabled={selectedNodeIds.length < 2 || failedWrites.current.size > 0} onClick={() => { const groupId = crypto.randomUUID(); updateSelectedNodes(node => ({ ...node, data: { ...node.data, groupId } })); }}><Group size={15}/></VectorButton>
      <label className="canvas-color-control" title="所选节点颜色"><span className="sr-only">所选节点颜色</span><VectorPaintInput type="color" aria-label="所选节点颜色" disabled={!selectedNodeIds.length || failedWrites.current.size > 0} value={nodes.find(node => selectedNodeIds.includes(node.id))?.data.color ?? '#78a6db'} onChange={event => updateSelectedNodes(node => ({ ...node, data: { ...node.data, color: event.target.value }, style: { ...node.style, background: event.target.value } }))}/></label>
      <VectorButton type="button" className="icon-button canvas-batch-action" aria-label="折叠或展开所选节点" title="折叠或展开所选节点" disabled={!selectedNodeIds.length || failedWrites.current.size > 0} onClick={() => updateSelectedNodes(node => ({ ...node, data: { ...node.data, collapsed: !node.data.collapsed, height: node.data.collapsed ? 96 : 40 }, style: { ...node.style, minHeight: node.data.collapsed ? 96 : 40 } }))}><ChevronsDownUp size={15}/></VectorButton>
      <VectorCopy as="span" className="explorer-count">{nodes.length} 个节点 · {edges.length} 条连接</VectorCopy>
      {dirty ? <VectorCopy as="span" className="canvas-save-state" role="status">{saveState === 'error' ? '布局保存失败' : saveState === 'saving' ? '正在保存布局' : '布局未保存'}</VectorCopy> : canvas && <VectorCopy as="span" className="canvas-save-state canvas-saved" role="status">{error ? '操作未完成' : addingSource || connecting || creatingCanvas ? '正在保存' : '已保存'}</VectorCopy>}
      {(addingSource || connecting || creatingCanvas) && <VectorCopy as="span" className="canvas-save-state" role="status">{creatingCanvas ? '正在创建画布' : addingSource ? '正在添加来源' : '正在创建连接'}</VectorCopy>}
      {error && <VectorButton type="button" className="retry-layout" onClick={() => {
        if (createIntent.current) void createNamedCanvas();
        else if (addIntent.current) void makeSourceNode(addIntent.current.source, addIntent.current.position);
        else if (connectIntent.current) void onConnect({ source: connectIntent.current.sourceNodeId, target: connectIntent.current.targetNodeId, sourceHandle: null, targetHandle: null });
        else if (dirtyRef.current) void savePending();
        else if (loadTarget.current) void loadCanvas(loadTarget.current);
        else if (canvas) void loadCanvas(canvas);
        else if (projectId !== undefined) {
          setLoading(true);
          void Promise.all([repository.listCanvases(projectId), repository.listCanvasSources(projectId, 500)]).then(([rows, sourceRows]) => {
            setCanvases(rows);
            setSources(sourceRows.filter(source => source.sourceType !== 'evidence'));
            setProjectLoaded(true);
            setError(null);
            if (rows[0]) void loadCanvas(rows[0]);
          }).catch(cause => setError(cause instanceof Error ? cause.message : '无法读取项目知识画布。')).finally(() => setLoading(false));
        }
      }}><RefreshCw size={13}/>重试</VectorButton>}
    </VectorBox>
    {preview && <VectorBox copy as="div" className="layout-preview" role="status"><VectorCopy as="span">布局预览 · {preview.algorithm} · 移动 {preview.movedNodes.length} 个节点 · 新增 {preview.addedEdges.length} 条连接 · 冲突 {preview.conflicts.length}</VectorCopy><VectorButton type="button" className="primary-button" disabled={!preview.movedNodes.length} onClick={() => void applyPreview()}>应用</VectorButton><VectorButton type="button" onClick={() => setPreview(null)}>取消</VectorButton>{preview.conflicts.length > 0 && <VectorCopy as="small">{preview.conflicts.slice(0, 2).join('；')}</VectorCopy>}</VectorBox>}
    {error && <VectorBox copy as="p" className="explorer-error" role="alert">{error}</VectorBox>}
    {canvas && <VectorBox copy as="div" className="canvas-selection-panel" aria-label="选中来源属性">
      <VectorCopy as="span">{selectedNode ? selectedSourceInfo ? `${selectedNode.data.title} · ${selectedSourceInfo.subtitle}` : `${selectedNode.data.title} · 来源不可用（${selectedNode.data.source.sourceType} ${selectedNode.data.source.sourceId.slice(0, 8)}）` : '选择画布中的来源查看属性'}</VectorCopy>
      {selectedNode && <><VectorButton type="button" onClick={() => { void flow.current?.setCenter(selectedNode.position.x + selectedNode.data.width / 2, selectedNode.position.y + selectedNode.data.height / 2, { zoom: Math.max(1, flow.current?.getZoom() ?? 1), duration: 160 }); }}>定位</VectorButton><VectorButton type="button" onClick={() => void openSelectedSource()} disabled={!selectedSourceInfo}>打开来源</VectorButton></>}
      <VectorCopy as="label" className="canvas-link-control">连接起点<VectorSelect aria-label="连接起点" disabled={!!connectIntent.current} value={connectionSourceId} onChange={event => setConnectionSourceId(event.target.value)}><option value="">选择来源</option>{nodes.map(node => <option key={node.id} value={node.id}>{node.data.title}</option>)}</VectorSelect></VectorCopy>
      <VectorCopy as="label" className="canvas-link-control">连接终点<VectorSelect aria-label="连接终点" disabled={!!connectIntent.current} value={connectionTargetId} onChange={event => setConnectionTargetId(event.target.value)}><option value="">选择来源</option>{nodes.map(node => <option key={node.id} value={node.id}>{node.data.title}</option>)}</VectorSelect></VectorCopy>
      <VectorButton type="button" onClick={connectSelectedNodes} disabled={!connectionSourceId || !connectionTargetId || connectionSourceId === connectionTargetId || connecting || !!connectIntent.current || (failedWrites.current.size > 0 && !failedWrites.current.has('connection'))}>创建连接</VectorButton>
    </VectorBox>}
    <VectorBox copy ref={chrome} as="div" className="canvas-stage" tabIndex={0} onKeyDown={onKeyDown} onDoubleClick={async event => {
      if (!(event.target as HTMLElement).closest('.react-flow__pane') || !canvas || failedWrites.current.size) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      const position = flow.current?.screenToFlowPosition({ x: event.clientX - bounds.left, y: event.clientY - bounds.top }) ?? { x: 0, y: 0 };
      if (createKind === 'note') {
        const note = await onCreateNote?.();
        if (note) { await reloadSources(); await makeSourceNode({ sourceType: 'note', sourceId: note.id }, position); }
      } else {
        const entity = await repository.createEntity({ projectId: projectId ?? null, name: '新实体', kind: '概念' });
        await reloadSources();
        await makeSourceNode({ sourceType: 'entity', sourceId: entity.id }, position);
        onEntitySelect(entity);
      }
    }}>
      {loading && <VectorBox copy as="span" className="view-loading"><LoaderCircle size={15}/>正在打开画布</VectorBox>}
      {canvas ? <><ReactFlow nodes={nodes} edges={edges} nodesDraggable={!smallScreen && interactive} nodesConnectable={interactive} elementsSelectable={interactive} selectionOnDrag={!smallScreen && interactive} onInit={instance => { flow.current = instance; void instance.setViewport(viewportRef.current); }} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={connection => void onConnect(connection)} onNodeClick={onNodeClick} onSelectionChange={onSelectionChange} onNodeDragStop={(_event, dragged) => {
        const next = nodesRef.current.map(node => node.id === dragged.id ? { ...node, data: { ...node.data, layoutState: 'manual' as const } } : node);
        scheduleSave(next, undefined, [dragged.id]);
      }} onMoveEnd={(_event, nextViewport) => scheduleSave(undefined, nextViewport)} onPaneClick={() => setSelectedNodeIds([])} panOnDrag={[1]} panActivationKeyCode="Space" zoomOnScroll proOptions={{ hideAttribution: true }} defaultViewport={canvas?.viewport ?? initialViewport}>
        <Background color="var(--border)" gap={24}/><Controls onInteractiveChange={setInteractive}/>
      </ReactFlow><VectorBox copy as="div" className="canvas-node-list" aria-label="画布来源列表"><VectorCopy as="span">来源 · {nodes.length}</VectorCopy>{nodes.map(node => <VectorButton type="button" key={node.id} aria-pressed={selectedNodeIds.includes(node.id)} onClick={() => { setSelectedNodeIds([node.id]); void flow.current?.setCenter(node.position.x + node.data.width / 2, node.position.y + node.data.height / 2, { duration: 160 }); }}>{node.data.title} · {sourceMap.has(`${node.data.source.sourceType}:${node.data.source.sourceId}`) ? node.data.source.sourceType : '来源不可用'}</VectorButton>)}</VectorBox></> : <VectorCopy as="div" className="canvas-empty"><VectorCopy as="h2">{loading ? '正在读取知识画布…' : canvases.length ? '选择或新建知识画布' : '此项目还没有知识画布'}</VectorCopy><VectorCopy as="p">知识画布只整理项目中的实体、笔记、素材、事件及其来源关系；布局不会改写来源正文。</VectorCopy>{projectId === undefined ? <VectorCopy as="span">先选择项目，再创建知识画布。</VectorCopy> : null}</VectorCopy>}
    </VectorBox>
  </section>;
}
