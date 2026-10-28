// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MapSearch } from './MapSearch';
import { MindmapWorkspace } from './workspace';
import { newDocument } from './domain';
import type { MindmapRepository } from './repository';
let workspace: MindmapWorkspace;
afterEach(() => {
  cleanup();
  workspace?.dispose();
});
it('virtual results retain full names, totals and active item; IME guards Enter/Escape and defers queries', async () => {
  const d = newDocument(null);
  d.topics = Array.from({ length: 100 }, (_, i) => ({
    ...d.topics[0]!,
    id: `t-${i}`,
    text: `中文 ${i} ` + '长名称'.repeat(100),
    parentId: i ? 't-0' : null,
  }));
  d.rootId = 't-0';
  workspace = new MindmapWorkspace({
    load: async () => ({ document: d, revision: 1, deletedAt: null }),
    view: async () => {},
  } as unknown as MindmapRepository);
  await workspace.open(d.id);
  workspace.search.open();
  render(<MapSearch workspace={workspace} />);
  const input = screen.getByLabelText('图内搜索主题文字');
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: '中文' } });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
  fireEvent.keyDown(input, { key: 'Escape', isComposing: true });
  expect(workspace.search.store.getState().open).toBe(true);
  expect(workspace.search.store.getState().query).toBe('');
  fireEvent.compositionEnd(input);
  await waitFor(() => expect(workspace.search.store.getState().phase).toBe('ready'));
  expect(screen.getByRole('listbox').getAttribute('aria-label')).toContain('100');
  expect(screen.getAllByRole('option').length).toBeLessThan(20);
  expect(screen.getAllByRole('option')[0]!.getAttribute('aria-label')).toBe(d.topics[0]!.text);
  fireEvent.mouseDown(screen.getAllByRole('option')[0]!);
  fireEvent.click(screen.getAllByRole('option')[0]!);
  expect(document.activeElement).toBe(input);
  act(() => workspace.search.activate(0));
  fireEvent.keyDown(input, { key: 'ArrowUp' });
  expect(workspace.search.store.getState().active).toBe(99);
  expect(screen.getByRole('option', { selected: true }).getAttribute('aria-posinset')).toBe('100');
  expect(screen.getByRole('listbox').getAttribute('aria-activedescendant')).toBe(
    screen.getByRole('option', { selected: true }).id,
  );
  act(() => workspace.search.query('无结果'));
  await waitFor(() => expect(workspace.search.store.getState().phase).toBe('ready'));
  expect(screen.queryAllByRole('option')).toHaveLength(0);
  expect(screen.getByRole('status').textContent).toContain('0 个主题结果');
});
