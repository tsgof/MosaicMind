import { VectorButton } from '../ui/VectorButton';
import { type KeyboardEvent } from 'react';
import { markdownSettings } from '../editor/markdownSettings';
import { type MenuEntry } from '../workbench/CommandMenu';
import { applyCommand, descendants, uid, type Relationship } from './domain';
import {
  canvasNavigation,
  outlineNavigation,
  protectedKey,
  shortcuts,
  shortcutTarget,
  structureMove,
  type StructureAction,
} from './keyboard';
import './mindmap.css';
import type { useWorkbenchState } from './useWorkbenchState';
import { type Action, type MindmapWorkbenchProps } from './workbenchTypes';
export function createWorkbenchActions(
  model: ReturnType<typeof useWorkbenchState>,
  { workspace, projectId }: MindmapWorkbenchProps,
) {
  const {
    s,
    d,
    folded,
    setFolded,
    relationSource,
    setRelationSource,
    setDeleteTarget,
    setNotice,
    setMenu,
    setShortcutHelp,
    setPastePreview,
    canvas,
    clipboard,
    systemClipboard,
    clipboardRunning,
    composing,
    searchRef,
    focusSearch,
    runClipboard,
    runAsync,
    selected,
    first,
    writable,
  } = model;
  const can = (action: Action): true | string => {
    if (!s || !d) return '请先打开导图';
    if (s.composing || composing.current) return '请先完成候选输入';
    if (clipboardRunning.current) return '正在读写系统剪贴板，请稍候';
    if (['copy', 'copyMarkdown', 'copyInternal'].includes(action))
      return selected.length && !s.edit ? true : '请先选择主题并确认文字';
    if (!writable) return s.composing ? '请先完成候选输入' : s.edit ? '请先确认当前主题文字' : '当前导图只读或正在关闭';
    if (action === 'undo') return s.history.length ? true : '没有可撤销操作';
    if (action === 'redo') return s.future.length ? true : '没有可重做操作';
    if (action === 'free') return true;
    if (!first && action !== 'paste') return '请先选择主题';
    if (action === 'paste') return selected.length === 1 ? true : '请选择一个粘贴父主题';
    if (action === 'pasteInternal')
      return selected.length === 1 ? clipboard.current.canPaste(s, first?.id) : '请选择一个粘贴父主题';
    if (['levelUp', 'levelDown', 'moveUp', 'moveDown'].includes(action))
      return structureMove(d, s.view.selection, action as StructureAction)
        ? true
        : '请选择可移动的连续同级分支；中心主题不能升降级或排序';
    if (['delete', 'promote', 'cut'].includes(action) && selected.some((t) => t.id === d.rootId))
      return '中心主题不能通过主题删除命令移除';
    return true;
  };
  const execute = (action: Action) => {
    const reason = can(action);
    if (reason !== true) {
      setNotice(reason);
      return;
    }
    if (!s || !d) return;
    if (action === 'undo' || action === 'redo') {
      workspace.history(action === 'redo');
      return;
    }
    if (action === 'copyInternal') {
      const branch = clipboard.current.copy(d, s.view.selection);
      setNotice(
        `已复制应用内分支（不写系统剪贴板）；${branch.omittedRelationships} 条跨分支关系不会迁移。请使用“粘贴应用内分支”。`,
      );
      return;
    }
    if (action === 'pasteInternal') {
      if (clipboard.current.paste(workspace, first!.id)) setNotice('已粘贴应用内分支，可在当前图撤销。');
      return;
    }
    if (action === 'copy' || action === 'copyMarkdown' || action === 'cut') {
      void runClipboard('正在写入系统剪贴板…', async (current) => {
        const branch = await systemClipboard.current.write(
          s,
          action === 'copyMarkdown' ? 'markdown' : 'plain',
          action === 'cut',
        );
        if (!current()) return;
        clipboard.current.copy(s.document, s.view.selection);
        const omitted = branch.omittedRelationships
          ? ` ${branch.omittedRelationships} 条跨分支关系在复制时不会迁移（同图移动会保留合法关系）。`
          : '';
        setNotice(
          (action === 'cut'
            ? '已标记剪切并写入系统文本；粘贴前源分支保留。同图粘贴一次移动；跨图需确认复制并保留源图。'
            : action === 'copyMarkdown'
              ? '已复制 Markdown 列表到系统剪贴板；匹配本次标记时仍可粘贴完整内部结构。'
              : '已复制缩进文本到系统剪贴板；匹配本次标记时保留分支样式和内部关系。') + omitted,
        );
      });
      return;
    }
    if (action === 'paste') {
      void runClipboard('正在读取系统剪贴板…', async (current) => {
        const plan = await systemClipboard.current.prepare(workspace, first!.id);
        if (!current() || composing.current) return;
        if (plan.kind === 'text' || plan.kind === 'crossCopy') setPastePreview(plan);
        else {
          plan.commit(workspace);
          setNotice(
            plan.kind === 'move'
              ? '已移动剪切分支；在当前图一次撤销恢复。'
              : `已粘贴完整分支；在当前图一次撤销。${plan.branch.omittedRelationships ? ` ${plan.branch.omittedRelationships} 条跨分支关系未复制。` : ''}`,
          );
        }
      });
      return;
    }
    if (['levelUp', 'levelDown', 'moveUp', 'moveDown'].includes(action)) {
      const command = structureMove(d, s.view.selection, action as StructureAction);
      if (command) workspace.command(command);
      return;
    }
    if (action === 'child' || action === 'sibling') {
      workspace.addRelative(action);
      return;
    }
    if (action === 'free') {
      const before = new Set(d.topics.map((t) => t.id));
      const cmd = {
        type: 'add' as const,
        parentId: null,
        position: {
          x: -(s.view.viewport.x - 200) / s.view.viewport.zoom,
          y: -(s.view.viewport.y - 200) / s.view.viewport.zoom,
        },
      };
      if (workspace.command(cmd)) {
        const topic = workspace.get()!.document.topics.find((t) => !before.has(t.id))!;
        workspace.select([topic.id]);
        workspace.beginEdit(topic.id);
      }
      return;
    }
    if (action === 'edit') {
      workspace.beginEdit(first!.id);
      return;
    }
    if (action === 'collapse') {
      workspace.command({ type: 'topics', ids: selected.map((t) => t.id), patch: { collapsed: !first!.collapsed } });
      return;
    }
    if (action === 'relationship') {
      setRelationSource(first!.id);
      return;
    }
    if (action === 'note') {
      workspace.view({ inspector: true });
      requestAnimationFrame(() => document.getElementById('map-note')?.focus());
      return;
    }
    const ids = selected.map((t) => t.id),
      deleted = action === 'promote' ? new Set(ids) : descendants(d, ids);
    setDeleteTarget({
      mapId: d.id,
      sessionId: s.sessionId,
      version: s.version,
      ids,
      promote: action === 'promote',
      count: deleted.size,
      relationships:
        d.relationships.length -
        applyCommand(d, { type: 'delete', ids, promote: action === 'promote' }).relationships.length,
    });
  };
  const selectTopic = (id: string, multiple: boolean) => {
    if (s?.endpointEdit) {
      workspace.previewEndpoint(id, s.endpointEdit);
      return;
    }
    if (relationSource && d) {
      const relationship: Relationship = {
        id: uid(),
        mapId: d.id,
        sourceId: relationSource,
        targetId: id,
        label: '',
        direction: 'forward',
        line: 'dashed',
        color: '#9a83af',
      };
      if (workspace.command({ type: 'relationship', relationship })) {
        setRelationSource(null);
        workspace.select([], relationship.id);
      }
      return;
    }
    if (s?.edit) {
      if (!workspace.finishEdit(true)) return;
    }
    const ids = workspace.get()?.view.selection ?? [];
    workspace.select(multiple ? (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]) : [id]);
  };
  const toggleStructureMode = () => {
    const enabled = !workspace.get()?.operationMode;
    if (enabled && markdownSettings.getState().value.tabMovesFocus)
      void markdownSettings.getState().change({ tabMovesFocus: false });
    workspace.mode(enabled);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    // FileWorkbench also listens on window. Never let a blocked map shortcut
    // fall through and create/open/save/close an unrelated note.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && ['n', 'o', 's', 'w'].includes(e.key.toLowerCase()))
      e.stopPropagation();
    if (s && workspace.get()?.sessionId !== s.sessionId) return;
    if (
      protectedKey({ ...e, isComposing: e.nativeEvent.isComposing }, !!s?.composing || composing.current) ||
      !shortcutTarget(e.target)
    )
      return;
    if (e.key === 'Escape' && s?.endpointEdit) {
      e.preventDefault();
      e.stopPropagation();
      workspace.cancelEndpoint();
      return;
    }
    if (e.key === 'F1' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      setShortcutHelp(true);
      return;
    }
    const ctrl = e.ctrlKey || e.metaKey,
      key = e.key.toLowerCase();
    let action: Action | null = null;
    if (ctrl && !e.altKey && (!e.shiftKey || key === 'z')) {
      if (key === 's') {
        e.preventDefault();
        e.stopPropagation();
        void workspace.save();
        return;
      }
      if (key === 'n') {
        e.preventDefault();
        e.stopPropagation();
        void runAsync(() => workspace.create(projectId));
        return;
      }
      if (key === 'o') {
        e.preventDefault();
        e.stopPropagation();
        if (folded) {
          focusSearch.current = true;
          setFolded(false);
        } else searchRef.current?.focus();
        return;
      }
      if (key === 'w') {
        e.preventDefault();
        e.stopPropagation();
        void workspace.close();
        return;
      }
      action =
        key === 'z'
          ? e.shiftKey
            ? 'redo'
            : 'undo'
          : key === 'y'
            ? 'redo'
            : key === 'c'
              ? 'copy'
              : key === 'x'
                ? 'cut'
                : key === 'v'
                  ? 'paste'
                  : null;
    }
    if (!ctrl && !e.altKey && e.key === 'Tab') {
      if (s?.operationMode && !markdownSettings.getState().value.tabMovesFocus) {
        e.preventDefault();
        e.stopPropagation();
        action = e.shiftKey ? 'levelUp' : s.view.outline ? 'levelDown' : 'child';
      } else return;
    }
    if (!ctrl && e.altKey && e.shiftKey) {
      action =
        (
          { ArrowLeft: 'levelUp', ArrowRight: 'levelDown', ArrowUp: 'moveUp', ArrowDown: 'moveDown' } as Record<
            string,
            StructureAction
          >
        )[e.key] ?? null;
    }
    if (!ctrl && !e.altKey && !e.shiftKey) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setRelationSource(null);
        setMenu(null);
        workspace.mode(false);
        return;
      }
      if (e.key === 'F2') action = 'edit';
      if (e.key === 'Delete') {
        if (s?.relationId) {
          e.preventDefault();
          workspace.command({ type: 'deleteRelationship', id: s.relationId });
          return;
        }
        action = 'delete';
      }
      if (e.key === 'Insert') action = 'child';
      if (e.key === 'Enter') action = 'sibling';
      if ((e.key.startsWith('Arrow') || (s?.view.outline && ['Home', 'End'].includes(e.key))) && d && s) {
        const navigation = s.view.outline
          ? outlineNavigation(d, s.view.selection, e.key, s.navigationCollapsed)
          : canvas?.mapId === d.id
            ? canvasNavigation(d, s.view.selection, e.key, canvas.positions)
            : null;
        e.preventDefault();
        e.stopPropagation();
        if (navigation) {
          if (navigation.fold) workspace.navigationFold(navigation.fold.id, navigation.fold.collapsed);
          workspace.select([navigation.id]);
        }
        return;
      }
    }

    if (action) {
      e.preventDefault();
      e.stopPropagation();
      execute(action);
    }
  };
  const button = (action: Action, label: string, icon: React.ReactNode, primary = false) => (
    <VectorButton
      type="button"
      className={primary ? 'map-primary' : ''}
      disabled={can(action) !== true}
      title={
        can(action) === true ? `${label}${shortcuts[action] ? ` · ${shortcuts[action]}` : ''}` : String(can(action))
      }
      aria-label={label}
      onClick={() => execute(action)}
    >
      {icon}
      <span>{label}</span>
    </VectorButton>
  );
  const entries: MenuEntry[] = (
    [
      ['edit', '编辑主题'],
      ['child', '新增子主题'],
      ['sibling', '新增同级主题'],
      ['free', '新增自由主题'],
      ['relationship', '新建关系线'],
      ['collapse', '折叠 / 展开'],
      ['note', '编辑备注'],
      ['copy', '复制分支为缩进文本'],
      ['copyMarkdown', '复制分支为 Markdown 列表'],
      ['cut', '剪切分支'],
      ['paste', '粘贴系统剪贴板'],
      ['copyInternal', '复制分支（仅应用内）'],
      ['pasteInternal', '粘贴应用内分支（显式使用缓存）'],
      ['levelUp', '主题升级'],
      ['levelDown', '主题降级'],
      ['moveUp', '同级上移'],
      ['moveDown', '同级下移'],
      ['delete', '删除分支…'],
      ['promote', '删除本主题、提升子主题…'],
    ] as [Action, string][]
  ).map(([action, label]) => ({
    id: action,
    label,
    ...(shortcuts[action] ? { shortcut: shortcuts[action] } : {}),
    canExecute: () => can(action),
    execute: () => execute(action),
  }));

  return { can, execute, selectTopic, toggleStructureMode, onKey, button, entries };
}
