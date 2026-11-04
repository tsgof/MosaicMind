// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { TopicNode } from './TopicNode';
import { MindmapWorkspace } from './workspace';
import type { MindmapRepository } from './repository';
vi.mock('@xyflow/react', () => ({ Handle: () => null, Position: { Left: 'left', Right: 'right' } }));
const workspaces: MindmapWorkspace[] = [];
afterEach(() => {
  cleanup();
  workspaces.forEach((w) => w.dispose());
  workspaces.length = 0;
});
async function setup(prepare?: (workspace: MindmapWorkspace) => string) {
  const port: MindmapRepository = {
      versions: async () => ({ mapId: "", currentRevision: 0, items: [] }), version: async () => { throw Error("not found"); },
    list: async () => ({ items: [], more: false }),
    load: async () => null,
    receipt: async () => null,
    commit: async (intent) => ({
      operationId: intent.value.operationId,
      mapId: intent.value.mapId,
      requestHash: intent.requestHash,
      localVersion: intent.value.localVersion,
      revision: intent.value.expectedRevision + 1,
      deletedAt: null,
      updatedAt: 'now',
    }),
    checkpoint: async () => undefined,
    checkpoints: async () => [],
    clearCheckpoint: async () => undefined,
    view: async () => null,
    clearRecent: async () => undefined,
  };
  const workspace = new MindmapWorkspace(port);
  workspaces.push(workspace);
  await workspace.create(null);
  const topicId = prepare ? prepare(workspace) : workspace.get()!.document.topics[0]!.id;
  const topic = workspace.get()!.document.topics.find((t) => t.id === topicId)!;
  workspace.beginEdit(topic.id);
  const props: ComponentProps<typeof TopicNode> = {
    id: topic.id,
    type: 'topic',
    data: {
      topic,
      workspace,
      edit: topic.text,
      descendantCount: 0,
      side: 'right',
      branchColor: '#123456',
      drop: false,
    },
    selected: true,
    dragging: false,
    draggable: true,
    selectable: true,
    deletable: true,
    isConnectable: false,
    positionAbsoluteX: 0,
    positionAbsoluteY: 0,
    zIndex: 0,
  };
  render(
    <div className="map-canvas" tabIndex={0}>
      <TopicNode {...props} />
    </div>,
  );
  return { workspace, input: screen.getByRole('textbox', { name: '编辑主题文字' }) };
}
describe('topic input ownership and candidate guards', () => {
  it('history focus does not commit the unconfirmed draft', async () => {
    const { workspace, input } = await setup();
    fireEvent.change(input, { target: { value: '历史期间保留输入' } });
    await act(async () => { await workspace.versions.open(); });
    const before = workspace.get()!;
    fireEvent.blur(input);
    expect(workspace.get()).toBe(before);
  });
  it('keeps Enter and Escape inside native composition and 229/repeat guards', async () => {
    const { workspace, input } = await setup();
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: '待确认中文' } });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
    fireEvent.keyDown(input, { key: 'Escape', keyCode: 27 });
    expect(workspace.get()!.edit?.text).toBe('待确认中文');
    fireEvent.compositionEnd(input);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
    });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 13, repeat: true });
    expect(workspace.get()!.edit).not.toBeNull();
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
    expect(workspace.get()!.edit?.topicId).not.toBe(workspace.get()!.document.rootId);
    expect(workspace.get()!.document.topics).toHaveLength(2);
    expect(workspace.get()!.document.topics[0]!.text).toBe('待确认中文');
  });
  it('does not let the previous candidate-end timer release a new composition', async () => {
    vi.useFakeTimers();
    const { workspace, input } = await setup();
    fireEvent.compositionStart(input);
    fireEvent.compositionEnd(input);
    fireEvent.compositionStart(input);
    act(() => vi.advanceTimersByTime(1));
    expect(workspace.get()!.composing).toBe(true);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(workspace.get()!.document.topics).toHaveLength(1);
    fireEvent.compositionEnd(input);
    act(() => vi.advanceTimersByTime(1));
    expect(workspace.get()!.composing).toBe(false);
    vi.useRealTimers();
  });
  it.each([false, true])('keeps Tab focus traversal available (shift=%s) without adding topics', async (shiftKey) => {
    const { workspace, input } = await setup();
    fireEvent.change(input, { target: { value: '父主题' } });
    expect(fireEvent.keyDown(input, { key: 'Tab', shiftKey, keyCode: 9 })).toBe(true);
    expect(fireEvent.keyDown(input, { key: 'Tab', shiftKey, repeat: true, keyCode: 9 })).toBe(true);
    expect(workspace.get()!.document.topics).toHaveLength(1);
    expect(workspace.get()!.edit?.text).toBe('父主题');
    expect(fireEvent.keyDown(input, { key: 'Enter', shiftKey: true, keyCode: 13 })).toBe(true);
  });
  it('creates a child topic with Tab only in explicit structure mode', async () => {
    const { workspace, input } = await setup();
    act(() => { workspace.mode(true); });
    fireEvent.change(input, { target: { value: '父主题' } });
    expect(fireEvent.keyDown(input, { key: 'Tab', keyCode: 9 })).toBe(false);
    expect(workspace.get()!.document.topics).toHaveLength(2);
    expect(workspace.get()!.document.topics[0]!.text).toBe('父主题');
    expect(workspace.get()!.edit?.topicId).not.toBe(workspace.get()!.document.rootId);
  });
  it('promotes the edited topic with Shift+Tab only in explicit structure mode', async () => {
    const { workspace, input } = await setup((w) => {
      w.command({ type: 'add', parentId: w.get()!.document.rootId });
      w.command({ type: 'add', parentId: w.get()!.document.topics.at(-1)!.id });
      return w.get()!.document.topics.at(-1)!.id;
    });
    const leaf = workspace.get()!.edit!.topicId;
    fireEvent.change(input, { target: { value: '待提升' } });
    expect(fireEvent.keyDown(input, { key: 'Tab', shiftKey: true, keyCode: 9 })).toBe(true);
    expect(workspace.get()!.document.topics.find((t) => t.id === leaf)!.parentId).toBe(workspace.get()!.document.topics[1]!.id);
    act(() => { workspace.mode(true); });
    const before = workspace.get()!.history.length;
    expect(fireEvent.keyDown(input, { key: 'Tab', shiftKey: true, keyCode: 9 })).toBe(false);
    const after = workspace.get()!;
    expect(after.document.topics.find((t) => t.id === leaf)!.parentId).toBe(after.document.rootId);
    expect(after.edit).toBeNull();
    expect(after.history).toHaveLength(before + 1);
    expect(after.document.topics).toHaveLength(3);
  });
  it('preserves local undo keys and cancels the unconfirmed value with Escape', async () => {
    const { workspace, input } = await setup();
    fireEvent.change(input, { target: { value: 'unconfirmed' } });
    fireEvent.keyDown(input, { key: 'z', ctrlKey: true, keyCode: 90 });
    expect(workspace.get()!.history).toHaveLength(0);
    fireEvent.keyDown(input, { key: 'Escape', keyCode: 27 });
    expect(workspace.get()!.document.topics[0]!.text).toBe('中心主题');
  });
  it('ignores late events from an editor belonging to a different active map', async () => {
    const { workspace, input } = await setup();
    await workspace.create(null);
    workspace.beginEdit(workspace.get()!.document.rootId);
    workspace.input('另一会话');
    fireEvent.change(input, { target: { value: '旧会话迟到输入' } });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
    expect(workspace.get()!.edit?.text).toBe('另一会话');
  });
});
