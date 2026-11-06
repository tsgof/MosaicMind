// @vitest-environment jsdom
import { useEffect, useMemo, type ComponentProps } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MindmapWorkbench } from './Workbench';
import { MindmapWorkspace } from './workspace';
import { applyCommand, children, newDocument } from './domain';
import { computeLayout } from './layout';
import type { Canvas } from './Canvas';
import type { MindmapRepository } from './repository';
import type { WorkspaceStore } from '../state/workspace';
import { markdownSettings } from '../editor/markdownSettings';
const systemClipboard = vi.hoisted(() => ({
  record: { text: '', token: null as string | null, sequence: 1 },
  read: vi.fn(),
  write: vi.fn(),
}));
vi.mock('./desktopClipboard', () => ({ desktopClipboard: systemClipboard }));
const exportTools = vi.hoisted(() => ({ generate: vi.fn(), invoke: vi.fn() }));
vi.mock('./export', () => ({ generateExport: exportTools.generate }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: exportTools.invoke }));
vi.mock('./Canvas', () => ({
  Canvas: function TestCanvas({ session: s, controls }: ComponentProps<typeof Canvas>) {
    const positions = useMemo(
      () =>
        computeLayout({
          mapId: s.document.id,
          sessionId: s.sessionId,
          localVersion: s.version,
          requestId: 1,
          measurementVersion: s.version,
          layout: s.document.layout,
          gap: s.document.gap,
          topics: s.document.topics.map((t) => ({
            ...t,
            collapsed: s.navigationCollapsed[t.id] ?? t.collapsed,
            width: 180,
            height: 48,
          })),
        }).positions,
      [s.document, s.navigationCollapsed, s.sessionId, s.version],
    );
    useEffect(() => {
      controls({ mapId: s.document.id, positions, fit: () => {}, center: () => {}, zoom: () => {} });
      return () => controls(null);
    }, [controls, positions, s.document.id]);
    return <div className="map-canvas" data-testid="canvas" data-map-keys tabIndex={0} />;
  },
}));
const workspaces: MindmapWorkspace[] = [];
beforeEach(() => {
  exportTools.generate.mockReset();
  exportTools.invoke.mockReset();
  systemClipboard.record = { text: '', token: null, sequence: 1 };
  systemClipboard.read.mockImplementation(async () => ({ ...systemClipboard.record }));
  systemClipboard.write.mockImplementation(async (text: string, token: string) => {
    systemClipboard.record = { text, token, sequence: systemClipboard.record.sequence + 1 };
    return { ...systemClipboard.record };
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  workspaces.splice(0).forEach((w) => w.dispose());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
async function setup(visible = false) {
  let d = newDocument(null);
  for (let i = 0; i < 4; i++) {
    d = applyCommand(d, { type: 'add', parentId: d.rootId });
    d.topics.at(-1)!.text = `branch-${i}`;
  }
  d = applyCommand(d, { type: 'add', parentId: d.topics[2]!.id });
  d.topics.at(-1)!.text = 'left-child';
  const port = {
    load: async () => ({ document: d, revision: 1, deletedAt: null }),
    list: async () => ({ items: [], more: false }),
    view: async () => null,
  } as unknown as MindmapRepository;
  const w = new MindmapWorkspace(port);
  workspaces.push(w);
  await w.open(d.id);
  const noteStore = { getState: () => ({ projectId: null, closing: false }) } as WorkspaceStore;
  await act(async () => {
    render(<div className="map-host"><MindmapWorkbench workspace={w} noteStore={noteStore} projectId={null} projectName="test" visible={visible} /></div>);
  });
  vi.useFakeTimers();
  const canvas = screen.getByTestId('canvas');
  const key = (key: string, init: Parameters<typeof fireEvent.keyDown>[1] = {}) =>
    fireEvent.keyDown(canvas, { key, ...init });
  const choose = (id: string) => act(() => w.select([id]));
  return { w, d, canvas, key, choose };
}
describe('version history dialog', () => {
  it('shows named read-only versions and explicit confirmation, returns focus without changing editor state', async () => {
    const { w, d } = await setup();
    w.repository.versions = vi.fn(async () => ({ mapId: d.id, currentRevision: 1, items: [{ revision: 1, title: '旧图', createdAt: '2026-10-28' }] }));
    w.repository.version = vi.fn(async () => ({ mapId: d.id, currentRevision: 1, revision: 1, document: d, createdAt: 'then' }));
    exportTools.generate.mockResolvedValue({ artifact: { format: 'svg', data: [] }, previews: [] });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:history'), revokeObjectURL: vi.fn() });
    const before = w.get()!;
    const trigger = screen.getByRole('button', { name: '导图版本历史' }); trigger.focus();
    await act(async () => { fireEvent.click(trigger); });
    const dialog = screen.getByRole('dialog', { name: '导图版本历史' });
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: /预览 r1/ })); });
    expect(screen.getByRole('img', { name: /历史导图/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '恢复此版本…' }));
    expect(screen.getByRole('group', { name: '确认恢复历史版本' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '取消恢复' }));
    expect(w.get()).toBe(before);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
describe('workbench keyboard routing', () => {
  it('selects the center and starts Tab editing on entering the map', async () => {
    const original = markdownSettings.getState().value;
    act(() => markdownSettings.setState({ value: { ...original, tabMovesFocus: true } }));
    try {
      const { w, d, canvas } = await setup(true);
      expect(w.get()!.view.selection).toEqual([d.rootId]);
      expect(w.get()!.operationMode).toBe(true);
      expect(markdownSettings.getState().value.tabMovesFocus).toBe(false);
      expect(document.activeElement).toBe(canvas);
      expect(fireEvent.keyDown(document.activeElement!, { key: 'Tab' })).toBe(false);
      expect(w.get()!.document.topics.at(-1)?.parentId).toBe(d.rootId);
    } finally {
      act(() => markdownSettings.setState({ value: original }));
    }
  });
  it('navigates both sides visually without a content revision and treats no selection as center', async () => {
    const { w, d, key, choose } = await setup();
    const left = d.topics[2]!,
      right = d.topics[1]!;
    key('ArrowLeft');
    expect(w.get()!.view.selection).toEqual([d.rootId]);
    key('ArrowLeft');
    expect(w.get()!.view.selection).toEqual([left.id]);
    key('ArrowLeft');
    expect(w.get()!.view.selection).toEqual([d.topics.at(-1)!.id]);
    choose(left.id);
    key('ArrowRight');
    expect(w.get()!.view.selection).toEqual([d.rootId]);
    key('ArrowRight');
    expect(w.get()!.view.selection).toEqual([right.id]);
    key('ArrowDown');
    expect(w.get()!.view.selection).toEqual([d.topics[3]!.id]);
    expect(w.get()!.version).toBe(0);
    expect(w.get()!.history).toHaveLength(0);
  });
  it('uses view-only tree folds and visible order in outline, keeping document history intact', async () => {
    const { w, d, choose } = await setup();
    act(() => w.view({ outline: true }));
    const tree = screen.getByRole('tree');
    choose(d.topics[2]!.id);
    fireEvent.keyDown(tree, { key: 'ArrowLeft' });
    expect(w.get()!.view.selection).toEqual([d.topics[2]!.id]);
    expect(within(tree).queryByText('left-child')).toBeNull();
    fireEvent.keyDown(tree, { key: 'ArrowLeft' });
    expect(w.get()!.view.selection).toEqual([d.rootId]);
    choose(d.topics[2]!.id);
    fireEvent.keyDown(tree, { key: 'ArrowRight' });
    expect(within(tree).getByText('left-child')).toBeTruthy();
    fireEvent.keyDown(tree, { key: 'ArrowRight' });
    expect(w.get()!.view.selection).toEqual([d.topics.at(-1)!.id]);
    expect(w.get()!.document).toBe(d);
    expect(w.get()!.version).toBe(0);
    expect(w.get()!.history).toHaveLength(0);
  });
  it('shares structure commands for multi-select shortcuts and gives each gesture one undo', async () => {
    const { w, d, key } = await setup();
    act(() => w.select([d.topics[2]!.id, d.topics[3]!.id]));
    key('ArrowDown', { altKey: true, shiftKey: true });
    expect(children(w.get()!.document, d.rootId).map((t) => t.text)).toEqual([
      'branch-0',
      'branch-3',
      'branch-1',
      'branch-2',
    ]);
    expect(w.get()!.history).toHaveLength(1);
    key('z', { ctrlKey: true });
    expect(w.get()!.document).toEqual(d);
    key('ArrowRight', { altKey: true, shiftKey: true });
    expect(w.get()!.history).toHaveLength(1);
  });
  it('supports deferred cut and paste with a single undo and advertises actual shortcuts', async () => {
    const { w, d, key, choose } = await setup();
    choose(d.topics[1]!.id);
    await act(async () => {
      key('x', { ctrlKey: true });
    });
    expect(w.get()!.document).toBe(d);
    expect(screen.getByText(/已标记剪切/)).toBeTruthy();
    choose(d.topics[2]!.id);
    await act(async () => {
      key('v', { ctrlKey: true });
    });
    expect(w.get()!.history).toHaveLength(1);
    key('z', { ctrlKey: true });
    expect(w.get()!.document).toEqual(d);
    fireEvent.click(screen.getByRole('button', { name: '导图更多操作' }));
    expect(screen.getByText('Alt+Shift+←')).toBeTruthy();
    expect(screen.getByText('Ctrl+X')).toBeTruthy();
  });
  it('previews external text and commits only after confirmation in one undo unit', async () => {
    const { w, d, key, choose } = await setup();
    choose(d.rootId);
    systemClipboard.record = { text: 'External\n  child\nSecond root', token: null, sequence: 2 };
    await act(async () => {
      key('v', { ctrlKey: true });
    });
    expect(screen.getByRole('dialog', { name: '从缩进文本生成主题树' })).toBeTruthy();
    expect(w.get()!.document).toBe(d);
    expect(w.get()!.history).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '确认粘贴 3 个主题' }));
    expect(w.get()!.document.topics).toHaveLength(d.topics.length + 3);
    expect(w.get()!.history).toHaveLength(1);
    key('z', { ctrlKey: true });
    expect(w.get()!.document).toEqual(d);
  });
  it('cancels an external preview without edits and reports real clipboard failure without cache fallback', async () => {
    const { w, d, key, choose } = await setup();
    choose(d.topics[1]!.id);
    await act(async () => {
      key('c', { ctrlKey: true });
    });
    systemClipboard.record = { text: 'External', token: null, sequence: 20 };
    await act(async () => {
      key('v', { ctrlKey: true });
    });
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(w.get()!.document).toBe(d);
    systemClipboard.read.mockRejectedValueOnce(Error('系统剪贴板权限失败'));
    await act(async () => {
      key('v', { ctrlKey: true });
    });
    expect(screen.getByText('系统剪贴板权限失败')).toBeTruthy();
    expect(w.get()!.document).toBe(d);
    expect(w.get()!.history).toHaveLength(0);
  });
  it('does not mark or delete a cut when the OS write fails', async () => {
    const { w, d, key, choose } = await setup();
    choose(d.topics[1]!.id);
    systemClipboard.write.mockRejectedValueOnce(Error('写入剪贴板失败：被占用'));
    await act(async () => {
      key('x', { ctrlKey: true });
    });
    expect(screen.getByText('写入剪贴板失败：被占用')).toBeTruthy();
    expect(w.get()!.document).toBe(d);
    expect(w.get()!.history).toHaveLength(0);
    expect(screen.queryByText(/已标记剪切/)).toBeNull();
  });
  it('rejects a changed preview target and shows the error inside the dialog', async () => {
    const { w, d, key, choose } = await setup();
    choose(d.rootId);
    systemClipboard.record = { text: 'External', token: null, sequence: 2 };
    await act(async () => {
      key('v', { ctrlKey: true });
    });
    act(() => w.command({ type: 'document', patch: { title: 'changed' } }));
    const changed = w.get()!.document;
    fireEvent.click(screen.getByRole('button', { name: '确认粘贴 1 个主题' }));
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toMatch(/目标/);
    expect(w.get()!.document).toBe(changed);
  });
  it('does not display or apply a late clipboard read after switching maps', async () => {
    const { w, d, key, choose } = await setup();
    choose(d.rootId);
    let release!: (v: { text: string; token: null; sequence: number }) => void;
    systemClipboard.read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    await act(async () => {
      key('v', { ctrlKey: true });
    });
    expect(screen.getByText('正在读取系统剪贴板…')).toBeTruthy();
    act(() => w.store.setState({ activeId: null }));
    await act(async () => {
      release({ text: 'Late external', token: null, sequence: 2 });
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(w.get(d.id)!.document).toBe(d);
  });
  it.each(['input', 'textarea', 'select', 'button', 'menu', 'dialog', 'editable'] as const)(
    'reserves normal %s keyboard behavior',
    async (kind) => {
      const { w, canvas } = await setup();
      const target = document.createElement(kind === 'menu' || kind === 'dialog' || kind === 'editable' ? 'div' : kind);
      if (kind === 'menu' || kind === 'dialog') target.setAttribute('role', kind);
      if (kind === 'editable') target.setAttribute('contenteditable', 'plaintext-only');
      canvas.appendChild(target);
      for (const init of [
        { key: 'Insert' },
        { key: 'ArrowDown', altKey: true, shiftKey: true },
        { key: 'x', ctrlKey: true },
        { key: 'ArrowLeft' },
        { key: 'F1' },
      ])
        expect(fireEvent.keyDown(target, init)).toBe(true);
      expect(w.get()!.version).toBe(0);
      expect(w.get()!.view.selection).toEqual([]);
    },
  );
  it('guards composition, 229, prevented/repeated keys and the candidate-end boundary', async () => {
    const { w, key, canvas } = await setup();
    fireEvent.compositionStart(canvas);
    key('Insert');
    fireEvent.compositionEnd(canvas);
    key('Insert');
    expect(w.get()!.version).toBe(0);
    act(() => vi.advanceTimersByTime(1));
    key('Insert', { keyCode: 229 });
    key('Insert', { isComposing: true });
    key('Insert', { repeat: true });
    const event = new KeyboardEvent('keydown', { key: 'Insert', bubbles: true, cancelable: true });
    event.preventDefault();
    fireEvent(canvas, event);
    expect(w.get()!.version).toBe(0);
    key('ArrowLeft');
    key('Insert');
    expect(w.get()!.document.topics).toHaveLength(7);
  });
  it('does not leak protected map document shortcuts to the note file workbench on window', async () => {
    const { key, canvas, w } = await setup();
    const globalFileHandler = vi.fn();
    window.addEventListener('keydown', globalFileHandler);
    try {
      fireEvent.compositionStart(canvas);
      fireEvent.compositionEnd(canvas);
      key('n', { ctrlKey: true });
      key('s', { ctrlKey: true });
      key('o', { ctrlKey: true });
      key('w', { ctrlKey: true });
      expect(globalFileHandler).not.toHaveBeenCalled();
      expect(w.get()!.version).toBe(0);
    } finally {
      window.removeEventListener('keydown', globalFileHandler);
    }
  });
  it('leaves both Tab directions for focus traversal and exposes scoped help', async () => {
    const { w, key } = await setup();
    expect(key('Tab')).toBe(true);
    expect(key('Tab', { shiftKey: true })).toBe(true);
    expect(w.get()!.history).toHaveLength(0);
    key('F1');
    expect(screen.getByRole('dialog', { name: '导图与大纲快捷键' })).toBeTruthy();
    expect(screen.getByText(/向后 \/ 向前移动焦点/)).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('button', { name: '关闭帮助' }), { key: 'Insert' });
    expect(w.get()!.version).toBe(0);
  });
  it('creates child topics with Tab and promotes with Shift+Tab only in explicit structure mode', async () => {
    const { w, d, key, choose } = await setup();
    choose(d.topics[2]!.id);
    act(() => { w.mode(true); });
    expect(w.get()!.operationMode).toBe(true);
    expect(key('Tab')).toBe(false);
    expect(w.get()!.document.topics).toHaveLength(d.topics.length + 1);
    expect(w.get()!.history).toHaveLength(1);
    act(() => { w.finishEdit(true); });
    expect(key('Tab', { shiftKey: true })).toBe(false);
    expect(w.get()!.history).toHaveLength(2);
    key('Escape');
    expect(w.get()!.operationMode).toBe(false);
    const version = w.get()!.version;
    expect(key('Tab')).toBe(true);
    expect(w.get()!.document.topics).toHaveLength(d.topics.length + 1);
    expect(w.get()!.version).toBe(version);
  });
  it('enables Tab editing when structure mode is selected from focus mode', async () => {
    const original = markdownSettings.getState().value;
    const { w, d, canvas, choose } = await setup();
    try {
      act(() => markdownSettings.setState({ value: { ...original, tabMovesFocus: true } }));
      choose(d.topics[1]!.id);
      const toggle = screen.getByRole('button', { name: '结构编辑 · 关' });
      toggle.focus();
      fireEvent.click(toggle);
      expect(markdownSettings.getState().value.tabMovesFocus).toBe(false);
      expect(w.get()!.operationMode).toBe(true);
      expect(document.activeElement).toBe(canvas);
      expect(fireEvent.keyDown(document.activeElement!, { key: 'Tab' })).toBe(false);
      expect(w.get()!.document.topics).toHaveLength(d.topics.length + 1);
    } finally {
      act(() => markdownSettings.setState({ value: original }));
    }
  });
});

describe('mindmap style inspector', () => {
  it('copies effective inherited format and applies to a multi-selection without touching node content', async () => {
    const { w, d, choose } = await setup();
    const branch = d.topics[2]!,
      child = d.topics.at(-1)!,
      target = d.topics[1]!;
    act(() => {
      w.command({
        type: 'format',
        ids: [branch.id],
        style: { fontSize: 27, fill: '#123456', width: 270 },
        scope: 'branch',
      });
    });
    choose(child.id);
    fireEvent.click(screen.getByRole('button', { name: '复制有效格式' }));
    act(() => w.select([target.id, d.topics[3]!.id]));
    const before = w.get()!.document;
    fireEvent.click(screen.getByRole('button', { name: '应用格式刷' }));
    expect(w.get()!.document.topics[1]!.styleOverrides).toMatchObject({ fontSize: 27, fill: '#123456', width: 270 });
    expect(w.get()!.document.topics[3]!.styleOverrides).toEqual(w.get()!.document.topics[1]!.styleOverrides);
    expect(w.get()!.document.topics[1]!.text).toBe(target.text);
    act(() => w.history(false));
    expect(w.get()!.document).toEqual(before);
    fireEvent.click(screen.getByRole('button', { name: '重置所选节点样式' }));
    expect(w.get()!.document.topics[1]!.styleOverrides).toEqual({});
  });
  it('distinguishes automatic and mixed values, exposes first-branch scope, and requires an explicit choice to clear overrides with a theme', async () => {
    const { w, d, choose } = await setup();
    choose(d.topics[1]!.id);
    expect(screen.getByLabelText('主题字号').getAttribute('placeholder')).toBe('自动/继承');
    fireEvent.change(screen.getByLabelText('样式层级'), { target: { value: 'branch' } });
    fireEvent.change(screen.getByLabelText('主题字号'), { target: { value: '25' } });
    expect(w.get()!.document.topics[1]!.branchStyle).toEqual({ fontSize: 25 });
    fireEvent.change(screen.getByLabelText('样式层级'), { target: { value: 'node' } });
    fireEvent.change(screen.getByLabelText('主题字号'), { target: { value: '20' } });
    act(() => w.select([d.topics[1]!.id, d.topics[2]!.id]));
    expect(screen.getByLabelText('主题字号').getAttribute('placeholder')).toBe('混合');
    fireEvent.click(screen.getByRole('button', { name: '整图属性与主题' }));
    fireEvent.change(screen.getByLabelText('整图主题'), { target: { value: 'midnight' } });
    expect(w.get()!.document.topics[1]!.styleOverrides).toEqual({ fontSize: 20 });
    fireEvent.click(screen.getByLabelText('切换时清除全部节点覆盖和分支样式'));
    fireEvent.change(screen.getByLabelText('整图主题'), { target: { value: 'paper' } });
    expect(w.get()!.document.topics[1]!.styleOverrides).toEqual({});
    expect(w.get()!.document.topics[1]!.branchStyle).toBeUndefined();
    act(() => w.history(false));
    expect(w.get()!.document.topics[1]!.styleOverrides).toEqual({ fontSize: 20 });
  });
});

describe('relationship inspector interactions', () => {
  it('previews endpoint changes, cancels and rejects illegal endpoints while retaining label, colour, direction and dash settings', async () => {
    const { w, d } = await setup();
    const relation = {
      id: 'cross-ui',
      mapId: d.id,
      sourceId: d.topics[1]!.id,
      targetId: d.topics[2]!.id,
      label: '关联',
      color: '#123456',
      direction: 'both' as const,
      line: 'dashed' as const,
    };
    act(() => {
      w.command({ type: 'relationship', relationship: relation });
      w.select([], relation.id);
    });
    fireEvent.click(screen.getByRole('button', { name: '调整终点' }));
    fireEvent.change(screen.getByLabelText('候选端点'), { target: { value: relation.sourceId } });
    expect(screen.getByRole('alert').textContent).toContain('自身');
    expect((screen.getByRole('button', { name: '确认端点调整' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('候选端点'), { target: { value: d.topics[3]!.id } });
    expect(w.get()!.document.relationships[0]).toEqual(relation);
    fireEvent.click(screen.getByRole('button', { name: '取消端点调整' }));
    expect(w.get()!.document.relationships[0]).toEqual(relation);
    fireEvent.click(screen.getByRole('button', { name: '调整起点' }));
    fireEvent.change(screen.getByLabelText('候选端点'), { target: { value: d.topics[3]!.id } });
    fireEvent.keyDown(screen.getByLabelText('候选端点'), { key: 'Escape' });
    expect(w.get()!.endpointEdit).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '调整终点' }));
    fireEvent.change(screen.getByLabelText('候选端点'), { target: { value: d.topics[3]!.id } });
    fireEvent.click(screen.getByRole('button', { name: '确认端点调整' }));
    expect(w.get()!.document.relationships[0]).toEqual({ ...relation, targetId: d.topics[3]!.id });
    fireEvent.change(screen.getByLabelText('关系走线'), { target: { value: 'curve' } });
    fireEvent.change(screen.getByLabelText('关系走线偏移'), { target: { value: '140' } });
    expect(w.get()!.document.relationships[0]).toMatchObject({
      ...relation,
      targetId: d.topics[3]!.id,
      routing: { kind: 'curve', bend: 140 },
    });
    act(() => w.history(false));
    expect(w.get()!.document.relationships[0]!.routing?.bend).toBe(80);
  });
  it('lists directed related relationships and reveals hidden endpoints without editing saved collapse state', async () => {
    const { w, d, choose } = await setup(),
      child = d.topics.at(-1)!,
      branch = d.topics[2]!;
    const relation = {
      id: 'hidden-ui',
      mapId: d.id,
      sourceId: child.id,
      targetId: d.topics[1]!.id,
      label: '隐藏联系',
      color: '#123456',
      direction: 'forward' as const,
      line: 'solid' as const,
    };
    act(() => {
      w.command({ type: 'relationship', relationship: relation });
      w.command({ type: 'topics', ids: [branch.id], patch: { collapsed: true } });
      w.select([]);
    });
    expect(screen.getByText('隐藏关系（1）')).toBeTruthy();
    const before = w.get()!.document;
    fireEvent.click(screen.getByRole('button', { name: '定位关系 隐藏联系' }));
    expect(w.get()!.navigationCollapsed[branch.id]).toBe(false);
    expect(w.get()!.document).toBe(before);
    expect(w.get()!.relationId).toBe(relation.id);
    choose(child.id);
    expect(screen.getByText('出向 · 隐藏联系')).toBeTruthy();
    choose(d.topics[1]!.id);
    expect(screen.getByText('入向 · 隐藏联系')).toBeTruthy();
  });
});

describe('fixed snapshot export workflow', () => {
  it('exports MosaicMap as the complete source including folded nodes and notes', async () => {
    const { w, d } = await setup();
    act(() => {
      w.command({ type: 'topics', ids: [d.topics[2]!.id], patch: { collapsed: true, note: '保留备注' } });
      w.select([d.topics[1]!.id]);
    });
    const snapshot = w.get()!.document;
    exportTools.invoke.mockResolvedValue({ path: 'C:/synthetic/map.mosaicmap' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^导出$/ })));
    const call = exportTools.invoke.mock.calls.find((c) => c[0] === 'mindmap_stage_export')!;
    expect(call[1].exchange.document).toEqual(snapshot);
    expect(call[1].artifact).toBeNull();
    expect(exportTools.generate).not.toHaveBeenCalled();
    expect(call[1].exchange.document.topics).toHaveLength(d.topics.length);
  });
  it('keeps the original preview bytes and operation identity through continued editing and a lost stage response retry', async () => {
    const { w, d } = await setup();
    let resolve!: (value: unknown) => void;
    exportTools.generate.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    exportTools.invoke
      .mockRejectedValueOnce(Error('lost stage response'))
      .mockResolvedValue({ path: 'C:/synthetic/map.pdf' });
    fireEvent.change(screen.getByLabelText('导出格式'), { target: { value: 'pdf' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^导出$/ })));
    const inputSnapshot = exportTools.generate.mock.calls[0]![0];
    act(() => w.command({ type: 'topics', ids: [d.rootId], patch: { text: '导出时继续编辑' } }));
    expect(inputSnapshot.topics[0].text).not.toBe('导出时继续编辑');
    await act(async () =>
      resolve({
        artifact: { format: 'pdf', data: [37, 80, 68, 70] },
        previews: ['data:image/png;base64,AA=='],
        summary: '原快照',
        warnings: [],
      }),
    );
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '使用此结果选择位置' })));
    const first = exportTools.invoke.mock.calls[0]![1];
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '用原快照核实并重试' })));
    expect(exportTools.invoke.mock.calls[1]![1]).toEqual(first);
    expect(first.artifact.data).toEqual([37, 80, 68, 70]);
    expect(exportTools.generate).toHaveBeenCalledOnce();
    expect(w.get()!.document.topics[0]!.text).toBe('导出时继续编辑');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '确认发布新文件' })));
    expect(exportTools.invoke.mock.calls[2]).toEqual(['mindmap_finish_export', { id: first.id, publish: true }]);
  });
});

describe('mindmap keyboard focus recovery', () => {
  it('restores the virtual tree after cancelling an edit so F1 remains available', async () => {
    const { w, d } = await setup();
    fireEvent.click(screen.getByRole('button', { name: '切换大纲' }));
    const tree = screen.getByRole('tree');
    act(() => vi.advanceTimersByTime(32));
    expect(document.activeElement).toBe(tree);
    act(() => w.beginEdit(d.rootId));
    const input = screen.getByLabelText('编辑主题文字');
    fireEvent.keyDown(input, { key: 'Escape' });
    act(() => vi.advanceTimersByTime(32));
    expect(document.activeElement).toBe(tree);
    fireEvent.keyDown(tree, { key: 'F1' });
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
  it('returns keyboard focus to the more-actions trigger after menu Escape', async () => {
    await setup();
    const more = screen.getByRole('button', { name: '导图更多操作' });
    fireEvent.click(more);
    fireEvent.keyDown(screen.getAllByRole('menuitem')[0]!, { key: 'Escape' });
    act(() => vi.advanceTimersByTime(32));
    expect(document.activeElement).toBe(more);
  });
  it('opens and focuses the library search from the canvas when the list was unmounted', async () => {
    const { canvas } = await setup();
    const hide = screen.queryByRole('button', { name: '隐藏导图列表' });
    if (hide) fireEvent.click(hide);
    expect(screen.queryByLabelText('搜索导图')).toBeNull();
    fireEvent.keyDown(canvas, { key: 'o', ctrlKey: true });
    expect(document.activeElement).toBe(screen.getByLabelText('搜索导图'));
  });
});

it('Ctrl+F opens graph search separately from library filtering and restores focus, guards IME', async () => {
  const { w, canvas, key } = await setup();
  vi.useRealTimers();
  canvas.focus();
  fireEvent.compositionStart(canvas);
  key('f', { ctrlKey: true, keyCode: 229 });
  expect(w.search.store.getState().open).toBe(false);
  fireEvent.compositionEnd(canvas);
  await new Promise((resolve) => setTimeout(resolve, 10));
  key('f', { ctrlKey: true });
  const search = screen.getByLabelText('图内搜索主题文字');
  expect(document.activeElement).toBe(search);
  fireEvent.click(screen.getByLabelText('显示导图列表'));
  expect(screen.getByLabelText('搜索导图')).not.toBe(search);
  fireEvent.change(search, { target: { value: 'branch' } });
  await act(async () => {});
  expect(w.search.store.getState().ids).toHaveLength(4);
  fireEvent.keyDown(search, { key: 'Escape' });
  expect(document.activeElement).toBe(canvas);
  expect(w.search.store.getState().open).toBe(false);
});
it('Ctrl+F leaves editing draft and selection intact, and session switching closes search', async () => {
  const { w, d } = await setup();
  vi.useRealTimers();
  act(() => {
    w.view({ outline: true });
    w.beginEdit(d.rootId);
    w.input('保留中文草稿');
  });
  const editor = screen.getByLabelText('编辑主题文字') as HTMLInputElement;
  editor.focus();
  editor.setSelectionRange(1, 4);
  fireEvent.keyDown(editor, { key: 'f', ctrlKey: true });
  expect(w.search.store.getState().open).toBe(true);
  expect(w.get()!.edit?.text).toBe('保留中文草稿');
  fireEvent.keyDown(screen.getByLabelText('图内搜索主题文字'), { key: 'Escape' });
  expect(document.activeElement).toBe(editor);
  expect([editor.selectionStart, editor.selectionEnd]).toEqual([1, 4]);
  act(() => {
    w.search.open();
    w.store.setState({ activeId: null });
  });
  expect(screen.queryByLabelText('图内搜索主题文字')).toBeNull();
});
