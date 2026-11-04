import { describe, expect, it } from 'vitest';
import { shouldCreateStructureNodeOnTab } from './structureKeyboard';

describe('explicit structure mode Tab handling', () => {
  const tab = { key: 'Tab', shiftKey: false, isComposing: false, keyCode: 9 };

  it('creates structure only in explicit structure mode while edit behavior is enabled', () => {
    expect(shouldCreateStructureNodeOnTab(tab, false, false)).toBe(false);
    expect(shouldCreateStructureNodeOnTab(tab, true, false)).toBe(true);
  });

  it('preserves focus traversal when focus mode or IME composition is active', () => {
    expect(shouldCreateStructureNodeOnTab(tab, true, true)).toBe(false);
    expect(shouldCreateStructureNodeOnTab({ ...tab, isComposing: true }, true, false)).toBe(false);
    expect(shouldCreateStructureNodeOnTab({ ...tab, keyCode: 229 }, true, false)).toBe(false);
    expect(shouldCreateStructureNodeOnTab({ ...tab, shiftKey: true }, true, false)).toBe(false);
  });
});
