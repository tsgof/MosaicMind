// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { TopicNode } from './TopicNode';
import { MindmapWorkspace } from './workspace';
import type { MindmapRepository } from './repository';
vi.mock('@xyflow/react', () => ({ Handle: () => null, Position: { Left: 'left', Right: 'right' } }));
const workspaces: MindmapWorkspace[] = [];
afterEach(() => { cleanup(); workspaces.forEach((w) => w.dispose()); workspaces.length = 0; });
async function setup() {
  const port: MindmapRepository = {
    list: async () => ({ items: [], more: false }), load: async () => null, receipt: async () => null,
    commit: async (intent) => ({ operationId: intent.value.operationId, mapId: intent.value.mapId, requestHash: intent.requestHash, localVersion: intent.value.localVersion, revision: intent.value.expectedRevision + 1, deletedAt: null, updatedAt: 'now' }),
    checkpoint: async () => undefined, checkpoints: async () => [], clearCheckpoint: async () => undefined,
    view: async () => null, clearRecent: async () => undefined,
  };
  const workspace = new MindmapWorkspace(port); workspaces.push(workspace);
  await workspace.create(null);
  const topic = workspace.get()!.document.topics[0]!;
  workspace.beginEdit(topic.id);
  const props: ComponentProps<typeof TopicNode> = { id: topic.id, type: 'topic', data: { topic, workspace, edit: topic.text, descendantCount: 0, side: 'right', branchColor: '#123456', drop: false }, selected: true, dragging: false, draggable: true, selectable: true, deletable: true, isConnectable: false, positionAbsoluteX: 0, positionAbsoluteY: 0, zIndex: 0 };
  render(<div className="map-canvas" tabIndex={0}><TopicNode {...props} /></div>);
  return { workspace, input: screen.getByRole('textbox', { name: '编辑主题文字' }) };
}
describe('topic input ownership and candidate guards', () => {
  it('keeps Enter and Escape inside native composition and 229/repeat guards', async () => {
    const { workspace, input } = await setup();
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: '待确认中文' } });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
    fireEvent.keyDown(input, { key: 'Escape', keyCode: 27 });
    expect(workspace.get()!.edit?.text).toBe('待确认中文');
    fireEvent.compositionEnd(input);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1)); });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 13, repeat: true });
    expect(workspace.get()!.edit).not.toBeNull();
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
    expect(workspace.get()!.edit).toBeNull();
    expect(workspace.get()!.document.topics[0]!.text).toBe('待确认中文');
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
