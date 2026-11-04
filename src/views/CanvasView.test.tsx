// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { CanvasView } from './CanvasView';
import type { ExplorerCanvas, ExplorerCanvasNode } from '../domain/explorer';
import type { ExplorerRepository } from '../repositories/explorerRepository';
import type { ViewWorkspaceStore } from '../state/viewWorkspace';

vi.mock('@xyflow/react', async () => {
  const React = await import('react');
  type MockNode = { id: string; data: { title: string } };
  return {
    Background: () => null,
    Controls: () => null,
    ReactFlow: ({ nodes = [], children, onNodeClick, onMoveEnd, onConnect }: { nodes?: MockNode[]; children?: ReactNode; onNodeClick?: (event: unknown, node: MockNode) => void; onMoveEnd?: (event: unknown, viewport: { x: number; y: number; zoom: number }) => void; onConnect?: (connection: { source: string; target: string; sourceHandle: null; targetHandle: null }) => void }) => <div>
      {nodes.map(node => <button key={node.id} type="button" onClick={event => onNodeClick?.(event, node)}>{node.data.title}</button>)}
      <button type="button" onClick={() => onMoveEnd?.(null, { x: 3, y: 4, zoom: 1 })}>simulate viewport change</button>
      <button type="button" onClick={() => onMoveEnd?.(null, { x: 8, y: 9, zoom: 1.2 })}>simulate newer viewport</button>
      <button type="button" onClick={() => onConnect?.({ source: 'node-a', target: 'node-b', sourceHandle: null, targetHandle: null })}>simulate connection</button>
      {children}
    </div>,
    useEdgesState: (initial: unknown[]) => { const [value, setValue] = React.useState(initial); return [value, setValue, () => {}]; },
    useNodesState: (initial: unknown[]) => { const [value, setValue] = React.useState(initial); return [value, setValue, () => {}]; },
  };
});

const projectId = '11111111-1111-4111-8111-111111111111';
let registeredFlush: (() => Promise<void>) | null = null;
const canvas: ExplorerCanvas = { id: '22222222-2222-4222-8222-222222222222', projectId, name: 'Research', viewport: { x: 0, y: 0, zoom: 1 }, revision: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', deletedAt: null };
const source = { sourceType: 'entity' as const, sourceId: '33333333-3333-4333-8333-333333333333' };
const node: ExplorerCanvasNode = { id: '44444444-4444-4444-8444-444444444444', canvasId: canvas.id, nodeType: 'entity', source, dataJson: '{}', x: 10, y: 20, width: 180, height: 96, collapsed: false, color: null, groupId: null, zIndex: 0, layoutState: 'auto', revision: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', deletedAt: null };

function setup(overrides: Record<string, unknown> = {}) {
  const repository = {
    listCanvases: vi.fn().mockResolvedValue([]),
    listCanvasSources: vi.fn().mockResolvedValue([]),
    listCanvasNodes: vi.fn().mockResolvedValue([]),
    listCanvasEdges: vi.fn().mockResolvedValue([]),
    listHistory: vi.fn().mockResolvedValue([]),
    applyHistory: vi.fn(),
    createCanvas: vi.fn(),
    createCanvasNode: vi.fn(),
    createCanvasEdge: vi.fn(),
    listEntityRelations: vi.fn().mockResolvedValue([]),
    saveCanvasLayout: vi.fn(),
    ...overrides,
  } as unknown as ExplorerRepository;
  const store = { getState: () => ({ registerFlush: (_key: string, callback: () => Promise<void>) => { registeredFlush = callback; return () => { if (registeredFlush === callback) registeredFlush = null; }; } }) } as unknown as ViewWorkspaceStore;
  render(<CanvasView projectId={projectId} repository={repository} store={store} onEntitySelect={() => {}} onRelationSelect={() => {}}/>);
  return repository;
}

afterEach(() => { cleanup(); registeredFlush = null; });

describe('knowledge canvas lifecycle and recovery', () => {
  it('does not write when an empty project canvas is opened; creation is explicit and named', async () => {
    const repository = setup({ createCanvas: vi.fn().mockResolvedValue(canvas) });
    expect(await screen.findByText('此项目还没有知识画布')).toBeInTheDocument();
    expect(repository.createCanvas).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox', { name: '新知识画布名称' }), { target: { value: '人物关系' } });
    fireEvent.click(screen.getByRole('button', { name: '新建知识画布' }));
    await waitFor(() => expect(repository.createCanvas).toHaveBeenCalledWith({ projectId, name: '人物关系' }, expect.any(String)));
  });

  it('retries a failed named-canvas creation with its original operation identity', async () => {
    const createCanvas = vi.fn().mockRejectedValueOnce(new Error('create unavailable')).mockResolvedValueOnce(canvas);
    setup({ createCanvas });
    await screen.findByText('此项目还没有知识画布');
    fireEvent.click(screen.getByRole('button', { name: '新建知识画布' }));
    await screen.findByText('create unavailable');
    await expect(registeredFlush?.()).rejects.toThrow('未完成操作');
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(createCanvas).toHaveBeenCalledTimes(2));
    expect(createCanvas.mock.calls[1]).toEqual(createCanvas.mock.calls[0]);
    await expect(registeredFlush?.()).resolves.toBeUndefined();
  });

  it('retries a failed source-node write with the original operation and preserves the selected source', async () => {
    const createCanvasNode = vi.fn().mockRejectedValueOnce(new Error('disk busy')).mockResolvedValueOnce(node);
    setup({ listCanvases: vi.fn().mockResolvedValue([canvas]), listCanvasSources: vi.fn().mockResolvedValue([{ ...source, title: 'Ada', subtitle: '人物' }]), createCanvasNode });
    await screen.findByRole('combobox', { name: '添加知识来源' });
    fireEvent.change(screen.getByRole('combobox', { name: '添加知识来源' }), { target: { value: `entity:${source.sourceId}` } });
    fireEvent.click(screen.getByRole('button', { name: '添加来源节点' }));
    await screen.findByText('disk busy');
    await expect(registeredFlush?.()).rejects.toThrow('未完成操作');
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(createCanvasNode).toHaveBeenCalledTimes(2));
    await expect(registeredFlush?.()).resolves.toBeUndefined();
    expect(createCanvasNode).toHaveBeenCalledTimes(2);
    expect(createCanvasNode.mock.calls[1]?.[2]).toBe(createCanvasNode.mock.calls[0]?.[2]);
    expect(createCanvasNode.mock.calls[1]?.[0]).toEqual(createCanvasNode.mock.calls[0]?.[0]);
  });

  it('retries a failed layout with the same operation, snapshot, and expected revision after conflict', async () => {
    const conflict = Object.assign(new Error('conflict'), { code: 'conflict' });
    const saveCanvasLayout = vi.fn().mockRejectedValue(conflict);
    setup({ listCanvases: vi.fn().mockResolvedValue([canvas]), listCanvasNodes: vi.fn().mockResolvedValue([node]), listCanvasSources: vi.fn().mockResolvedValue([{ ...source, title: 'Ada', subtitle: '人物' }]), saveCanvasLayout });
    await screen.findByRole('button', { name: 'Ada' });
    fireEvent.click(screen.getByRole('button', { name: 'simulate viewport change' }));
    await waitFor(() => expect(saveCanvasLayout).toHaveBeenCalledTimes(1), { timeout: 2000 });
    fireEvent.click(await screen.findByRole('button', { name: '重试' }));
    await waitFor(() => expect(saveCanvasLayout).toHaveBeenCalledTimes(2));
    expect(saveCanvasLayout.mock.calls[1]).toEqual(saveCanvasLayout.mock.calls[0]);
    expect(saveCanvasLayout.mock.calls[0]?.[2]).toBe(canvas.revision);
  });

  it('replays a fixed layout snapshot before saving newer local layout changes', async () => {
    const saveCanvasLayout = vi.fn().mockRejectedValueOnce(new Error('response unknown')).mockResolvedValueOnce({ ...canvas, revision: 2 }).mockResolvedValueOnce({ ...canvas, revision: 3 });
    setup({ listCanvases: vi.fn().mockResolvedValue([canvas]), listCanvasNodes: vi.fn().mockResolvedValue([node]), saveCanvasLayout });
    await screen.findByRole('button', { name: 'simulate viewport change' });
    fireEvent.click(screen.getByRole('button', { name: 'simulate viewport change' }));
    await waitFor(() => expect(saveCanvasLayout).toHaveBeenCalledTimes(1), { timeout: 2000 });
    fireEvent.click(screen.getByRole('button', { name: 'simulate newer viewport' }));
    fireEvent.click(await screen.findByRole('button', { name: '重试' }));
    await waitFor(() => expect(saveCanvasLayout).toHaveBeenCalledTimes(3), { timeout: 2500 });
    expect(saveCanvasLayout.mock.calls[1]).toEqual(saveCanvasLayout.mock.calls[0]);
    expect(saveCanvasLayout.mock.calls[2]?.[2]).toBe(2);
    expect(saveCanvasLayout.mock.calls[2]?.[3]).toEqual({ x: 8, y: 9, zoom: 1.2 });
    expect(saveCanvasLayout.mock.calls[2]?.[6]).not.toBe(saveCanvasLayout.mock.calls[0]?.[6]);
  });

  it('retries a failed canvas connection with the same operation identity', async () => {
    const edge = { id: '55555555-5555-4555-8555-555555555555', canvasId: canvas.id, sourceNodeId: 'node-a', targetNodeId: 'node-b', relationId: null, edgeKind: 'freeform' as const, label: null };
    const createCanvasEdge = vi.fn().mockRejectedValueOnce(new Error('connection unavailable')).mockResolvedValueOnce(edge);
    setup({ listCanvases: vi.fn().mockResolvedValue([canvas]), createCanvasEdge });
    await screen.findByRole('button', { name: 'simulate connection' });
    fireEvent.click(screen.getByRole('button', { name: 'simulate connection' }));
    await screen.findByText('connection unavailable');
    await expect(registeredFlush?.()).rejects.toThrow('未完成操作');
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(createCanvasEdge).toHaveBeenCalledTimes(2));
    expect(createCanvasEdge.mock.calls[1]).toEqual(createCanvasEdge.mock.calls[0]);
    await expect(registeredFlush?.()).resolves.toBeUndefined();
  });

  it('creates a connection from source selectors without relying on a drag gesture', async () => {
    const secondNode = { ...node, id: '66666666-6666-4666-8666-666666666666', source: { ...source, sourceId: '77777777-7777-4777-8777-777777777777' }, x: 240 };
    const createCanvasEdge = vi.fn().mockResolvedValue({ id: '55555555-5555-4555-8555-555555555555', canvasId: canvas.id, sourceNodeId: node.id, targetNodeId: secondNode.id, relationId: null, edgeKind: 'freeform', label: null });
    setup({ listCanvases: vi.fn().mockResolvedValue([canvas]), listCanvasNodes: vi.fn().mockResolvedValue([node, secondNode]), createCanvasEdge });
    await screen.findByRole('combobox', { name: '连接起点' });
    fireEvent.change(screen.getByRole('combobox', { name: '连接起点' }), { target: { value: node.id } });
    fireEvent.change(screen.getByRole('combobox', { name: '连接终点' }), { target: { value: secondNode.id } });
    fireEvent.click(screen.getByRole('button', { name: '创建连接' }));
    await waitFor(() => expect(createCanvasEdge).toHaveBeenCalledTimes(1));
    expect(createCanvasEdge.mock.calls[0]?.[0]).toMatchObject({ sourceNodeId: node.id, targetNodeId: secondNode.id });
  });

  it('keeps toolbar controls in ordinary Tab and Shift+Tab focus order', async () => {
    setup({ listCanvases: vi.fn().mockResolvedValue([canvas]) });
    await screen.findByRole('combobox', { name: '切换知识画布' });
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: '切换知识画布' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: '新知识画布名称' }));
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: '切换知识画布' }));
  });

  it('switches only after an explicit selection and reads the selected project canvas', async () => {
    const otherCanvas = { ...canvas, id: '88888888-8888-4888-8888-888888888888', name: 'Events' };
    const listCanvasNodes = vi.fn().mockResolvedValue([]);
    const repository = setup({ listCanvases: vi.fn().mockResolvedValue([canvas, otherCanvas]), listCanvasNodes });
    const selector = await screen.findByRole('combobox', { name: '切换知识画布' });
    fireEvent.change(selector, { target: { value: otherCanvas.id } });
    await waitFor(() => expect(listCanvasNodes).toHaveBeenCalledWith(otherCanvas.id));
    expect(repository.createCanvas).not.toHaveBeenCalled();
  });

  it('keeps a node identifiable and selectable after its source record disappears', async () => {
    setup({ listCanvases: vi.fn().mockResolvedValue([canvas]), listCanvasNodes: vi.fn().mockResolvedValue([node]), listCanvasSources: vi.fn().mockResolvedValue([]) });
    fireEvent.click(await screen.findByRole('button', { name: '来源已删除' }));
    expect(screen.getAllByText(/来源不可用/).length).toBeGreaterThan(0);
    expect(screen.getByText(new RegExp(source.sourceId.slice(0, 8)))).toBeInTheDocument();
  });
});
