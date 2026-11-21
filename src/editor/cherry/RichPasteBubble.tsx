/* Adapted from Tencent Cherry Markdown 0.11.13, Apache-2.0.
 * Source: utils/pasteHelper.js, commit 3a5868d51ce28634cafbf4259e4ff6e3eb36fb57.
 * The host owns positioning, focus, lifetime and all document writes. */
import { useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { liveInputRange } from '../markdownLive';
import { nativeMarkdownElement } from '../markdownInputFocus';
import { withNativeTextGeometry } from '../nativeMarkdownNavigation';
import type { useRichPasteSwitch } from './useRichPasteSwitch';
import './richPasteBubble.css';

type Props = Pick<ReturnType<typeof useRichPasteSwitch>, 'bar' | 'snapshot' | 'select' | 'shortcut'>;
const safeArea = 15;
export function RichPasteBubble({ bar, snapshot, select, shortcut }: Props) {
  useLayoutEffect(() => {
    const element = bar.current;
    if (!snapshot || !element) return;
    const { view } = snapshot,
      win = view.dom.ownerDocument.defaultView!;
    let frame = 0;
    const position = () => {
      frame = 0;
      const { from, to } = view.state.selection.main;
      const input = nativeMarkdownElement(view);
      const live = view.dom.classList.contains('cm-native-live');
      const offset = input && live ? liveInputRange(view.state).from : 0;
      const edge =
        input && to > from && to - offset <= input.value.length && to - offset > 0
          ? withNativeTextGeometry(input, (at) => at(to - offset - 1, to - offset))
          : view.coordsAtPos(to, -1);
      const outer = view.dom.getBoundingClientRect(),
        viewport = (input && !live ? input : view.scrollDOM).getBoundingClientRect();
      const top = Math.max(outer.top, viewport.top, 0),
        bottom = Math.min(outer.bottom, viewport.bottom, win.innerHeight);
      if (!edge || edge.bottom < top || edge.top > bottom || bottom - top < element.offsetHeight) {
        element.style.visibility = 'hidden';
        return;
      }
      // The original overlay is horizontally centered and falls back to the bottom safe area.
      element.style.top = `${Math.max(top, Math.min(edge.bottom, bottom - element.offsetHeight - safeArea)) - outer.top}px`;
      element.style.visibility = 'visible';
    };
    const schedule = () => {
      if (!frame) frame = win.requestAnimationFrame(position);
    };
    view.dom.addEventListener('markdown-reading-layout', schedule);
    view.dom.addEventListener('scroll', schedule, true);
    win.addEventListener('resize', schedule);
    schedule();
    return () => {
      win.cancelAnimationFrame(frame);
      view.dom.removeEventListener('markdown-reading-layout', schedule);
      view.dom.removeEventListener('scroll', schedule, true);
      win.removeEventListener('resize', schedule);
    };
  }, [bar, snapshot]);
  if (!snapshot) return null;
  return createPortal(
    <div
      ref={bar}
      className="cherry-bubble cherry-bubble--centered cherry-switch-paste"
      role="group"
      aria-label="粘贴格式"
      data-type={snapshot.format}
    >
      <button
        type="button"
        className={`cherry-toolbar-button cherry-text-btn${snapshot.format === 'text' ? ' active' : ''}`}
        title="粘贴为纯文本格式"
        aria-label="粘贴为纯文本格式"
        aria-keyshortcuts={shortcut}
        aria-pressed={snapshot.format === 'text'}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => select('text')}
      >
        TEXT
      </button>
      <button
        type="button"
        className={`cherry-toolbar-button cherry-md-btn${snapshot.format === 'md' ? ' active' : ''}`}
        title="粘贴为 Markdown 格式"
        aria-label="粘贴为 Markdown 格式"
        aria-pressed={snapshot.format === 'md'}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => select('md')}
      >
        Markdown
      </button>
    </div>,
    snapshot.view.dom,
  );
}
