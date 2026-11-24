import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BubbleColor } from '../../../vendor/cherry-color-picker/picker.js';
import '../../../vendor/cherry-color-picker/picker.css';
import { VectorButton } from '../../ui/VectorButton';
import { inlineColorActionSchema, paintMarkdownSelection } from '../markdownInlineColor';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import './inlineColorPicker.css';

const locale = { colorPickerText: '文字', colorPickerBackground: '背景', colorPickerClear: '清除颜色', colorPickerRecentColors: '最近使用颜色', colorPickerPresetColors: '系统预设颜色' };
export function InlineColorPicker({ model }: { model: CherryEditorPanelModel }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null), host = useRef<HTMLDivElement>(null);
  const callback = useRef<ConstructorParameters<typeof BubbleColor>[3]>(() => false);
  const invalidate = useRef<(() => void) | null>(null);
  const { refs, floatingStyles } = useFloating({ open, strategy: 'fixed', placement: 'bottom-start', whileElementsMounted: autoUpdate,
    middleware: [offset(3), flip(), shift({ padding: 8 }), size({ padding: 8, apply: ({ elements, availableHeight }) => {
      elements.floating.style.maxHeight = `${Math.max(0, availableHeight)}px`;
    } })] });
  const id = useId();
  const { view, composing, canEdit, settings, store, setNotice, mode } = model;
  const close = (focus = true) => { setOpen(false); if (focus) trigger.current?.focus({ preventScroll: true }); };
  useEffect(() => { invalidate.current?.(); }, [mode]);
  function show() {
    const instance = view.current, session = store.getState().session;
    const blocked = () => !instance || !session || view.current !== instance || !canEdit.current || instance.state.readOnly || composing.current ||
      instance.compositionStarted || store.getState().closing || store.getState().session?.composing ||
      !!instance.dom.ownerDocument.querySelector('dialog[open],[role="dialog"][aria-modal="true"]');
    if (!instance || !session || blocked()) return;
    let doc = instance.state.doc, selection = instance.state.selection, version = session.localVersion;
    callback.current = candidate => {
      if (blocked() || store.getState().session !== session || session.localVersion !== version ||
        instance.state.doc !== doc || !instance.state.selection.eq(selection)) {
        setNotice('选区已变化，请重新选择后打开 Aa。'); close(); return false;
      }
      const parsed = inlineColorActionSchema.safeParse({ kind: 'inlineColor', paint: candidate });
      if (!parsed.success || !paintMarkdownSelection(parsed.data.paint)(instance)) {
        setNotice('请选取一行内的正文；代码、链接和跨格式边界不支持着色。'); return false;
      }
      doc = instance.state.doc; selection = instance.state.selection; version = session.localVersion;
      setNotice('');
      if (candidate.layer === 'clear') close();
      else {
        const state = settings.getState();
        if (state.status !== 'loading') void state.change({ recentColors: [candidate.color, ...state.value.recentColors.filter(color => color !== candidate.color)].slice(0, 8) });
      }
      return true;
    };
    setOpen(true);
  }
  useLayoutEffect(() => {
    if (!open || !host.current) return;
    const root = host.current;
    invalidate.current = () => setOpen(false);
    const picker = new BubbleColor(root, locale, () => settings.getState().value.recentColors, paint => callback.current(paint));
    picker.show();
    const selector = '.cherry-color-tab,.cherry-color-clear,[data-color],.cherry-color-saturation,.cherry-color-hue';
    const decorate = () => picker.dom.querySelectorAll<HTMLElement>(selector).forEach(node => {
      node.tabIndex = 0; node.setAttribute('role', 'button');
      if (node.dataset.color) node.setAttribute('aria-label', `颜色 ${node.dataset.color.toUpperCase()}`);
      if (node.classList.contains('cherry-color-tab')) node.setAttribute('aria-pressed', String(node.classList.contains('active')));
      if (node.classList.contains('cherry-color-saturation')) node.setAttribute('aria-label', '饱和度和明度，方向键调整，回车应用');
      if (node.classList.contains('cherry-color-hue')) node.setAttribute('aria-label', '色相，方向键调整，回车应用');
    });
    decorate();
    const observer = new MutationObserver(decorate);
    observer.observe(picker.dom, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    picker.dom.querySelector<HTMLElement>('.cherry-color-tab')?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!root.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
      if (!(event.target instanceof HTMLElement) || !root.contains(event.target)) return;
      const node = event.target, part = node.classList.contains('cherry-color-hue') ? 'hue' : node.classList.contains('cherry-color-saturation') ? 'saturation' : null;
      if (part && ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(event.key)) {
        event.preventDefault(); picker.nudge(part, event.key);
      } else if (['Enter', ' '].includes(event.key) && node.matches(selector)) {
        event.preventDefault(); event.stopPropagation();
        if (part) picker.commit();
        else { const color = node.dataset.color; node.click();
          if (color && !node.isConnected) Array.from(root.querySelectorAll<HTMLElement>('[data-color]')).find(item => item.dataset.color === color)?.focus(); }
      }
    };
    root.ownerDocument.addEventListener('pointerdown', outside);
    root.ownerDocument.addEventListener('keydown', key, true);
    return () => {
      invalidate.current = null; observer.disconnect(); picker.dispose();
      root.ownerDocument.removeEventListener('pointerdown', outside);
      root.ownerDocument.removeEventListener('keydown', key, true);
    };
  }, [open, settings]);
  return <><VectorButton type="button" aria-label="Aa 文字与底色" title="文字与底色" aria-expanded={open} aria-controls={open ? id : undefined}
    ref={node => { trigger.current = node; refs.setReference(node); }} onMouseDown={event => event.preventDefault()} onClick={() => open ? close() : show()}>Aa</VectorButton>
    {open && createPortal(<div id={id} role="group" aria-label="选区文字与底色" className="markdown-inline-picker" style={floatingStyles}
      ref={node => { host.current = node; refs.setFloating(node); }} />, document.body)}</>;
}
