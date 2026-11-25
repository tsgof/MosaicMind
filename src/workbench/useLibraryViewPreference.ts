import { useState } from 'react';

function key(projectId: string | null) {
  return `mosaicmind-library-view:${JSON.stringify(projectId)}`;
}

function readTreeMode(projectId: string | null) {
  try {
    return localStorage.getItem(key(projectId)) === 'tree';
  } catch {
    return false;
  }
}

export function useLibraryViewPreference(projectId: string | null | undefined) {
  const [overrides, setOverrides] = useState<ReadonlyMap<string | null, boolean>>(() => new Map());
  const treeMode = projectId !== undefined && (overrides.get(projectId) ?? readTreeMode(projectId));

  function setTreeMode(target: string | null, enabled: boolean) {
    try {
      if (enabled) localStorage.setItem(key(target), 'tree');
      else localStorage.removeItem(key(target));
    } catch {
      // Keep the sidebar usable when preference storage is unavailable.
    }
    setOverrides(current => new Map(current).set(target, enabled));
  }

  return { treeMode, setTreeMode };
}
