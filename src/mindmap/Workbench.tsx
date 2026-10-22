import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useStore } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import {
  ArrowDownUp,
  ChevronDown,
  Circle,
  Copy,
  Download,
  GitBranch,
  Link2,
  List,
  Maximize2,
  MessageSquare,
  Minus,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  Search,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { WorkspaceDialog } from '../workbench/WorkspaceDialog';
import { CommandMenu, type MenuEntry } from '../workbench/CommandMenu';
import { commandContext } from '../workbench/commands';
import type { WorkspaceStore } from '../state/workspace';
import {
  children,
  copyBranch,
  descendants,
  importDocument,
  newDocument,
  applyCommand,
  uid,
  type Branch,
  type MindmapDocument,
  type Relationship,
} from './domain';
import type { MapList, MapSummary } from './repository';
import { Canvas, type CanvasControls } from './Canvas';
import { Inspector } from './Inspector';
import { Outline } from './Outline';
import { protectedKey, textTarget } from './keyboard';
import type { MindmapWorkspace } from './workspace';
import './mindmap.css';

const phaseLabels = {
  saved: '已保存在本机',
  dirty: '等待自动保存',
  saving: '正在保存',
  unknown: '保存结果未知 · 核实原请求',
  conflict: '版本冲突 · 草稿保留',
  error: '保存失败 · 草稿保留',
  recoveryHold: '恢复待确认 · 自动保存已暂停',
};
type Action =
  | 'undo'
  | 'redo'
  | 'child'
  | 'sibling'
  | 'free'
  | 'relationship'
  | 'collapse'
  | 'note'
  | 'edit'
  | 'delete'
  | 'promote'
  | 'copy'
  | 'paste';
export function MindmapWorkbench({
  workspace,
  noteStore,
  projectId,
  projectName,
}: {
  workspace: MindmapWorkspace;
  noteStore: WorkspaceStore;
  projectId: string | null;
  projectName: string;
}) {
  const state = useStore(workspace.store),
    s = state.activeId ? state.sessions[state.activeId] : undefined,
    d = s?.document;
  const [query, setQuery] = useState(''),
    [trash, setTrash] = useState(false),
    [recent, setRecent] = useState(false),
    [offset, setOffset] = useState(0),
    [list, setList] = useState<MapList>({ items: [], more: false }),
    [loading, setLoading] = useState(false),
    [listError, setListError] = useState(''),
    [folded, setFolded] = useState(() => innerWidth < 1050);
  const [relationSource, setRelationSource] = useState<string | null>(null),
    [deleteTarget, setDeleteTarget] = useState<{
      mapId: string;
      sessionId: string;
      version: number;
      ids: string[];
      promote: boolean;
      count: number;
      relationships: number;
    } | null>(null),
    [trashTarget, setTrashTarget] = useState<MapSummary | null>(null);
  const [rename, setRename] = useState<{ id: string; text: string } | null>(null),
    [importing, setImporting] = useState<{
      document: MindmapDocument;
      name: string;
      projectId: string | null;
      projectName: string;
    } | null>(null),
    [exporting, setExporting] = useState<{ id: string; exchange: object; path: string | null; phase: string } | null>(
      null,
    ),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [menu, setMenu] = useState<{ x: number; y: number } | null>(null),
    [layoutTime, setLayoutTime] = useState('');
  const [canvas, setCanvas] = useState<CanvasControls | null>(null),
    clipboard = useRef<Branch | null>(null),
    composing = useRef(false),
    busy = useRef(false),
    searchRef = useRef<HTMLInputElement>(null),
    nameRef = useRef<HTMLInputElement>(null);
  const setControls = useCallback((value: CanvasControls | null) => setCanvas(value), []),
    onLayout = useCallback((value: string) => setLayoutTime(value), []);
  useEffect(() => {
    const narrow = matchMedia('(max-width: 1050px)');
    const resize = () => {
      if (!narrow.matches) return;
      setFolded(true);
      workspace.view({ inspector: false });
    };
    narrow.addEventListener('change', resize);
    return () => narrow.removeEventListener('change', resize);
  }, [workspace]);
  useEffect(() => {
    workspace.blockers.set('file-task', async () => !exporting && !busy.current);
    return () => {
      workspace.blockers.delete('file-task');
    };
  }, [workspace, exporting]);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setListError('');
    void workspace.repository
      .list(projectId, query, trash, offset, recent)
      .then((result) => {
        if (alive) setList(result);
      })
      .catch((e) => {
        if (alive) setListError(String(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [workspace, projectId, query, trash, offset, recent, state.listVersion]);
  useEffect(() => {
    setOffset(0);
  }, [projectId, query, trash, recent]);
  useEffect(() => {
    setRelationSource(null);
    setMenu(null);
  }, [state.activeId]);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (
        Object.values(workspace.store.getState().sessions).some((s) => s.phase !== 'saved' || s.edit || s.pending) ||
        exporting
      ) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [workspace, exporting]);
  const runAsync = async (operation: () => Promise<unknown>) => {
    if (busy.current) return;
    busy.current = true;
    setError('');
    try {
      await operation();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
    }
  };
  const selected = d?.topics.filter((t) => s?.view.selection.includes(t.id)) ?? [],
    first = selected[0],
    writable = !!s && !s.deletedAt && !s.composing && !state.closing && !s.edit;
  const can = (action: Action): true | string => {
    if (!s || !d) return '请先打开导图';
    if (action === 'copy') return selected.length ? true : '请先选择主题';
    if (!writable) return s.composing ? '请先完成候选输入' : s.edit ? '请先确认当前主题文字' : '当前导图只读或正在关闭';
    if (action === 'undo') return s.history.length ? true : '没有可撤销操作';
    if (action === 'redo') return s.future.length ? true : '没有可重做操作';
    if (action === 'free') return true;
    if (!first && action !== 'paste') return '请先选择主题';
    if (action === 'paste') return clipboard.current && first ? true : '请先复制分支并选择粘贴父主题';
    if (['delete', 'promote'].includes(action) && selected.some((t) => t.id === d.rootId))
      return '中心主题不能通过主题删除命令移除';
    return true;
  };
  const execute = (action: Action) => {
    if (can(action) !== true || !s || !d) return;
    if (action === 'undo' || action === 'redo') {
      workspace.history(action === 'redo');
      return;
    }
    if (action === 'copy') {
      clipboard.current = copyBranch(
        d,
        selected.map((t) => t.id),
      );
      setNotice(
        clipboard.current.omittedRelationships
          ? `已复制分支；${clipboard.current.omittedRelationships} 条仅有一个端点在分支内的关系不会粘贴。`
          : '已复制完整分支及内部关系（应用内剪贴板）。',
      );
      return;
    }
    if (action === 'paste') {
      workspace.command({ type: 'paste', branch: clipboard.current!, parentId: first!.id });
      return;
    }
    if (action === 'free' || action === 'child' || action === 'sibling') {
      const before = new Set(d.topics.map((t) => t.id));
      const parentId =
        action === 'free' ? null : action === 'child' || first!.role === 'main' ? first!.id : first!.parentId;
      const cmd = {
        type: 'add' as const,
        parentId,
        ...(action === 'sibling' && first?.role !== 'main' ? { afterId: first!.id } : {}),
        ...(action === 'free'
          ? {
              position: {
                x: -(s.view.viewport.x - 200) / s.view.viewport.zoom,
                y: -(s.view.viewport.y - 200) / s.view.viewport.zoom,
              },
            }
          : {}),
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
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (
      protectedKey({ ...e, isComposing: e.nativeEvent.isComposing }, !!s?.composing || composing.current) ||
      (e.target instanceof Element && e.target.closest('dialog,[role="menu"]'))
    )
      return;
    if (textTarget(e.target)) return;
    if (!(e.ctrlKey || e.metaKey) && !(e.target instanceof Element && e.target.closest('[data-map-keys]'))) return;
    const ctrl = e.ctrlKey || e.metaKey,
      key = e.key.toLowerCase();
    let action: Action | null = null;
    if (ctrl && !e.altKey) {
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
        setFolded(false);
        searchRef.current?.focus();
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
              : key === 'v'
                ? 'paste'
                : null;
    }
    if (!ctrl && !e.altKey) {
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
      if (e.key === 'Tab' && !e.shiftKey) action = 'child';
      if (e.key === 'Enter') action = 'sibling';
      if (e.key.startsWith('Arrow') && d && first) {
        const order = canvas?.positions.map((p) => p.id) ?? d.topics.map((t) => t.id),
          index = order.indexOf(first.id);
        let next: string | undefined;
        if (e.key === 'ArrowLeft') next = first.parentId ?? undefined;
        if (e.key === 'ArrowRight') {
          next = children(d, first.id)[0]?.id;
          if (next && first.collapsed)
            workspace.command({ type: 'topics', ids: [first.id], patch: { collapsed: false } });
        }
        if (e.key === 'ArrowUp') next = order[Math.max(0, index - 1)];
        if (e.key === 'ArrowDown') next = order[Math.min(order.length - 1, index + 1)];
        if (next) {
          e.preventDefault();
          workspace.select([next]);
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
    <button
      type="button"
      className={primary ? 'map-primary' : ''}
      disabled={can(action) !== true}
      title={can(action) === true ? label : String(can(action))}
      aria-label={label}
      onClick={() => execute(action)}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
  const entries: MenuEntry[] = (
    [
      ['edit', '编辑主题 · F2'],
      ['child', '新增子主题'],
      ['sibling', '新增同级主题'],
      ['free', '新增自由主题'],
      ['relationship', '新建关系线'],
      ['collapse', '折叠 / 展开'],
      ['note', '编辑备注'],
      ['copy', '复制分支 · Ctrl+C'],
      ['paste', '粘贴分支 · Ctrl+V'],
      ['delete', '删除分支…'],
      ['promote', '删除本主题、提升子主题…'],
    ] as [Action, string][]
  ).map(([action, label]) => ({ id: action, label, canExecute: () => can(action), execute: () => execute(action) }));
  const importFile = () =>
    runAsync(async () => {
      const value = await invoke<{ name: string; exchange: unknown } | null>('mindmap_pick_import');
      if (!value) return;
      const document = importDocument(value.exchange, projectId);
      setImporting({ document, name: value.name, projectId, projectName });
    });
  const startExport = () =>
    runAsync(async () => {
      if (!s || s.composing) return;
      const exchange = {
        format: 'mosaicmind-mindmap',
        formatVersion: 1,
        document: structuredClone(workspace.visible()!),
      };
      const job = { id: uid(), exchange, path: null, phase: '选择位置与暂存' };
      setExporting(job);
      try {
        const result = await invoke<{ path: string } | null>('mindmap_stage_export', { id: job.id, exchange });
        if (!result) {
          setExporting(null);
          return;
        }
        setExporting({ ...job, path: result.path, phase: '完整校验通过，等待发布' });
      } catch (e) {
        setExporting({ ...job, phase: '暂存结果未确认，可用原快照重试' });
        throw e;
      }
    });
  return (
    <section className="map-workbench" aria-label="独立思维导图工作台" onKeyDown={onKey}>
      <header className="map-toolbar">
        <button
          type="button"
          className="icon-button"
          aria-label={folded ? '显示导图列表' : '隐藏导图列表'}
          onClick={() => setFolded((v) => !v)}
        >
          {folded ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
        <button
          type="button"
          className="map-document-title"
          title="重命名导图，名称与中心主题文字独立"
          disabled={!s || !!s.deletedAt || s.composing}
          onClick={() => s && setRename({ id: s.document.id, text: s.document.title })}
        >
          <GitBranch size={17} />
          <strong>{d?.title ?? '独立思维导图'}</strong>
          <ChevronDown size={12} />
        </button>
        <div className="map-toolbar-history">
          {button('undo', '撤销', <Undo2 size={16} />)}
          {button('redo', '重做', <Redo2 size={16} />)}
        </div>
        <div className="map-toolbar-main">
          {button('child', '子主题', <GitBranch size={16} />, true)}
          {button('sibling', '同级主题', <Plus size={16} />)}
          {button('free', '自由主题', <Circle size={15} />)}
          {button('relationship', '关系线', <Link2 size={16} />)}
          {button('collapse', '折叠 / 展开', <ArrowDownUp size={16} />)}
          {button('note', '备注', <MessageSquare size={16} />)}
        </div>
        {d && (
          <select
            aria-label="导图布局"
            disabled={!writable}
            value={d.layout}
            onChange={(e) =>
              workspace.command({ type: 'document', patch: { layout: e.target.value as MindmapDocument['layout'] } })
            }
          >
            <option value="bilateral">双向导图</option>
            <option value="right">右向逻辑树</option>
            <option value="free">自由布局</option>
          </select>
        )}
        <button
          type="button"
          disabled={!s}
          aria-label={s?.view.outline ? '切换画布' : '切换大纲'}
          onClick={() => s && workspace.view({ outline: !s.view.outline })}
        >
          {s?.view.outline ? <GitBranch size={16} /> : <List size={16} />}
          <span>{s?.view.outline ? '画布' : '大纲'}</span>
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="导图更多操作"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({ x: Math.max(8, Math.min(r.right - 290, innerWidth - 300)), y: r.bottom + 4 });
          }}
        >
          <MoreHorizontal size={18} />
        </button>
        <div className="map-toolbar-files">
          <button type="button" aria-label="导入" onClick={() => void importFile()}>
            <Upload size={15} />
            <span>导入</span>
          </button>
          <button
            type="button"
            aria-label="导出"
            disabled={!s || s.composing || !!exporting}
            onClick={() => void startExport()}
          >
            <Download size={15} />
            <span>导出</span>
          </button>
        </div>
        <button
          type="button"
          className="icon-button"
          disabled={!s}
          aria-label={s?.view.inspector ? '关闭导图属性栏' : '显示导图属性栏'}
          onClick={() => s && workspace.view({ inspector: !s.view.inspector })}
        >
          {s?.view.inspector ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
        </button>
      </header>
      <div className="map-body" data-list={!folded} data-inspector={!!s?.view.inspector}>
        {!folded && (
          <aside className="map-library" aria-label="项目导图列表">
            <div className="map-library-heading">
              <span>独立导图</span>
              <button
                type="button"
                className="icon-button"
                aria-label="新建独立导图"
                disabled={busy.current || !!s?.composing}
                onClick={() => void runAsync(() => workspace.create(projectId))}
              >
                <Plus size={17} />
              </button>
            </div>
            <p className="map-project-name" title={projectName}>
              {projectName}
            </p>
            <label className="search-field">
              <Search size={14} />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="搜索导图"
                placeholder="搜索导图名称…"
              />
            </label>
            <div className="map-library-tabs">
              <button
                type="button"
                className={!trash && !recent ? 'active' : ''}
                onClick={() => {
                  setTrash(false);
                  setRecent(false);
                }}
              >
                全部
              </button>
              <button
                type="button"
                className={recent ? 'active' : ''}
                onClick={() => {
                  setTrash(false);
                  setRecent(true);
                }}
              >
                最近
              </button>
              <button
                type="button"
                className={trash ? 'active' : ''}
                onClick={() => {
                  setTrash(true);
                  setRecent(false);
                }}
              >
                <Trash2 size={13} />
                回收站
              </button>
            </div>
            {recent && (
              <button
                type="button"
                className="map-small-action"
                onClick={() =>
                  void runAsync(async () => {
                    await workspace.repository.clearRecent(projectId);
                    workspace.store.setState({ listVersion: state.listVersion + 1 });
                  })
                }
              >
                清空最近记录（保留导图）
              </button>
            )}
            {loading && <p role="status">读取列表…</p>}
            {listError && <p role="alert">{listError}</p>}
            <div className="map-library-items">
              {list.items.map((item) => (
                <div key={item.id} className={`map-library-row ${state.activeId === item.id ? 'active' : ''}`}>
                  <button type="button" onClick={() => void workspace.open(item.id)}>
                    <GitBranch size={15} />
                    <span>
                      <strong>{item.title}</strong>
                      <small>
                        {new Date(item.updatedAt).toLocaleDateString('zh-CN')} · v{item.revision}
                        {state.sessions[item.id]?.phase !== 'saved' && state.sessions[item.id] ? ' · 有草稿' : ''}
                      </small>
                    </span>
                  </button>
                  {trash ? (
                    <button
                      type="button"
                      className="map-small-action"
                      onClick={() => void runAsync(() => workspace.recycle(item.id, item.revision, true))}
                    >
                      恢复
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="icon-button map-row-trash"
                      title={`删除 ${item.title}`}
                      aria-label={`删除导图 ${item.title}`}
                      onClick={() => setTrashTarget(structuredClone(item))}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {!loading && !list.items.length && (
              <p className="muted-copy">{trash ? '回收站为空' : '当前范围暂无导图'}</p>
            )}
            <div className="map-pagination">
              <button
                type="button"
                disabled={offset === 0 || loading}
                onClick={() => setOffset((n) => Math.max(0, n - 40))}
              >
                上一页
              </button>
              <span>{offset / 40 + 1}</span>
              <button type="button" disabled={!list.more || loading} onClick={() => setOffset((n) => n + 40)}>
                下一页
              </button>
            </div>
          </aside>
        )}
        <div
          className="map-stage"
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            setTimeout(() => {
              composing.current = false;
            }, 0);
          }}
        >
          {(error || state.error || s?.error) && (
            <div className="map-message" role="alert">
              {error || state.error || s?.error}
              <button
                type="button"
                aria-label="关闭导图错误提示"
                onClick={() => {
                  setError('');
                  workspace.store.setState({ error: null });
                }}
              >
                ×
              </button>
            </div>
          )}
          {notice && <div className="map-message map-notice" role="status">{notice}<button type="button" aria-label="关闭导图操作提示" onClick={() => setNotice('')}>×</button></div>}
          {state.recovered.length > 0 && (
            <div className="map-recovery-list" role="status">
              {state.recovered.length} 张导图有待处理恢复草稿。
              {state.recovered.map((id) => (
                <button type="button" key={id} onClick={() => void workspace.open(id)}>
                  {state.sessions[id]?.document.title}
                </button>
              ))}
            </div>
          )}
          {s && ['unknown', 'conflict', 'recoveryHold', 'error'].includes(s.phase) && (
            <div className="map-save-warning" role="status">
              <span>{phaseLabels[s.phase]}</span>
              {s.phase === 'unknown' || s.phase === 'error' ? (
                <button type="button" onClick={() => void workspace.save()}>
                  核实并重试原请求
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={s.phase === 'conflict'}
                    onClick={() => void runAsync(() => workspace.recover(d!.id, false))}
                  >
                    核实并恢复原图
                  </button>
                  <button type="button" onClick={() => void runAsync(() => workspace.recover(d!.id, true))}>
                    恢复为安全副本
                  </button>
                  <details>
                    <summary>查看基线 / 当前草稿差异</summary>
                    <p>
                      原基线 revision {s.revision} · 基线 {s.baseline.topics.length} 主题 /{' '}
                      {s.baseline.relationships.length} 关系 · 草稿 {d!.topics.length} 主题 / {d!.relationships.length}{' '}
                      关系
                    </p>
                    <pre>{JSON.stringify({ baseline: s.baseline, draft: workspace.visible() }, null, 2)}</pre>
                  </details>
                </>
              )}
            </div>
          )}
          {relationSource && (
            <div className="map-mode-banner">
              从“{d?.topics.find((t) => t.id === relationSource)?.text}”建立关系，请选择终点。
              <button type="button" onClick={() => setRelationSource(null)}>
                取消（Esc）
              </button>
            </div>
          )}
          {s?.deletedAt && (
            <div className="map-mode-banner">
              回收站导图，只读。
              <button type="button" onClick={() => void runAsync(() => workspace.recycle(d!.id, s.revision, true))}>
                恢复导图
              </button>
            </div>
          )}
          {d && s ? (
            <>
              <div className="map-content" hidden={s.view.outline}>
                <Canvas
                  key={s.sessionId}
                  workspace={workspace}
                  session={s}
                  relationshipSource={relationSource}
                  onTopic={selectTopic}
                  context={(x, y) => setMenu({ x: Math.min(x, innerWidth - 300), y: Math.min(y, innerHeight - 150) })}
                  controls={setControls}
                  onLayout={onLayout}
                />
              </div>
              {s.view.outline && (
                <div className="map-content" data-map-keys tabIndex={0}>
                  <Outline document={d} workspace={workspace} />
                  {s.edit && (
                    <div className="map-outline-editor">
                      <label>
                        编辑主题文字
                        <input
                          autoFocus
                          value={s.edit.text}
                          maxLength={4096}
                          onChange={(e) => workspace.input(e.target.value)}
                          onCompositionStart={() => workspace.composition(true)}
                          onCompositionEnd={() => setTimeout(() => workspace.composition(false), 0)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (protectedKey({ ...e, isComposing: e.nativeEvent.isComposing }, s.composing)) return;
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              workspace.finishEdit(true);
                            }
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              workspace.finishEdit(false);
                            }
                          }}
                        />
                      </label>
                      <button type="button" disabled={s.composing} onClick={() => workspace.finishEdit(true)}>
                        确认
                      </button>
                      <button type="button" disabled={s.composing} onClick={() => workspace.finishEdit(false)}>
                        取消
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="map-empty">
              <GitBranch size={36} />
              <h2>独立思维导图</h2>
              <p>
                从一个中心主题开始，组织自己的想法。
                <br />
                无需创建或绑定笔记。
              </p>
              <button
                type="button"
                className="primary-button"
                onClick={() => void runAsync(() => workspace.create(projectId))}
              >
                <Plus size={16} />
                新建未命名导图
              </button>
              <button type="button" onClick={() => void importFile()}>
                导入 .mosaicmap…
              </button>
              <button
                type="button"
                onClick={() =>
                  void runAsync(async () => {
                    let example = newDocument(projectId);
                    example.title = '项目规划示例';
                    example.topics[0]!.text = '项目规划';
                    for (const text of ['目标与范围', '设计与实现', '验证与交付']) {
                      example = applyCommand(example, { type: 'add', parentId: example.rootId });
                      example.topics.at(-1)!.text = text;
                    }
                    await workspace.create(projectId, example);
                  })
                }
              >
                使用项目规划示例（4 个主题）
              </button>
            </div>
          )}
        </div>
        {s?.view.inspector && d && (
          <aside className="map-inspector" aria-label="导图属性">
            <div className="map-inspector-heading">
              <span>{s.relationId ? '关系' : selected.length ? '主题' : '导图'}属性</span>
              <button
                type="button"
                className="icon-button"
                aria-label="关闭属性"
                onClick={() => workspace.view({ inspector: false })}
              >
                <X size={16} />
              </button>
            </div>
            <fieldset disabled={!!s.deletedAt || state.closing}>
              <Inspector key={s.sessionId} workspace={workspace} document={d} />
              <label>
                <input
                  type="checkbox"
                  checked={selected.length > 0 && selected.every((t) => t.locked)}
                  onChange={(e) =>
                    workspace.command({
                      type: 'lock',
                      ids: selected.map((t) => t.id),
                      locked: e.target.checked,
                      positions: canvas?.positions ?? [],
                    })
                  }
                  disabled={!selected.length}
                />
                锁定所选主题位置
              </label>
            </fieldset>
            <div className="map-inspector-footer">
              <button
                type="button"
                disabled={!s || s.composing}
                onClick={() => void runAsync(() => workspace.create(projectId, workspace.visible()!))}
              >
                <Copy size={14} />
                工作区副本
              </button>
              <button type="button" disabled={s.composing} onClick={() => void workspace.close()}>
                关闭导图
              </button>
            </div>
          </aside>
        )}
      </div>
      <footer className="map-status">
        <span role="status" data-map-save={s?.phase ?? 'none'}>
          {s ? phaseLabels[s.phase] : '独立导图 · 本机工作区'}
        </span>
        {d && (
          <>
            <span>
              {d.topics.length} 主题 · {d.relationships.length} 关系
            </span>
            <span>Tab 子主题 · Enter 同级 · F2 编辑</span>
            <div className="map-view-controls">
              <button type="button" aria-label="缩小导图" onClick={() => canvas?.zoom(-0.1)}>
                <Minus size={14} />
              </button>
              <span>{Math.round((s?.view.viewport.zoom ?? 1) * 100)}%</span>
              <button type="button" aria-label="放大导图" onClick={() => canvas?.zoom(0.1)}>
                <Plus size={14} />
              </button>
              <button type="button" title="适应全图" aria-label="适应全图" onClick={() => canvas?.fit()}>
                <Maximize2 size={14} />
              </button>
              <button type="button" title="定位中心主题" aria-label="定位中心主题" onClick={() => canvas?.center()}>
                <Circle size={14} />
              </button>
            </div>
          </>
        )}
        {layoutTime && (
          <span className="map-layout-time" title="最近一次布局总耗时与 Worker 耗时">
            {layoutTime}
          </span>
        )}
      </footer>
      {menu && (
        <div
          className="map-command-menu"
          style={{ left: menu.x, top: menu.y, maxHeight: `calc(100dvh - ${menu.y + 8}px)` }}
        >
          <CommandMenu
            entries={[
              ...entries,
              'separator',
              {
                id: 'new-map',
                label: '新建独立导图',
                canExecute: () => (s?.composing ? '请先完成候选输入' : true),
                execute: () => runAsync(() => workspace.create(projectId)),
              },
              {
                id: 'import-map',
                label: '导入 .mosaicmap…',
                canExecute: () => (s?.composing ? '请先完成候选输入' : true),
                execute: importFile,
              },
              {
                id: 'export-map',
                label: '导出 .mosaicmap…',
                canExecute: () => (s && !s.composing && !exporting ? true : '当前不可导出'),
                execute: startExport,
              },
              {
                id: 'save-map',
                label: '保存 / 核实原请求 · Ctrl+S',
                canExecute: () => (s && !s.composing ? true : '请先打开可操作导图'),
                execute: () => workspace.save(),
              },
              {
                id: 'copy-map',
                label: '创建工作区副本',
                canExecute: () => (s && !s.composing ? true : '请先打开可操作导图'),
                execute: () => runAsync(() => workspace.create(projectId, workspace.visible()!)),
              },
              {
                id: 'close-map',
                label: '关闭导图（保留数据）',
                canExecute: () => (s && !s.composing ? true : '请先打开可操作导图'),
                execute: () => workspace.close(),
              },
            ]}
            context={commandContext(noteStore, 'knowledge')}
            close={() => setMenu(null)}
            labelledBy=""
          />
        </div>
      )}
      {deleteTarget && (
        <WorkspaceDialog
          title={deleteTarget.promote ? '删除本主题、提升子主题？' : '删除选中分支？'}
          close={() => setDeleteTarget(null)}
        >
          <p>
            将删除 {deleteTarget.count} 个主题，并移除 {deleteTarget.relationships} 条受影响关系。
            {deleteTarget.promote ? '子主题将提升到原父主题。' : '分支的所有后代包含在数量中。'}可撤销完整恢复。
          </p>
          <div className="dialog-actions">
            <button type="button" data-autofocus onClick={() => setDeleteTarget(null)}>
              取消
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => {
                const target = deleteTarget,
                  current = workspace.get(target.mapId);
                if (current?.sessionId !== target.sessionId || current.version !== target.version) {
                  setError('删除目标已变化，请重新确认。');
                  setDeleteTarget(null);
                  return;
                }
                workspace.command({ type: 'delete', ids: target.ids, promote: target.promote }, null, target.mapId);
                workspace.select([]);
                setDeleteTarget(null);
              }}
            >
              确认删除 {deleteTarget.count} 个主题
            </button>
          </div>
        </WorkspaceDialog>
      )}
      {trashTarget && (
        <WorkspaceDialog title="导图移到回收站？" close={() => setTrashTarget(null)}>
          <p>将“{trashTarget.title}”移到回收站；可以恢复。关闭导图不会删除它。</p>
          <div className="dialog-actions">
            <button type="button" data-autofocus onClick={() => setTrashTarget(null)}>
              取消
            </button>
            <button
              type="button"
              className="danger"
              onClick={() =>
                void runAsync(async () => {
                  if (!(await workspace.recycle(trashTarget.id, trashTarget.revision)))
                    throw Error('导图状态已变化或保存未确认，请重新打开并核实。');
                  setTrashTarget(null);
                })
              }
            >
              移到回收站
            </button>
          </div>
        </WorkspaceDialog>
      )}
      {rename && (
        <WorkspaceDialog
          title="重命名独立导图"
          description="导图名称与中心主题文字分别保存。"
          close={() => setRename(null)}
        >
          <form
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() =>
              setTimeout(() => {
                composing.current = false;
              }, 0)
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229 || composing.current))
                e.preventDefault();
            }}
            onSubmit={(e) => {
              e.preventDefault();
              if (composing.current) return;
              if (workspace.command({ type: 'document', patch: { title: rename.text } }, null, rename.id))
                setRename(null);
            }}
          >
            <label>
              导图名称
              <input
                ref={nameRef}
                required
                maxLength={200}
                value={rename.text}
                onChange={(e) => setRename({ ...rename, text: e.target.value })}
              />
            </label>
            <div className="dialog-actions">
              <button type="button" onClick={() => setRename(null)}>
                取消
              </button>
              <button type="submit">保存名称</button>
            </div>
          </form>
        </WorkspaceDialog>
      )}
      {importing && (
        <WorkspaceDialog title="导入独立导图副本" close={() => setImporting(null)}>
          <p>
            源文件：{importing.name}
            <br />
            目标项目：{importing.projectName}
            <br />
            {importing.document.topics.length} 个主题 · {importing.document.relationships.length} 条关系
          </p>
          <p>版本 1 校验通过；创建独立副本，重新映射全部 ID。源文件保留，现有导图不会覆盖。</p>
          <div className="dialog-actions">
            <button type="button" data-autofocus onClick={() => setImporting(null)}>
              取消
            </button>
            <button
              type="button"
              onClick={() =>
                void runAsync(async () => {
                  await workspace.create(importing.projectId, importing.document);
                  setImporting(null);
                })
              }
            >
              确认导入副本
            </button>
          </div>
        </WorkspaceDialog>
      )}
      {exporting && (
        <WorkspaceDialog
          title="导出 .mosaicmap"
          close={() => {
            setError('导出任务仍待确认，请发布或取消暂存。');
          }}
        >
          <p role="status">{exporting.phase}</p>
          <p>{exporting.path ?? '快照已固定；后续编辑不会改变本次导出。'}</p>
          <div className="dialog-actions">
            <button
              type="button"
              data-autofocus
              onClick={() =>
                void runAsync(async () => {
                  await invoke('mindmap_finish_export', { id: exporting.id, publish: false });
                  setExporting(null);
                })
              }
            >
              取消并清理暂存
            </button>
            {exporting.path ? (
              <button
                type="button"
                onClick={() =>
                  void runAsync(async () => {
                    await invoke('mindmap_finish_export', { id: exporting.id, publish: true });
                    setExporting(null);
                    setNotice('导图已导出，包含开始时可见草稿、备注、关系和样式。');
                  })
                }
              >
                确认发布新文件
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  void runAsync(async () => {
                    const r = await invoke<{ path: string } | null>('mindmap_stage_export', {
                      id: exporting.id,
                      exchange: exporting.exchange,
                    });
                    if (r) setExporting({ ...exporting, path: r.path, phase: '完整校验通过，等待发布' });
                    else setExporting(null);
                  })
                }
              >
                用原快照核实并重试
              </button>
            )}
          </div>
        </WorkspaceDialog>
      )}
    </section>
  );
}
