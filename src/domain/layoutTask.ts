import type { LayoutPreview } from './explorer';

export interface LayoutTaskNode { id: string; x: number; y: number; width: number; height: number; movable: boolean; }
export interface LayoutTaskInput { nodes: LayoutTaskNode[]; edges: Array<{ source: string; target: string }>; algorithm: 'canvas-grid' | 'mindmap-tree'; }
interface WorkerMessage { id: string; type: 'progress' | 'result' | 'error'; completed?: number; total?: number; positions?: Record<string, { x: number; y: number }>; conflicts?: string[]; message?: string; }

export function runLayoutTask(input: LayoutTaskInput, onProgress: (progress: number) => void): { promise: Promise<LayoutPreview>; cancel: () => void } {
  const id = crypto.randomUUID();
  const worker = new Worker(new URL('../workers/layout.worker.ts', import.meta.url), { type: 'module' });
  let settled = false;
  let rejectTask: (error: Error) => void = () => undefined;
  const promise = new Promise<LayoutPreview>((resolve, reject) => {
    rejectTask = reject;
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      if (message.id !== id) return;
      if (message.type === 'progress') { onProgress(message.total ? message.completed! / message.total : 1); return; }
      settled = true;
      worker.terminate();
      if (message.type === 'error') { reject(new Error(message.message ?? '布局计算失败。')); return; }
      const nodes = new Map(input.nodes.map(node => [node.id, node]));
      const movedNodes = Object.entries(message.positions ?? {}).flatMap(([nodeId, to]) => {
        const node = nodes.get(nodeId);
        return node?.movable && (node.x !== to.x || node.y !== to.y) ? [{ nodeId, from: { x: node.x, y: node.y }, to }] : [];
      });
      resolve({ movedNodes, addedEdges: [], conflicts: message.conflicts ?? [], algorithm: input.algorithm === 'mindmap-tree' ? '树层级布局（Worker）' : '稳定网格布局（Worker）' });
    };
    worker.onerror = event => { settled = true; worker.terminate(); reject(new Error(event.message || '布局 Worker 出错。')); };
    worker.postMessage({ id, ...input });
  });
  return {
    promise,
    cancel: () => {
      if (settled) return;
      settled = true;
      worker.postMessage({ id, type: 'cancel' });
      worker.terminate();
      rejectTask(new DOMException('布局计算已取消。', 'AbortError'));
    },
  };
}
