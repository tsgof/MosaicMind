// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryMindmaps } from '../test/memoryMindmaps';
import { MindmapWorkspace } from './workspace';
import { useWorkbenchState } from './useWorkbenchState';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it.each(['color', 'number', 'text'])('closing search restores %s focus and only supported text selections', async type => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const workspace = new MindmapWorkspace(new MemoryMindmaps());
  await workspace.create(null);
  try {
    render(<><input aria-label="原控件" type={type} defaultValue={type === 'color' ? '#123456' : type === 'number' ? '12' : '原始文本'} /><div className="map-search"><input aria-label="搜索" /></div></>);
    const target = screen.getByLabelText('原控件') as HTMLInputElement;
    const search = screen.getByLabelText('搜索');
    const { result } = renderHook(() => useWorkbenchState({ workspace, projectId: null }));
    target.focus();
    if (type === 'text') target.setSelectionRange(1, 3, 'backward');
    result.current.searchReturn.current = target;
    result.current.searchSelection.current = [target.selectionStart, target.selectionEnd, target.selectionDirection];
    act(() => { workspace.search.open(); search.focus(); });
    if (type === 'text') target.setSelectionRange(0, 0);
    act(() => workspace.search.close());
    expect(document.activeElement).toBe(target);
    expect(target.value).toBe(type === 'color' ? '#123456' : type === 'number' ? '12' : '原始文本');
    if (type === 'text') expect([target.selectionStart, target.selectionEnd, target.selectionDirection]).toEqual([1, 3, 'backward']);
  } finally { workspace.dispose(); }
});
