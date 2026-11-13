import { useEffect, useMemo, useRef } from 'react';
import { Drawnix } from '@mosaicmind/drawnix';
import type { PlaitBoard, PlaitElement, PlaitTheme, Viewport } from '@plait/core';
import { useStore } from 'zustand';
import type { WhiteboardWorkspace } from './workspace';
import { activateBoardBridge, disposeBoardBridge, whiteboardPlugin } from './editorBridge';
import '@mosaicmind/drawnix/react-board.css';
import '@mosaicmind/drawnix/index.css';

export function WhiteboardEditor({ workspace, id, visible, error, ready }: { workspace: WhiteboardWorkspace; id: string; visible: boolean; error(message: string): void; ready(board: PlaitBoard | null): void }) {
  const session = useStore(workspace.store, s => s.sessions[id]);
  const initial = useRef(session!.document);
  const board = useRef<PlaitBoard | null>(null);
  const plugin = useMemo(() => whiteboardPlugin(workspace, id, error), [workspace, id, error]);
  useEffect(() => () => { if (board.current) disposeBoardBridge(board.current); ready(null); }, [ready]);
  useEffect(() => { if (board.current && session) board.current.options.readonly = !visible || session.readonly || session.phase === 'recoveryHold'; }, [session, visible]);
  if (!session) return null;
  return <div className="whiteboard-editor" aria-label="图示白板画布" data-readonly={session.readonly || session.phase === 'recoveryHold'}>
    <Drawnix hostManaged value={initial.current.elements as PlaitElement[]} viewport={initial.current.viewport as Viewport} theme={initial.current.theme as PlaitTheme}
      hostOptions={{ readonly: session.readonly || session.phase === 'recoveryHold' }} hostPlugins={[plugin]} afterInit={b => { board.current = b; activateBoardBridge(b); ready(b); }}
      onChange={data => {
        if (!visible || workspace.get(id)?.sessionId !== session.sessionId) return;
        // Element changes have already crossed the synchronous preflight gate.
        // Viewport changes are UI state and do not add content undo entries.
        if (data.operations.some(op => op.type === 'set_viewport')) workspace.view(id, data.viewport);
      }} />
  </div>;
}
