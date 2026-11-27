import { useCallback, useLayoutEffect, useState } from 'react';
import { useStore } from 'zustand';
import { planMarkdownImageStyle, type ImageStyleAction } from '../../application/markdownImageStyle';
import { queryMarkdownImages, type MarkdownImage } from '../markdownImages';
import type { DocumentSession } from '../documentSession';
import type { CherryEditorPanelModel } from './CherryEditorPanel';

type Opening = { session: DocumentSession; version: number; source: string; image: MarkdownImage };

export function useImageStylePopup(model: CherryEditorPanelModel) {
  const { store, canEdit, view, composing, tablePatch, mode, disabled, setNotice, imageOpen, tableOpen, pane } = model;
  const [opening, setOpening] = useState<Opening>();
  const currentSession = useStore(store, state => state.session);
  const currentVersion = useStore(store, state => state.session?.localVersion);
  const enabled = mode === 'split' && !disabled && imageOpen === null && tableOpen === null;
  const visible = enabled && currentSession === opening?.session && currentVersion === opening?.version ? opening : undefined;
  useLayoutEffect(() => { if (opening && !visible) setOpening(undefined); }, [opening, visible]);
  const writable = useCallback(() => enabled && canEdit.current && !!view.current && !view.current.state.readOnly && !view.current.compositionStarted &&
    !composing.current && !store.getState().session?.composing && !store.getState().closing &&
    !pane.current?.ownerDocument.querySelector('dialog[open],[role="dialog"][aria-modal="true"]'), [enabled, canEdit, view, composing, store, pane]);
  const open = useCallback((offset: number, trigger: HTMLButtonElement) => {
    if (!writable() || !trigger.isConnected || trigger.closest('[aria-busy="true"]')) return;
    const session = store.getState().session, content = session?.draft.content;
    if (!session || content?.format !== 'markdown') return;
    try {
      const image = queryMarkdownImages(content.source).find(item => item.from === offset);
      if (!image || !trigger.closest('.preview-managed-image')?.querySelector('img')) throw new Error('请等待当前图片加载或预览更新。');
      setOpening({ session, version: session.localVersion, source: content.source, image });
    } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
  }, [writable, store, setNotice]);
  const getTrigger = () => visible && pane.current?.querySelector<HTMLButtonElement>(`[data-image-style-trigger="${visible.image.from}"]`);
  function dismiss(restore = false) {
    if (restore) (getTrigger() || pane.current)?.focus({ preventScroll: true });
    setOpening(undefined);
  }
  function apply(action: ImageStyleAction) {
    if (!visible) return;
    const { session, version, source, image } = visible;
    try {
      if (!writable() || store.getState().session !== session || session.localVersion !== version ||
          session.draft.content.format !== 'markdown' || session.draft.content.source !== source) throw new Error('图片快照已变化，未修改图片。');
      const { patches, presentation } = planMarkdownImageStyle({ source, imageFrom: image.from, action });
      const patch = patches[0]!;
      const expected = source.slice(0, patch.from) + patch.insert + source.slice(patch.to);
      if (!tablePatch.current?.(patches)) throw new Error('当前编辑器不能修改图片。');
      // Continue only from this click's synchronous publication, never from another writer's revision.
      if (store.getState().session === session && session.localVersion === version + 1 && session.draft.content.source === expected)
        setOpening({ session, version: version + 1, source: expected, image: { ...image, presentation } });
      else dismiss();
      setNotice('');
    } catch (error) { dismiss(true); setNotice(error instanceof Error ? error.message : String(error)); }
  }
  return { open: enabled ? open : null, visible, getTrigger, dismiss, apply };
}
