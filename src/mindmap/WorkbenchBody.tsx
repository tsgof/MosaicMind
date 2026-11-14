import { VectorBox } from '../ui/VectorBox';
import { VectorDocument } from '../ui/VectorDocument';
import { VectorField } from '../ui/VectorField';
import { VectorToggle } from '../ui/VectorToggle';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { Copy, GitBranch, Plus, Search, Trash2, X } from 'lucide-react';
import { Canvas } from './Canvas';
import { Inspector } from './Inspector';
import { MapSearch } from './MapSearch';
import { Outline } from './Outline';
import { applyCommand, newDocument } from './domain';
import { protectedKey } from './keyboard';
import './mindmap.css';
import type { WorkbenchModel } from './workbenchModel';
import { phaseLabels } from './workbenchTypes';
export function WorkbenchBody({ model }: { model: WorkbenchModel }) {
  const {
    workspace,
    projectId,
    projectName,
    mapSearch,
    state,
    s,
    d,
    query,
    setQuery,
    trash,
    setTrash,
    recent,
    setRecent,
    offset,
    setOffset,
    list,
    loading,
    listError,
    folded,
    relationSource,
    setRelationSource,
    setTrashTarget,
    error,
    setError,
    notice,
    setNotice,
    setMenu,
    clipboardBusy,
    canvas,
    compositionEpoch,
    busy,
    searchRef,
    menuReturnRef,
    setControls,
    onLayout,
    runAsync,
    selected,
    selectTopic,
    importFile,
    finishOutlineEdit,
  } = model;
  return (
    <>
      <VectorCopy as="div" className="map-body" data-list={!folded} data-inspector={!!s?.view.inspector}>
        {!folded && (
          <aside className="map-library" aria-label="项目导图列表">
            <div className="map-library-heading">
              <VectorCopy as="span">独立导图</VectorCopy>
              <VectorButton
                type="button"
                className="icon-button"
                aria-label="新建独立导图"
                disabled={busy.current || !!s?.composing}
                onClick={() => void runAsync(() => workspace.create(projectId))}
              >
                <Plus size={17} />
              </VectorButton>
            </div>
            <VectorCopy as="p" className="map-project-name" title={projectName}>
              {projectName}
            </VectorCopy>
            <VectorBox as="label" className="search-field">
              <Search size={14} />
              <VectorField
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="搜索导图"
                placeholder="搜索导图名称…"
              />
            </VectorBox>
            <div className="map-library-tabs">
              <VectorButton
                type="button"
                className={!trash && !recent ? 'active' : ''}
                onClick={() => {
                  setTrash(false);
                  setRecent(false);
                }}
              >
                全部
              </VectorButton>
              <VectorButton
                type="button"
                className={recent ? 'active' : ''}
                onClick={() => {
                  setTrash(false);
                  setRecent(true);
                }}
              >
                最近
              </VectorButton>
              <VectorButton
                type="button"
                className={trash ? 'active' : ''}
                onClick={() => {
                  setTrash(true);
                  setRecent(false);
                }}
              >
                <Trash2 size={13} />
                回收站
              </VectorButton>
            </div>
            {recent && (
              <VectorButton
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
              </VectorButton>
            )}
            {loading && (
              <VectorCopy as="p" role="status">
                读取列表…
              </VectorCopy>
            )}
            {listError && (
              <VectorCopy as="p" role="alert">
                {listError}
              </VectorCopy>
            )}
            <VectorCopy as="div" className="map-library-items">
              {list.items.map((item) => (
                <VectorCopy
                  as="div"
                  key={item.id}
                  className={`map-library-row ${state.activeId === item.id ? 'active' : ''}`}
                >
                  <VectorButton type="button" onClick={() => void workspace.open(item.id)}>
                    <GitBranch size={15} />
                    <span>
                      <strong>{item.title}</strong>
                      <small>
                        {new Date(item.updatedAt).toLocaleDateString('zh-CN')} · v{item.revision}
                        {state.sessions[item.id]?.phase !== 'saved' && state.sessions[item.id] ? ' · 有草稿' : ''}
                      </small>
                    </span>
                  </VectorButton>
                  {trash ? (
                    <VectorButton
                      type="button"
                      className="map-small-action"
                      onClick={() => void runAsync(() => workspace.recycle(item.id, item.revision, true))}
                    >
                      恢复
                    </VectorButton>
                  ) : (
                    <VectorButton
                      type="button"
                      className="icon-button map-row-trash"
                      title={`删除 ${item.title}`}
                      aria-label={`删除导图 ${item.title}`}
                      onClick={() => setTrashTarget(structuredClone(item))}
                    >
                      <Trash2 size={13} />
                    </VectorButton>
                  )}
                </VectorCopy>
              ))}
            </VectorCopy>
            {!loading && !list.items.length && (
              <VectorCopy as="p" className="muted-copy">
                {trash ? '回收站为空' : '当前范围暂无导图'}
              </VectorCopy>
            )}
            <div className="map-pagination">
              <VectorButton
                type="button"
                disabled={offset === 0 || loading}
                onClick={() => setOffset((n) => Math.max(0, n - 40))}
              >
                上一页
              </VectorButton>
              <VectorCopy as="span">{offset / 40 + 1}</VectorCopy>
              <VectorButton type="button" disabled={!list.more || loading} onClick={() => setOffset((n) => n + 40)}>
                下一页
              </VectorButton>
            </div>
          </aside>
        )}
        <VectorCopy as="div" className="map-stage">
          {mapSearch.open && s?.sessionId === mapSearch.sessionId && (
            <MapSearch key={s.sessionId} workspace={workspace} />
          )}
          {clipboardBusy && (
            <VectorCopy as="div" className="map-message" role="status">
              {clipboardBusy}
            </VectorCopy>
          )}
          {(error || state.error || s?.error) && (
            <VectorCopy as="div" className="map-message" role="alert">
              {error || state.error || s?.error}
              <VectorButton
                type="button"
                aria-label="关闭导图错误提示"
                onClick={() => {
                  setError('');
                  workspace.store.setState({ error: null });
                }}
              >
                ×
              </VectorButton>
            </VectorCopy>
          )}
          {notice && (
            <VectorCopy as="div" className="map-message map-notice" role="status">
              {notice}
              <VectorButton type="button" aria-label="关闭导图操作提示" onClick={() => setNotice('')}>
                ×
              </VectorButton>
            </VectorCopy>
          )}
          {state.recovered.length > 0 && (
            <VectorCopy as="div" className="map-recovery-list" role="status">
              {state.recovered.length} 张导图有待处理恢复草稿。
              {state.recovered.map((id) => (
                <VectorButton type="button" key={id} onClick={() => void workspace.open(id)}>
                  {state.sessions[id]?.document.title}
                </VectorButton>
              ))}
            </VectorCopy>
          )}
          {s && ['unknown', 'conflict', 'recoveryHold', 'error'].includes(s.phase) && (
            <VectorCopy as="div" className="map-save-warning" role="status">
              <VectorCopy as="span">{phaseLabels[s.phase]}</VectorCopy>
              {s.phase === 'unknown' || s.phase === 'error' ? (
                <VectorButton type="button" onClick={() => void workspace.save()}>
                  核实并重试原请求
                </VectorButton>
              ) : (
                <>
                  <VectorButton
                    type="button"
                    disabled={s.phase === 'conflict'}
                    onClick={() => void runAsync(() => workspace.recover(d!.id, false))}
                  >
                    核实并恢复原图
                  </VectorButton>
                  <VectorButton type="button" onClick={() => void runAsync(() => workspace.recover(d!.id, true))}>
                    恢复为安全副本
                  </VectorButton>
                  <details>
                    <VectorCopy as="summary">查看基线 / 当前草稿差异</VectorCopy>
                    <VectorCopy as="p">
                      原基线 revision {s.revision} · 基线 {s.baseline.topics.length} 主题 /{' '}
                      {s.baseline.relationships.length} 关系 · 草稿 {d!.topics.length} 主题 / {d!.relationships.length}{' '}
                      关系
                    </VectorCopy>
                    <VectorDocument>{JSON.stringify({ baseline: s.baseline, draft: workspace.visible() }, null, 2)}</VectorDocument>
                  </details>
                </>
              )}
            </VectorCopy>
          )}
          {relationSource && (
            <VectorCopy as="div" className="map-mode-banner">
              从“{d?.topics.find((t) => t.id === relationSource)?.text}”建立关系，请选择终点。
              <VectorButton type="button" onClick={() => setRelationSource(null)}>
                取消（Esc）
              </VectorButton>
            </VectorCopy>
          )}
          {s?.deletedAt && (
            <VectorCopy as="div" className="map-mode-banner">
              回收站导图，只读。
              <VectorButton
                type="button"
                onClick={() => void runAsync(() => workspace.recycle(d!.id, s.revision, true))}
              >
                恢复导图
              </VectorButton>
            </VectorCopy>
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
                  context={(x, y) => {
                    menuReturnRef.current = document.querySelector('.map-canvas');
                    setMenu({ x: Math.min(x, innerWidth - 300), y: Math.min(y, innerHeight - 150) });
                  }}
                  controls={setControls}
                  onLayout={onLayout}
                />
              </div>
              {s.view.outline && (
                <VectorCopy as="div" className="map-content" data-map-keys tabIndex={0}>
                  <Outline document={d} workspace={workspace} />
                  {s.edit && (
                    <div className="map-outline-editor">
                      <VectorCopy as="label">
                        编辑主题文字
                        <VectorField
                          autoFocus
                          aria-label="编辑主题文字"
                          key={s.edit.topicId}
                          value={s.edit.text}
                          maxLength={4096}
                          onChange={(e) => workspace.input(e.target.value)}
                          onCompositionStart={() => workspace.composition(true)}
                          onCompositionEnd={() => {
                            const epoch = compositionEpoch.current;
                            setTimeout(() => {
                              if (
                                compositionEpoch.current === epoch &&
                                workspace.get()?.sessionId === s.sessionId &&
                                workspace.get()?.edit?.topicId === s.edit?.topicId
                              )
                                workspace.composition(false);
                            }, 0);
                          }}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.repeat && e.key === 'Enter' && !s.composing && !e.nativeEvent.isComposing)
                              e.preventDefault();
                            if (protectedKey({ ...e, isComposing: e.nativeEvent.isComposing }, s.composing)) return;
                            if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
                              e.preventDefault();
                              workspace.addRelative('sibling', true);
                            }
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              finishOutlineEdit(false);
                            }
                          }}
                        />
                      </VectorCopy>
                      <VectorButton type="button" disabled={s.composing} onClick={() => finishOutlineEdit(true)}>
                        确认
                      </VectorButton>
                      <VectorButton type="button" disabled={s.composing} onClick={() => finishOutlineEdit(false)}>
                        取消
                      </VectorButton>
                    </div>
                  )}
                </VectorCopy>
              )}
            </>
          ) : (
            <div className="map-empty">
              <GitBranch size={36} />
              <VectorCopy as="h2">独立思维导图</VectorCopy>
              <VectorCopy as="p">
                从一个中心主题开始，组织自己的想法。
                <br />
                无需创建或绑定笔记。
              </VectorCopy>
              <VectorButton
                type="button"
                className="primary-button"
                onClick={() => void runAsync(() => workspace.create(projectId))}
              >
                <Plus size={16} />
                新建未命名导图
              </VectorButton>
              <VectorButton type="button" onClick={() => void importFile()}>
                导入 .mosaicmap…
              </VectorButton>
              <VectorButton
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
              </VectorButton>
            </div>
          )}
        </VectorCopy>
        {s?.view.inspector && d && (
          <aside className="map-inspector" aria-label="导图属性">
            <div className="map-inspector-heading">
              <VectorCopy as="span">{s.relationId ? '关系' : selected.length ? '主题' : '导图'}属性</VectorCopy>
              <VectorButton
                type="button"
                className="icon-button"
                aria-label="关闭属性"
                onClick={() => workspace.view({ inspector: false })}
              >
                <X size={16} />
              </VectorButton>
            </div>
            <fieldset disabled={!!s.deletedAt || state.closing}>
              <Inspector key={s.sessionId} workspace={workspace} document={d} />
              <VectorCopy as="label">
                <VectorToggle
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
              </VectorCopy>
            </fieldset>
            <div className="map-inspector-footer">
              <VectorButton
                type="button"
                disabled={!s || s.composing}
                onClick={() => void runAsync(() => workspace.create(projectId, workspace.visible()!))}
              >
                <Copy size={14} />
                工作区副本
              </VectorButton>
              <VectorButton type="button" disabled={s.composing} onClick={() => void workspace.close()}>
                关闭导图
              </VectorButton>
            </div>
          </aside>
        )}
      </VectorCopy>
    </>
  );
}
