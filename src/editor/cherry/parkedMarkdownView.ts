import type { DocumentSession } from '../documentSession';
import type { Compartment, EditorState, StateEffect } from '@codemirror/state';
import type { sourceHistory } from '../sourceHistory';
import type { WritingScroll } from './writingReaderScroll';

// Window-local editor history; the DocumentSession remains the sole draft owner.
interface ParkedMarkdownView {
  state: EditorState;
  config: Compartment;
  fields: ReturnType<typeof sourceHistory>;
  scroll: WritingScroll;
  cmScroll: StateEffect<unknown>;
  writingAnchor: StateEffect<unknown> | null;
  writingScroll: WritingScroll | null;
  writingMode: 'source' | 'split' | 'live';
}
const views = new WeakMap<DocumentSession, ParkedMarkdownView>();
export const parkedMarkdownView = (session: DocumentSession | null) => session ? views.get(session) : undefined;
export function parkMarkdownView(session: DocumentSession, view: ParkedMarkdownView) { views.set(session, view); }
