// @vitest-environment jsdom
import { useEffect, useSyncExternalStore } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactFlowProps } from '@xyflow/react';
import { Canvas } from './Canvas';
import type { RelationFlowEdge } from './RelationEdge';
import type { TopicFlowNode } from './TopicNode';
import { MindmapWorkspace } from './workspace';
import { applyCommand, newDocument } from './domain';
import { computeLayout, type LayoutInput } from './layout';
import type { MindmapRepository } from './repository';
import { adoptUserNodes, getNodesInside, type InternalNodeBase } from '@xyflow/system';
const flow = vi.hoisted(() => ({
  getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
  setViewport: vi.fn(),
  fitBounds: vi.fn(),
  fitView: vi.fn(),
  setCenter: vi.fn(),
  zoomTo: vi.fn(),
}));
const worker = vi.hoisted(() => ({
  nodes: [] as TopicFlowNode[][],
  jobs: [] as { input: LayoutInput; resolve: (value: ReturnType<typeof computeLayout>) => void }[],
}));
vi.mock('./layoutClient', () => ({
  LayoutClient: class {
    cancel() {}
    request(input: LayoutInput) {
      return new Promise((resolve) => worker.jobs.push({ input, resolve }));
    }
  },
}));
vi.mock('@xyflow/react', () => ({
  MarkerType: { ArrowClosed: 'arrowclosed' },
  Background: () => null,
  BackgroundVariant: { Dots: 'dots' },
  ReactFlow: function TestFlow(props: ReactFlowProps<TopicFlowNode>) {
    const { onInit } = props;
    worker.nodes.push(props.nodes ?? []);
    useEffect(() => {
      onInit?.(flow as never);
    }, [onInit]);
    return (
      <div>
        {props.nodes?.map((n) => (
          <button
            key={n.id}
            data-testid={`node-${n.id}`}
            data-endpoint={n.data.relationEndpoint ? 'yes' : 'no'}
            data-candidate={n.data.endpointCandidate ? 'yes' : 'no'}
            data-hidden={n.data.hiddenRelations?.total ?? 0}
            onClick={(e) => {
              props.onNodesChange?.([{ type: 'select', id: n.id, selected: true }]);
              props.onNodeClick?.(e, n);
            }}
          >
            {n.data.topic.text}
          </button>
        ))}
        <svg>
          {props.edges
            ?.filter((e) => e.type === 'relationship')
            .map((e) => (
              <path key={e.id} data-testid={`edge-${e.id}`} d={(e as RelationFlowEdge).data?.geometry.path} />
            ))}
        </svg>
      </div>
    );
  },
  Handle: () => null,
  Position: { Left: 'left', Right: 'right' },
  BaseEdge: () => null,
}));
const workspaces: MindmapWorkspace[] = [];
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText: (text: string) => ({ width: text.length * 8 }),
  } as CanvasRenderingContext2D);
});
afterEach(() => {
  cleanup();
  workspaces.splice(0).forEach((w) => w.dispose());
  worker.jobs.length = 0;
  worker.nodes.length = 0;
  vi.restoreAllMocks();
});
async function setup() {
  let d = newDocument(null);
  for (let i = 0; i < 3; i++) d = applyCommand(d, { type: 'add', parentId: d.rootId });
  d = applyCommand(d, { type: 'add', parentId: d.topics[1]!.id });
  const r = {
    id: 'cross',
    mapId: d.id,
    sourceId: d.topics.at(-1)!.id,
    targetId: d.topics[2]!.id,
    label: 'link',
    direction: 'both' as const,
    line: 'dashed' as const,
    color: '#123456',
    routing: { kind: 'curve' as const, bend: 120 },
  };
  d = applyCommand(d, { type: 'relationship', relationship: r });
  const repository = {
    load: async () => ({ document: d, revision: 1, deletedAt: null }),
    view: async () => null,
    checkpoint: async () => {},
  } as unknown as MindmapRepository;
  const w = new MindmapWorkspace(repository);
  workspaces.push(w);
  await w.open(d.id);
  const controls = vi.fn(),
    onLayout = vi.fn();
  function Host() {
    useSyncExternalStore(w.store.subscribe, w.store.getState);
    const s = w.get()!;
    return (
      <Canvas
        session={s}
        workspace={w}
        relationshipSource={null}
        controls={controls}
        onLayout={onLayout}
        context={() => {}}
        onTopic={(id) => {
          if (w.endpointDraft()) w.previewEndpoint(id);
          else w.select([id]);
        }}
      />
    );
  }
  render(<Host />);
  return { w, d, r };
}
function finish(index = worker.jobs.length - 1) {
  const job = worker.jobs[index]!;
  act(() => job.resolve(computeLayout({ ...job.input, requestId: index })));
}
describe('canvas input isolation', () => {
  it('keeps offscreen nodes virtual after immutable document updates without DOM handle discovery', async () => {
    const { w, d } = await setup();
    finish();
    await screen.findByTestId(`node-${d.rootId}`);
    const checkViewport = () => {
      const nodes = worker.nodes.at(-1)!;
      const lookup = new Map<string, InternalNodeBase<TopicFlowNode>>();
      adoptUserNodes(nodes, lookup, new Map());
      expect(getNodesInside(lookup, { x: 1e7, y: 1e7, width: 100, height: 100 })).toHaveLength(0);
      expect([...lookup.values()].every((n) => n.internals.handleBounds?.source?.length)).toBe(true);
    };
    checkViewport();
    act(() => w.command({ type: 'topics', ids: [d.rootId], patch: { text: '确认新内容' } }));
    finish();
    await act(async () => {});
    checkViewport();
  });
  it('updates edited text while retaining unrelated flow node identity, selection and geometry', async () => {
    const { w, d } = await setup();
    finish();
    await screen.findByTestId(`node-${d.rootId}`);
    act(() => {
      w.select([d.rootId]);
      w.beginEdit(d.rootId);
    });
    const before = worker.nodes.at(-1)!;
    act(() => w.input('中文候选确认后的文字'));
    const after = worker.nodes.at(-1)!;
    expect(after.find((n) => n.id === d.rootId)?.data.edit).toBe('中文候选确认后的文字');
    expect(after.find((n) => n.id === d.rootId)?.selected).toBe(true);
    for (const node of before.filter((n) => n.id !== d.rootId)) expect(after.find((n) => n.id === node.id)).toBe(node);
    expect(worker.jobs).toHaveLength(1); // Typing does not launch content layout before confirmation.
    act(() => w.composition(true));
    expect(worker.nodes.at(-1)!.every((n) => !n.draggable)).toBe(true);
  });
});
describe('relationship canvas and layout races', () => {
  it('highlights both endpoints and previews a canvas target without React Flow selection cancelling the draft', async () => {
    const { w, d, r } = await setup();
    finish();
    await screen.findByTestId(`node-${r.sourceId}`);
    act(() => w.select([], r.id));
    expect(screen.getByTestId(`node-${r.sourceId}`).getAttribute('data-endpoint')).toBe('yes');
    expect(screen.getByTestId(`node-${r.targetId}`).getAttribute('data-endpoint')).toBe('yes');
    const original = screen.getByTestId('edge-cross').getAttribute('d');
    act(() => w.startEndpoint(r.id, 'targetId'));
    fireEvent.click(screen.getByTestId(`node-${d.topics[3]!.id}`));
    expect(w.endpointPreview()?.relationship.targetId).toBe(d.topics[3]!.id);
    expect(w.get()!.document.relationships[0]).toEqual(r);
    expect(screen.getByTestId('edge-cross').getAttribute('d')).not.toBe(original);
    act(() => w.cancelEndpoint());
    expect(screen.getByTestId('edge-cross').getAttribute('d')).toBe(original);
  });
  it('hides folded endpoints immediately and rejects a worker result superseded by the fold snapshot', async () => {
    const { w, d, r } = await setup();
    act(() => w.navigationFold(d.topics[1]!.id, true));
    finish(0);
    await act(async () => {});
    expect(screen.queryByTestId(`node-${r.sourceId}`)).toBeNull();
    finish();
    await waitFor(() => expect(screen.getByTestId(`node-${d.topics[1]!.id}`).getAttribute('data-hidden')).toBe('1'));
    expect(screen.queryByTestId('edge-cross')).toBeNull();
    act(() => w.revealRelationship(r.id));
    finish();
    await screen.findByTestId('edge-cross');
    expect(screen.getByTestId(`node-${r.sourceId}`).getAttribute('data-endpoint')).toBe('yes');
  });
  it('waits for the requested layout before locating both endpoints and drops a superseded locate request', async () => {
    const { w, d, r } = await setup();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      toJSON: () => ({}),
    });
    finish();
    await screen.findByTestId('edge-cross');
    act(() => w.navigationFold(d.topics[1]!.id, true));
    finish();
    await act(async () => {});
    act(() => w.revealRelationship(r.id));
    expect(flow.fitBounds).not.toHaveBeenCalled();
    act(() => w.select([d.rootId]));
    finish();
    await act(async () => {});
    expect(flow.fitBounds).not.toHaveBeenCalled();
    act(() => w.revealRelationship(r.id));
    finish();
    await waitFor(() => expect(flow.fitBounds).toHaveBeenCalledOnce());
    expect(flow.fitBounds.mock.calls[0]![0]).toMatchObject({ width: expect.any(Number), height: expect.any(Number) });
  });
});

it('search reveal waits for matching temporary-fold layout and restores viewport without selection/history writes', async () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 800,
    height: 600,
    x: 0,
    y: 0,
    left: 0,
    right: 800,
    top: 0,
    bottom: 600,
    toJSON: () => ({}),
  });
  const { w, d } = await setup();
  finish();
  await act(async () => {});
  const child = d.topics.at(-1)!;
  act(() => w.command({ type: 'topics', ids: [d.topics[1]!.id], patch: { collapsed: true } }));
  finish();
  await act(async () => {});
  const before = w.get()!;
  act(() => {
    w.search.open();
    w.search.query(child.text);
  });
  await waitFor(() => expect(w.search.store.getState().phase).toBe('ready'));
  const index = w.search.store.getState().ids.indexOf(child.id);
  flow.setViewport.mockClear();
  act(() => {
    w.search.activate(index);
  });
  expect(flow.setViewport).not.toHaveBeenCalled();
  finish();
  await act(async () => {});
  expect(flow.setViewport).toHaveBeenCalled();
  expect(worker.nodes.at(-1)!.find((n) => n.id === child.id)?.data.searchActive).toBe(true);
  expect(w.get()!.document).toBe(before.document);
  expect(w.get()!.history).toBe(before.history);
  expect(w.get()!.view.selection).toEqual(before.view.selection);
  act(() => w.search.close());
  expect(flow.setViewport).toHaveBeenLastCalledWith({ x: 0, y: 0, zoom: 1 }, { duration: 0 });
});

it('relationship reveal exits search and uses its own matching layout, retaining the original selection', async () => {
  const { w, d, r } = await setup();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 800,
    height: 600,
    x: 0,
    y: 0,
    left: 0,
    right: 800,
    top: 0,
    bottom: 600,
    toJSON: () => ({}),
  });
  finish();
  await act(async () => {});
  act(() => {
    w.search.open();
    w.search.query('主题');
  });
  await waitFor(() => expect(w.search.store.getState().phase).toBe('ready'));
  act(() => w.search.next(1));
  finish();
  await act(async () => {});
  act(() => w.revealRelationship(r.id));
  expect(w.search.store.getState().open).toBe(false);
  expect(w.get()!.relationId).toBe(r.id);
  expect(w.get()!.history).toHaveLength(0);
  finish();
  await waitFor(() => expect(flow.fitBounds).toHaveBeenCalled());
  expect(w.get()!.document.id).toBe(d.id);
});
