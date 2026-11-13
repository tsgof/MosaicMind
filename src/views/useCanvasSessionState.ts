import { useEdgesState, useNodesState, type Edge, type ReactFlowInstance } from '@xyflow/react';
import { useEffect, useRef, useState } from 'react';
import type {
  CanvasSource,
  CanvasViewport,
  ExplorerCanvas,
  ExplorerSource,
  LayoutPreview,
  NodeLayoutInput,
} from '../domain/explorer';
import type { runLayoutTask } from '../domain/layoutTask';
import { useExplorerHistory } from '../state/useExplorerHistory';
import { initialViewport, type CanvasFlowNode, type CanvasViewProps } from './CanvasViewTypes';
export function useCanvasSessionState(
  repository: CanvasViewProps['repository'],
  projectId: CanvasViewProps['projectId'],
) {
  const [canvases, setCanvases] = useState<ExplorerCanvas[]>([]);
  const [canvas, setCanvas] = useState<ExplorerCanvas | null>(null);
  const [sources, setSources] = useState<ExplorerSource[]>([]);
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [connectionSourceId, setConnectionSourceId] = useState('');
  const [connectionTargetId, setConnectionTargetId] = useState('');
  const [selectedSource, setSelectedSource] = useState('');
  const [canvasName, setCanvasName] = useState('知识画布');
  const [creatingCanvas, setCreatingCanvas] = useState(false);
  const [projectLoaded, setProjectLoaded] = useState(false);
  const [addingSource, setAddingSource] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [createKind, setCreateKind] = useState<'entity' | 'note'>('entity');
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<LayoutPreview | null>(null);
  const {
    undoEntries,
    redoEntries,
    refresh: refreshHistory,
    apply: applyHistory,
  } = useExplorerHistory(repository, projectId, 'canvas', canvas?.id ?? null);
  const [taskProgress, setTaskProgress] = useState<number | null>(null);
  const layoutTask = useRef<ReturnType<typeof runLayoutTask> | null>(null);
  useEffect(() => () => layoutTask.current?.cancel(), []);
  const [loading, setLoading] = useState(false);
  const [smallScreen, setSmallScreen] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 640px)').matches,
  );
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<string[]>([]);
  const flow = useRef<ReactFlowInstance<CanvasFlowNode, Edge> | null>(null);
  const canvasRef = useRef<ExplorerCanvas | null>(canvas);
  const nodesRef = useRef<CanvasFlowNode[]>(nodes);
  const viewportRef = useRef<CanvasViewport>(initialViewport);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const queued = useRef(false);
  const dirtyRef = useRef(false);
  const flushFailureRef = useRef(false);
  const pendingNodeIds = useRef(new Set<string>());
  const pendingMode = useRef<'manual' | 'auto'>('manual');
  const saveGeneration = useRef(0);
  const savePendingRef = useRef<() => Promise<boolean>>(async () => true);
  const activeWrites = useRef(0);
  const failedWrites = useRef(new Set<'create' | 'source' | 'connection'>());
  const loadSequence = useRef(0);
  const loadTarget = useRef<ExplorerCanvas | null>(null);
  const createIntent = useRef<{
    input: { projectId: string | null; name: string };
    operationId: ReturnType<typeof crypto.randomUUID>;
  } | null>(null);
  const addIntent = useRef<{
    canvasId: string;
    projectId: string | null;
    source: CanvasSource;
    position: { x: number; y: number };
    operationId: ReturnType<typeof crypto.randomUUID>;
  } | null>(null);
  const connectIntent = useRef<{
    canvasId: string;
    projectId: string | null;
    sourceNodeId: string;
    targetNodeId: string;
    relationId?: string;
    relationResolved: boolean;
    operationId: ReturnType<typeof crypto.randomUUID>;
  } | null>(null);
  const layoutIntent = useRef<{
    canvasId: string;
    projectId: string | null;
    expectedRevision: number;
    viewport: CanvasViewport;
    layouts: NodeLayoutInput[];
    mode: 'manual' | 'auto';
    generation: number;
    operationId: ReturnType<typeof crypto.randomUUID>;
  } | null>(null);
  nodesRef.current = nodes;
  canvasRef.current = canvas;

  return {
    canvases,
    setCanvases,
    canvas,
    setCanvas,
    sources,
    setSources,
    nodes,
    setNodes,
    onNodesChange,
    edges,
    setEdges,
    onEdgesChange,
    selectedNodeIds,
    setSelectedNodeIds,
    connectionSourceId,
    setConnectionSourceId,
    connectionTargetId,
    setConnectionTargetId,
    selectedSource,
    setSelectedSource,
    canvasName,
    setCanvasName,
    creatingCanvas,
    setCreatingCanvas,
    projectLoaded,
    setProjectLoaded,
    addingSource,
    setAddingSource,
    connecting,
    setConnecting,
    saveState,
    setSaveState,
    createKind,
    setCreateKind,
    error,
    setError,
    dirty,
    setDirty,
    preview,
    setPreview,
    undoEntries,
    redoEntries,
    refreshHistory,
    applyHistory,
    taskProgress,
    setTaskProgress,
    layoutTask,
    loading,
    setLoading,
    smallScreen,
    setSmallScreen,
    selectedEdgeIds,
    setSelectedEdgeIds,
    flow,
    canvasRef,
    nodesRef,
    viewportRef,
    saveTimer,
    saving,
    queued,
    dirtyRef,
    flushFailureRef,
    pendingNodeIds,
    pendingMode,
    saveGeneration,
    savePendingRef,
    activeWrites,
    failedWrites,
    loadSequence,
    loadTarget,
    createIntent,
    addIntent,
    connectIntent,
    layoutIntent,
  };
}
