import { useEffect, type RefObject } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { EditorView } from '@codemirror/view';
import type { WorkspaceStore } from '../../state/workspace';
import type { SelectedResource } from '../../services/documentResources';

export function useNativeMarkdownDrops(store: WorkspaceStore, parent: RefObject<HTMLElement | null>, view: RefObject<EditorView | null>,
  canEdit: RefObject<boolean>, composing: RefObject<boolean>, setNotice: (message: string) => void) {
  useEffect(() => {
    if (!isTauri()) return;
    let stopped = false; let unlisten: (() => void) | undefined;
    void listen<{ items?: SelectedResource[]; error?: string; position: { x: number; y: number } }>('document-resources-dropped', event => {
      const rect = parent.current?.getBoundingClientRect(); const { x, y } = event.payload.position;
      const px = x / window.devicePixelRatio, py = y / window.devicePixelRatio;
      if (stopped) return;
      if (!rect || px < rect.left || px > rect.right || py < rect.top || py > rect.bottom) { void invoke('release_document_resources', { ids: [], tokens: (event.payload.items ?? []).map(item => item.token) }).catch(() => undefined); return; }
      if (event.payload.error) setNotice(event.payload.error);
      else if (canEdit.current && !composing.current && !view.current?.compositionStarted && !document.querySelector('dialog[open]')) store.getState().resourceTasks.getState().receive(event.payload.items ?? []);
      else { void invoke('release_document_resources', {ids:[],tokens:(event.payload.items??[]).map(item=>item.token)}).catch(()=>undefined); setNotice('当前不可插入资源，请返回源码并结束组合输入后再拖入。'); }
    }).then(stop => { if (stopped) stop(); else unlisten = stop; });
    return () => { stopped = true; unlisten?.(); };
  }, [store, parent, view, canEdit, composing, setNotice]);

}
