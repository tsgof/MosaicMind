import { VectorDocument } from '../ui/VectorDocument';
import { VectorField } from '../ui/VectorField';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { invoke } from '@tauri-apps/api/core';
import { CommandMenu } from '../workbench/CommandMenu';
import { WorkspaceDialog } from '../workbench/WorkspaceDialog';
import { commandContext } from '../workbench/commands';
import './mindmap.css';
import { branchPreview } from './outlineText';
import type { WorkbenchModel } from './workbenchModel';
export function WorkbenchDialogs({ model }: { model: WorkbenchModel }) {
  const {
    workspace,
    noteStore,
    projectId,
    s,
    deleteTarget,
    setDeleteTarget,
    trashTarget,
    setTrashTarget,
    rename,
    setRename,
    importing,
    setImporting,
    exporting,
    setExporting,
    error,
    setError,
    setNotice,
    menu,
    setMenu,
    shortcutHelp,
    setShortcutHelp,
    pastePreview,
    setPastePreview,
    composing,
    nameRef,
    menuReturnRef,
    runAsync,
    toggleStructureMode,
    entries,
    importFile,
    focusSurface,
    startExport,
  } = model;
  return (
    <>
      {menu && (
        <div
          id="map-command-popup"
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
                id: 'structure-mode',
                label: s?.operationMode ? '退出结构编辑模式' : '进入结构编辑模式（Tab 建主题）',
                canExecute: () => (s && !s.composing ? true : '请先打开可操作导图'),
                execute: toggleStructureMode,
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
            close={(restore = true) => {
              setMenu(null);
              if (restore)
                requestAnimationFrame(() => {
                  if (document.querySelector('dialog[open]')) return;
                  if (workspace.get()?.edit) focusSurface();
                  else if (menuReturnRef.current?.isConnected) menuReturnRef.current.focus({ preventScroll: true });
                  else focusSurface();
                });
            }}
            labelledBy="map-more-actions"
          />
        </div>
      )}
      {pastePreview && (
        <WorkspaceDialog
          title={pastePreview.kind === 'crossCopy' ? '跨图剪切将作为复制' : '从缩进文本生成主题树'}
          close={() => setPastePreview(null)}
        >
          <VectorCopy as="p">
            将 {pastePreview.branch.topics.length} 个主题、{pastePreview.branch.roots.length} 个根分支追加到“
            {pastePreview.snapshot.topics.find((t) => t.id === pastePreview.parentId)?.text || '空主题'}
            ”。确认前不修改导图；确认后在目标图一次撤销。
          </VectorCopy>
          {pastePreview.kind === 'crossCopy' ? (
            <VectorCopy as="p">
              源图保留完整分支，不自动删除，无需在源图撤销。目标粘贴或保存失败时源图仍可用；目标图未确认保存的草稿继续由原恢复协议保护。
            </VectorCopy>
          ) : (
            <VectorCopy as="p">
              每级 1 个 Tab 或 2 个空格；整份文本不能混用两者，首行须为第 0 级，不能跳级。空行忽略（本次{' '}
              {pastePreview.blankLines} 行）。最多 256 KiB、1000 主题、32 层。
            </VectorCopy>
          )}
          {pastePreview.branch.omittedRelationships > 0 && (
            <VectorCopy as="p">
              {pastePreview.branch.omittedRelationships} 条跨分支关系无法复制；内部关系与样式保留。
            </VectorCopy>
          )}
          <details>
            <VectorCopy as="summary">多行主题与格式规则</VectorCopy>
            <VectorCopy as="p">
              普通文本每个非空行是一个主题；以双引号开头时须为 JSON 字符串，使用 \n、\t 和 \\ 表示主题内换行、Tab
              和反斜线。Markdown 列表符号按普通文字处理，不自动解析 Markdown。
            </VectorCopy>
          </details>
          <VectorDocument className="map-clipboard-preview">{branchPreview(pastePreview.branch)}</VectorDocument>
          {(pastePreview.branch.topics.length > 80 || pastePreview.branch.topics.some((t) => t.text.length > 200)) && (
            <VectorCopy as="p">
              预览最多显示前 80 个主题、每主题前 200 字符；确认会导入全部 {pastePreview.branch.topics.length} 个。
            </VectorCopy>
          )}
          {error && (
            <VectorCopy as="p" role="alert">
              {error}
            </VectorCopy>
          )}
          <div className="dialog-actions">
            <VectorButton type="button" data-autofocus onClick={() => setPastePreview(null)}>
              取消
            </VectorButton>
            <VectorButton
              type="button"
              onClick={() => {
                try {
                  if (composing.current) return;
                  pastePreview.commit(workspace);
                  setPastePreview(null);
                  setNotice(
                    pastePreview.kind === 'crossCopy'
                      ? '已跨图复制，源分支保留；仅目标图新增一个撤销单元。'
                      : '已从系统文本生成主题树，可在当前图一次撤销。',
                  );
                } catch (e) {
                  setError(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              确认粘贴 {pastePreview.branch.topics.length} 个主题
            </VectorButton>
          </div>
        </WorkspaceDialog>
      )}
      {shortcutHelp && (
        <WorkspaceDialog title="导图与大纲快捷键" close={() => setShortcutHelp(false)}>
          <VectorCopy as="p">仅在画布或大纲主体获得焦点时生效；文本、按钮、菜单、对话框和中文候选输入优先。</VectorCopy>
          <dl className="map-shortcut-list">
            {[
              [
                '方向键',
                '画布：左右按实际位置选择父/子；上下选择同侧同级。中心上下停留，自由根之间可上下导航。折叠分支不进入隐藏后代，可用菜单展开。',
              ],
              [
                '大纲方向键',
                '上下按可见行；右键先展开再进入子级；左键先折叠再返回父级；Home/End 到首尾。方向键折叠仅影响会话视图，不产生内容修订，下次内容修改后恢复文档折叠状态。',
              ],
              [
                '无选中 / 多选',
                '无选中先定位中心；多选从当前树顺序的首个可见选中项导航并收为单选。结构操作支持连续同级顶层分支；其他组合禁用。',
              ],
              ['Insert / Enter / F2', '新增子主题 / 新增同级 / 编辑主题'],
              ['Alt+Shift+← / →', '升级到父主题后面 / 降级为前一同级的子主题；中心和一级主题不可升级'],
              ['Alt+Shift+↑ / ↓', '同级上移 / 下移（结构顺序，左右分支均相同）'],
              [
                'Ctrl+C / X / V',
                '复制缩进文本 / 标记剪切 / 读取系统剪贴板粘贴；外部文本先预览，剪切同图移动、跨图确认复制。菜单可复制 Markdown 或显式使用应用内缓存',
              ],
              ['Ctrl+Z / Ctrl+Shift+Z（或 Ctrl+Y）', '撤销 / 重做；每次结构操作或剪切粘贴只占一次撤销'],
              ['Tab / Shift+Tab', '向后 / 向前移动焦点，退出画布、大纲或主题输入；不新增主题'],
              [
                '结构编辑模式（底栏开关）',
                '开启后 Tab 新增子主题、Shift+Tab 升级（大纲中为降级 / 升级），主题输入中 Tab 新增子主题；Esc 退出模式。Tab 焦点模式（Ctrl+M）开启时 Tab 始终只移动焦点',
              ],
              ['Ctrl+S / N / O / W', '保存 / 新建 / 查找导图 / 关闭导图'],
              ['Delete / Esc / F1', '删除确认 / 取消关系操作 / 打开本帮助'],
            ].map(([key, text]) => (
              <div key={key}>
                <VectorCopy as="dt">
                  <kbd>{key}</kbd>
                </VectorCopy>
                <VectorCopy as="dd">{text}</VectorCopy>
              </div>
            ))}
          </dl>
          <VectorButton type="button" data-autofocus onClick={() => setShortcutHelp(false)}>
            关闭帮助
          </VectorButton>
        </WorkspaceDialog>
      )}
      {deleteTarget && (
        <WorkspaceDialog
          title={deleteTarget.promote ? '删除本主题、提升子主题？' : '删除选中分支？'}
          close={() => setDeleteTarget(null)}
        >
          <VectorCopy as="p">
            将删除 {deleteTarget.count} 个主题，并移除 {deleteTarget.relationships} 条受影响关系。
            {deleteTarget.promote ? '子主题将提升到原父主题。' : '分支的所有后代包含在数量中。'}可撤销完整恢复。
          </VectorCopy>
          <div className="dialog-actions">
            <VectorButton type="button" data-autofocus onClick={() => setDeleteTarget(null)}>
              取消
            </VectorButton>
            <VectorButton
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
            </VectorButton>
          </div>
        </WorkspaceDialog>
      )}
      {trashTarget && (
        <WorkspaceDialog title="导图移到回收站？" close={() => setTrashTarget(null)}>
          <VectorCopy as="p">将“{trashTarget.title}”移到回收站；可以恢复。关闭导图不会删除它。</VectorCopy>
          <div className="dialog-actions">
            <VectorButton type="button" data-autofocus onClick={() => setTrashTarget(null)}>
              取消
            </VectorButton>
            <VectorButton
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
            </VectorButton>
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
            <VectorCopy as="label">
              导图名称
              <VectorField
                ref={nameRef}
                required
                maxLength={200}
                value={rename.text}
                onChange={(e) => setRename({ ...rename, text: e.target.value })}
              />
            </VectorCopy>
            <div className="dialog-actions">
              <VectorButton type="button" onClick={() => setRename(null)}>
                取消
              </VectorButton>
              <VectorButton type="submit">保存名称</VectorButton>
            </div>
          </form>
        </WorkspaceDialog>
      )}
      {importing && (
        <WorkspaceDialog title="导入独立导图副本" close={() => setImporting(null)}>
          <VectorCopy as="p">
            源文件：{importing.name}
            <br />
            目标项目：{importing.projectName}
            <br />
            {importing.document.topics.length} 个主题 · {importing.document.relationships.length} 条关系
          </VectorCopy>
          <VectorCopy as="p">版本 1 校验通过；创建独立副本，重新映射全部 ID。源文件保留，现有导图不会覆盖。</VectorCopy>
          <div className="dialog-actions">
            <VectorButton type="button" data-autofocus onClick={() => setImporting(null)}>
              取消
            </VectorButton>
            <VectorButton
              type="button"
              onClick={() =>
                void runAsync(async () => {
                  await workspace.create(importing.projectId, importing.document);
                  setImporting(null);
                })
              }
            >
              确认导入副本
            </VectorButton>
          </div>
        </WorkspaceDialog>
      )}
      {exporting && (
        <WorkspaceDialog
          title={`导出 .${exporting.format}`}
          close={() => {
            setError('导出任务仍待确认，请发布或取消暂存。');
          }}
        >
          <VectorCopy as="p" role="status">
            {exporting.phase}
          </VectorCopy>
          <VectorCopy as="p">{exporting.path ?? '快照已固定；后续编辑不会改变本次导出。'}</VectorCopy>
          {exporting.summary && <VectorCopy as="p">{exporting.summary}</VectorCopy>}
          {exporting.warnings.map((w) => (
            <VectorCopy as="p" key={w} role="alert">
              {w}
            </VectorCopy>
          ))}
          {exporting.previews.length > 0 && (
            <VectorCopy as="div" className="map-export-previews" aria-label="真实导出预览">
              {exporting.previews.map((src, i) => (
                <img key={i} src={src} alt={`第 ${i + 1} 页真实导出预览`} />
              ))}
            </VectorCopy>
          )}
          {exporting.format !== 'mosaicmap' && (
            <VectorCopy as="p">
              文件使用已确认的范围与预览结果；重试不会重新生成，也不包含后续编辑。打印请用系统 PDF 阅读器。
            </VectorCopy>
          )}
          <VectorCopy as="div" className="dialog-actions">
            <VectorButton
              type="button"
              data-autofocus
              disabled={exporting.phase.includes('生成导出')}
              onClick={() =>
                void runAsync(async () => {
                  await invoke('mindmap_finish_export', { id: exporting.id, publish: false });
                  setExporting(null);
                })
              }
            >
              取消并清理暂存
            </VectorButton>
            {exporting.path ? (
              <VectorButton
                type="button"
                onClick={() =>
                  void runAsync(async () => {
                    await invoke('mindmap_finish_export', { id: exporting.id, publish: true });
                    setExporting(null);
                    setNotice(`导图已导出为 ${exporting.format.toUpperCase()}，使用开始导出时的固定快照。`);
                  })
                }
              >
                确认发布新文件
              </VectorButton>
            ) : (
              <VectorButton
                type="button"
                disabled={exporting.phase.includes('生成导出')}
                onClick={() =>
                  void runAsync(async () => {
                    const r = await invoke<{ path: string } | null>('mindmap_stage_export', {
                      id: exporting.id,
                      exchange: exporting.exchange,
                      artifact: exporting.artifact,
                    });
                    if (r) setExporting({ ...exporting, path: r.path, phase: '完整校验通过，等待发布' });
                    else setExporting(null);
                  })
                }
              >
                用原快照核实并重试
              </VectorButton>
            )}
          </VectorCopy>
        </WorkspaceDialog>
      )}
    </>
  );
}
