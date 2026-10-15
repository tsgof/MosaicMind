interface LayoutNodeInput { id: string; x: number; y: number; width: number; height: number; movable: boolean; }
interface LayoutRequest { id: string; algorithm: 'canvas-grid' | 'mindmap-tree'; nodes: LayoutNodeInput[]; edges: Array<{ source: string; target: string }>; }
type LayoutMessage = LayoutRequest | { id: string; type: 'cancel' };
type LayoutResponse = { id: string; type: 'progress'; completed: number; total: number } | { id: string; type: 'result'; positions: Record<string, { x: number; y: number }>; conflicts: string[] } | { id: string; type: 'error'; message: string };

const cancelled = new Set<string>();
self.onmessage = event => {
  const message = event.data as LayoutMessage;
  if ('type' in message && message.type === 'cancel') { cancelled.add(message.id); return; }
  void compute(message as LayoutRequest);
};

async function compute(request: LayoutRequest) {
  let completed = 0;
  const total = Math.max(1, request.nodes.length + request.nodes.filter(node => node.movable).length);
  const reportProgress = async () => {
    completed += 1;
    if (completed % 16 === 0 || completed >= total) {
      const response: LayoutResponse = { id: request.id, type: 'progress', completed: Math.min(completed, total), total };
      self.postMessage(response);
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    return cancelled.has(request.id);
  };
  try {
    const movable = request.nodes.filter(node => node.movable);
    const fixed = request.nodes.filter(node => !node.movable);
    const positions: Record<string, { x: number; y: number }> = {};
    const rowById = new Map<string, number>();
    const depthById = new Map<string, number>();
    if (request.algorithm === 'mindmap-tree') {
      const children = new Map<string, string[]>();
      const incoming = new Set<string>();
      request.edges.forEach(edge => { children.set(edge.source, [...(children.get(edge.source) ?? []), edge.target]); incoming.add(edge.target); });
      const visited = new Set<string>();
      let nextRow = 0;
      const walk = async (id: string, depth: number): Promise<number> => {
        if (visited.has(id)) return rowById.get(id) ?? nextRow++;
        visited.add(id);
        if (await reportProgress()) return nextRow++;
        const rows: number[] = [];
        for (const child of children.get(id) ?? []) rows.push(await walk(child, depth + 1));
        const row = rows.length ? (rows[0]! + rows[rows.length - 1]!) / 2 : nextRow++;
        rowById.set(id, row); depthById.set(id, depth);
        return row;
      };
      for (const node of request.nodes) {
        if (!incoming.has(node.id) && !visited.has(node.id)) await walk(node.id, 0);
        if (cancelled.has(request.id)) { cancelled.delete(request.id); return; }
      }
    }
    for (let index = 0; index < request.nodes.length; index += 1) {
      if (await reportProgress()) { cancelled.delete(request.id); return; }
    }
    for (let index = 0; index < movable.length; index += 1) {
      if (cancelled.has(request.id)) { cancelled.delete(request.id); return; }
      const node = movable[index]!;
      positions[node.id] = request.algorithm === 'mindmap-tree' && rowById.has(node.id)
        ? { x: (depthById.get(node.id) ?? 0) * 250, y: rowById.get(node.id)! * 120 }
        : { x: (index % 4) * 290 + 48, y: Math.floor(index / 4) * 170 + 48 };
      if (await reportProgress()) { cancelled.delete(request.id); return; }
    }
    if (cancelled.has(request.id)) { cancelled.delete(request.id); return; }
    const conflicts = Object.entries(positions).flatMap(([id, point]) => fixed.some(node => Math.abs(node.x - point.x) < node.width && Math.abs(node.y - point.y) < node.height) ? [`节点 ${id.slice(0, 8)} 的目标位置与手动布局重叠`] : []);
    const response: LayoutResponse = { id: request.id, type: 'result', positions, conflicts };
    self.postMessage(response);
  } catch (error) {
    const response: LayoutResponse = { id: request.id, type: 'error', message: error instanceof Error ? error.message : '布局计算失败。' };
    self.postMessage(response);
  } finally {
    cancelled.delete(request.id);
  }
}
