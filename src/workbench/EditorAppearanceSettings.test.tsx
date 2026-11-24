// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMarkdownSettings, defaultAppearance } from '../editor/markdownSettings';
import { EditorAppearanceSettings } from './EditorAppearanceSettings';

afterEach(() => { cleanup(); vi.useRealTimers(); });

function appearanceSettings() {
  const set = vi.fn(async () => undefined);
  const settings = createMarkdownSettings(async () => ({ get: async () => null, set }));
  return { settings, set };
}

describe('editor plate custom color', () => {
  it('keeps the swatch responsive but coalesces the native color stream into one commit', async () => {
    vi.useFakeTimers();
    const { settings, set } = appearanceSettings();
    await settings.getState().load();
    render(<EditorAppearanceSettings settings={settings} preference="system" setPreference={() => {}} />);
    const input = screen.getByLabelText('自定义底色') as HTMLInputElement;
    for (const color of ['#112233', '#223344', '#334455']) fireEvent.change(input, { target: { value: color } });
    expect(input).toHaveValue('#334455');
    expect(settings.getState().value.editorPlate).toEqual(defaultAppearance.editorPlate);
    expect(set).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(180); });
    await act(async () => { await settings.getState().flush(); });
    expect(settings.getState().value.editorPlate).toEqual({ mode: 'custom', color: '#334455' });
    expect(set).toHaveBeenCalledTimes(1);
  });
});
