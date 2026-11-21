import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Viewer from 'viewerjs';
import 'viewerjs/dist/viewer.css';
import { keepDialogFocus } from '../lifecycle/dialogFocus';
import { retainManagedImage, verifyManagedImage } from '../services/resourceResolver';
import { VectorButton } from '../ui/VectorButton';
import './managedImageViewer.css';

export type ViewerImage = { id: string; label: string; url: string };
type Ready = { kind: 'ready'; images: ViewerImage[]; index: number };
type Status = { kind: 'loading' } | Ready | { kind: 'error'; message: string };
const labels: Record<string, string> = {
  'zoom-in': '放大', 'zoom-out': '缩小', 'one-to-one': '原始尺寸（100%）', reset: '重置视图',
  prev: '上一张', next: '下一张', play: '幻灯片播放', 'rotate-left': '向左旋转', 'rotate-right': '向右旋转',
  'flip-horizontal': '水平翻转', 'flip-vertical': '垂直翻转', mix: '关闭',
};
const name = (el: HTMLElement, text: string) => { el.setAttribute('aria-label', text); el.title = text; };

export function ManagedImageViewer({ noteId, selected, candidates, close }: {
  noteId: string; selected: ViewerImage; candidates: readonly ViewerImage[]; close(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const source = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  useEffect(() => {
    const modal = dialog.current;
    const active = document.activeElement;
    modal?.showModal();
    return () => {
      modal?.close();
      if (active instanceof HTMLElement && active.isConnected) active.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    let active = true;
    const releases: (() => void)[] = [];
    const verified = new Map<string, Promise<void>>();
    const available = candidates.map(async image => {
      const retain = retainManagedImage(noteId, image.id, image.url);
      if (!retain) throw new Error('图片预览已失效，请关闭后重新打开。');
      releases.push(retain);
      let permission = verified.get(image.id);
      if (!permission) { permission = verifyManagedImage(noteId, image.id); verified.set(image.id, permission); }
      await permission;
      return image;
    });
    void Promise.allSettled(available).then(results => {
      if (!active) return;
      const index = candidates.indexOf(selected), result = results[index];
      if (!result || result.status === 'rejected') {
        const reason: unknown = result?.reason;
        setStatus({ kind: 'error', message: reason instanceof Error ? reason.message : String(reason ?? '图片不可用。') });
        return;
      }
      const images = results.flatMap(item => item.status === 'fulfilled' ? [item.value] : []);
      setStatus({ kind: 'ready', images, index: images.indexOf(selected) });
    });
    return () => { active = false; releases.forEach(release => release()); };
  }, [attempt, candidates, noteId, selected]);

  useEffect(() => {
    const modal = dialog.current, images = source.current;
    if (status.kind !== 'ready' || !modal || !images) return;
    const multiple = status.images.length > 1;
    const setTransformControls = (disabled: boolean) => {
      modal.querySelectorAll<HTMLElement>('.viewer-toolbar [role="button"]').forEach(el => {
        el.setAttribute('aria-disabled', String(disabled));
        el.tabIndex = disabled ? -1 : 0;
      });
    };
    const setupControls = () => {
      const stage = modal.querySelector<HTMLElement>('.viewer-container');
      stage?.removeAttribute('role');
      stage?.removeAttribute('aria-modal');
      stage?.removeAttribute('aria-labelledby');
      modal.querySelectorAll<HTMLElement>('[data-viewer-action]').forEach(el => {
        const action = el.dataset.viewerAction ?? '';
        if (labels[action]) name(el, labels[action]);
      });
      modal.querySelector<HTMLElement>('.viewer-button')?.focus({ preventScroll: true });
    };
    const instance = new Viewer(images, {
      container: modal, zIndex: 9999, backdrop: true, focus: false, fullscreen: false,
      navbar: true, title: true, tooltip: true, keyboard: true,
      movable: true, zoomable: true, rotatable: true, scalable: true,
      transition: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      toolbar: multiple || { zoomIn: true, zoomOut: true, oneToOne: true, reset: true,
        rotateLeft: true, rotateRight: true, flipHorizontal: true, flipVertical: true },
      shown: setupControls, hidden: close,
      view: () => setTransformControls(true),
      viewed() {
        setTransformControls(false);
        modal.querySelectorAll<HTMLElement>('.viewer-list > li').forEach((item, index) => {
          name(item, `第 ${index + 1} 张：${status.images[index]?.label ?? ''}`);
        });
      },
    });
    viewer.current = instance;
    instance.view(status.index);
    return () => { viewer.current = null; instance.destroy(); };
  }, [close, status]);

  return createPortal(<dialog ref={dialog} className="managed-image-lightbox" aria-label="查看图片"
    onErrorCapture={event => {
      if (event.target instanceof HTMLImageElement && event.target.parentElement?.classList.contains('viewer-canvas'))
        setStatus({ kind: 'error', message: '图片解码失败。' });
    }} onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => {
      keepDialogFocus(event);
      if (event.target instanceof HTMLElement && event.target.getAttribute('aria-disabled') === 'true' &&
          [' ', 'Enter'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); return; }
      if (event.nativeEvent.isComposing) { event.stopPropagation(); return; }
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        if (event.currentTarget.querySelector('.viewer-player.viewer-show')) {
          viewer.current?.stop();
          event.currentTarget.querySelector<HTMLElement>('.viewer-button')?.focus();
        } else close();
        return;
      }
      if (event.key === ' ' && event.target instanceof HTMLElement && event.target.getAttribute('role') === 'button') {
        event.preventDefault(); event.stopPropagation(); event.target.click();
      }
    }}>
    {status.kind === 'ready' ? <div ref={source} hidden aria-hidden="true">
      {status.images.map((image, index) => <img key={index} src={image.url} alt={image.label} />)}
    </div> : <div className="managed-image-lightbox-state">
      {status.kind === 'loading' ? <p role="status">正在核实此文档的图片授权…</p> : <p role="alert">图片不可用：{status.message}</p>}
      <VectorButton type="button" autoFocus onClick={close}>关闭</VectorButton>
      {status.kind === 'error' && <VectorButton type="button" onClick={() => {
        setStatus({ kind: 'loading' }); setAttempt(value => value + 1);
      }}>重试查看</VectorButton>}
    </div>}
  </dialog>, document.body);
}
