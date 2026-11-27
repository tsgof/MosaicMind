import { VectorDocument } from '../ui/VectorDocument';
import { VectorTextarea } from '../ui/VectorTextarea';
import { VectorField } from '../ui/VectorField';
import { VectorSelect } from '../ui/VectorSelect';
import { VectorToggle } from '../ui/VectorToggle';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { useState } from 'react';
import { useStore } from 'zustand';
import { WorkspaceDialog } from '../workbench/WorkspaceDialog';
import type { Connections } from './connections';
import type { Action } from './contracts';

export function ConnectionsPanel({ connections, projectId, close }: { connections: Connections; projectId: string | null | undefined; close(): void }) {
  const s = useStore(connections.store);
  const [editable, setEditable] = useState(false), [draft, setDraft] = useState(false);
  const [fileAccess, setFileAccess] = useState(false);
  const [backdropAccess, setBackdropAccess] = useState(false);
  const [textAppearanceAccess, setTextAppearanceAccess] = useState(false);
  const [codeAppearanceAccess, setCodeAppearanceAccess] = useState(false);
  const [boardAccess, setBoardAccess] = useState(false);
  const [boardDelete, setBoardDelete] = useState(false);
  const [boardFiles, setBoardFiles] = useState(false);
  const [boardObjects, setBoardObjects] = useState('');
  const [boardRefresh, refreshBoards] = useState(0);
  const [boardResult, setBoardResult] = useState('');
  const [mapAccess, setMapAccess] = useState(false);
  const [principalLabel, setPrincipalLabel] = useState('');
  const [mapObjects, setMapObjects] = useState('');
  const [copyError, setCopyError] = useState('');
  const [principalId, setPrincipal] = useState(''), [objects, setObjects] = useState('');
  const [restricted, setRestricted] = useState(false), [selectedActions, setSelectedActions] = useState<Action[]>(['read']);
  return <WorkspaceDialog title="AI 与外部连接" description="实验阶段：Markdown 与独立导图 MCP。仅连接已运行实例；所有授权随断连或退出失效。" close={close}>
    <VectorCopy as="p" role="status">{s.enabled ? '本地 named pipe 已启用' : '本地连接已关闭'}</VectorCopy>
    <VectorButton type="button" onClick={() => void (s.enabled ? connections.disable() : connections.enable())}>{s.enabled ? '停止连接并撤销授权' : '启用本地 MCP 连接'}</VectorButton>
    {!s.enabled && s.config && <VectorButton type="button" onClick={() => void connections.disable()}>重试停止未核实的连接</VectorButton>}
    <VectorCopy as="p">外部客户端取得正文后，可能发送给其模型服务。本应用无法核实其后续处理。显示的 PID 来自本机管道，不证明模型或厂商身份。请先在宿主启动连接，再核对并授权。</VectorCopy>
    {s.config && <><VectorCopy as="label">通用 stdio 配置（本次实例有效）<VectorTextarea readOnly rows={5} value={JSON.stringify({ command: s.config.command, args: s.config.args }, null, 2)} /></VectorCopy>
      <VectorButton type="button" onClick={() => { void navigator.clipboard.writeText(JSON.stringify({ command: s.config!.command, args: s.config!.args }, null, 2)).then(() => setCopyError('配置已复制'), () => setCopyError('复制失败，可手动选择配置文本')); }}>复制接入配置</VectorButton><VectorCopy as="p" role="status">{copyError}</VectorCopy></>}
    {s.config && <VectorCopy as="label">Codex config.toml（仅手动复制；本次实例有效）<VectorTextarea readOnly rows={5} value={`[mcp_servers.mosaicmind]\ncommand = ${JSON.stringify(s.config.command)}\nargs = ${JSON.stringify(s.config.args)}\n`} /></VectorCopy>}
    <fieldset><VectorCopy as="legend">下一次授权范围：当前项目</VectorCopy>
      <VectorCopy as="p">{projectId === undefined ? '尚未选择明确项目，不能授权' : projectId === null ? '未归属项目的笔记' : `项目 ID：${projectId}`}</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={editable} onChange={e => setEditable(e.target.checked)} />可创建、打开、局部编辑和保存</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={draft} onChange={e => setDraft(e.target.checked)} />允许读取当前未保存草稿（独立授权）</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={mapAccess} onChange={e => setMapAccess(e.target.checked)} />独立授权思维导图（使用上方读写、草稿及动作选择）</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={boardAccess} onChange={e => setBoardAccess(e.target.checked)} />独立授权图示白板（不继承笔记或导图许可）</VectorCopy>
      {boardAccess && <><VectorCopy as="label"><VectorToggle type="checkbox" checked={boardDelete} onChange={e => setBoardDelete(e.target.checked)} />允许请求白板删除（每次仍须确认）</VectorCopy><VectorCopy as="label"><VectorToggle type="checkbox" checked={boardFiles} onChange={e => setBoardFiles(e.target.checked)} />允许请求白板导入导出（每次仍须确认并选择文件）</VectorCopy></>}
      {boardAccess && restricted && <VectorCopy as="label">白板 ID（逗号分隔）<VectorField value={boardObjects} onChange={e => setBoardObjects(e.target.value)} /></VectorCopy>}
      {mapAccess && restricted && <VectorCopy as="label">导图 ID（逗号分隔；留空不授权任何导图）<VectorField value={mapObjects} onChange={e => setMapObjects(e.target.value)} /></VectorCopy>}
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={fileAccess} onChange={e => setFileAccess(e.target.checked)} />独立允许请求源文件导出（每个任务仍须在本窗口确认并选择新目标）</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={backdropAccess} onChange={e => setBackdropAccess(e.target.checked)} />独立允许读取和修改本窗口 Markdown 背景与阅读增强模式、参数（局部背景模糊／底板／字形柔光；不含图片数据、名称或文件读取）</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={textAppearanceAccess} onChange={e => setTextAppearanceAccess(e.target.checked)} />独立允许读取和修改 Markdown 默认正文颜色</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={codeAppearanceAccess} onChange={e => setCodeAppearanceAccess(e.target.checked)} />独立允许读取和修改 Markdown 代码主题与换行</VectorCopy>
      <VectorCopy as="label">新主体显示名称<VectorField maxLength={100} value={principalLabel} onChange={e => setPrincipalLabel(e.target.value)} /></VectorCopy>
      <VectorCopy as="label">恢复主体<VectorSelect value={principalId} onChange={e => setPrincipal(e.target.value)}><option value="">新主体（不继承原任务）</option>{s.principals.map(p => { const profile = s.profiles.find(v => v.principalId === p); return <option key={p} value={p}>{profile?.label ?? '恢复主体'} · 建立 {profile?.createdAt ? new Date(profile.createdAt).toLocaleString() : '旧记录未知'} · 最近授权 {profile?.lastUsedAt ? new Date(profile.lastUsedAt).toLocaleString() : '未知'} · {p}</option>; })}</VectorSelect></VectorCopy>
      <VectorCopy as="p">选择原主体只允许在本次明确范围内核实或继续原任务；不恢复旧批准。连接名称、PID 和 operationId 均不能继承授权。</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={restricted} onChange={e => setRestricted(e.target.checked)} />按对象和动作收窄</VectorCopy>
      {restricted && <><VectorCopy as="label">笔记 ID（逗号分隔；留空不授权任何对象）<VectorField value={objects} onChange={e => setObjects(e.target.value)} /></VectorCopy>
        {(['read', 'draft_read', 'navigate', 'edit', 'save', 'export'] as const).map(a => <VectorCopy as="label" key={a}><VectorToggle type="checkbox" checked={selectedActions.includes(a)} onChange={e => setSelectedActions(v => e.target.checked ? [...v, a] : v.filter(x => x !== a))} />{({ read: '读取已保存内容和任务', draft_read: '读取未保存草稿', navigate: '打开', edit: '局部编辑与取消原任务', save: '持久保存', export: '请求源文件导出（仍须逐任务确认）' })[a]}</VectorCopy>)}
      </>}
    </fieldset>
    <VectorCopy as="h3">客户端连接</VectorCopy>
    {!s.clients.some(c => c.connected) && <VectorCopy as="p" role="status">当前没有在线客户端。</VectorCopy>}
    <ul>{s.clients.map(c => <VectorCopy as="li" key={c.id}>PID {c.pid} · {c.connected ? c.grant ? `已授权 · 主体 ${c.grant.principalId}` : '等待用户授权' : '已断开'}
      {c.disconnectReason && <VectorCopy as="p" role="status">{c.disconnectReason}</VectorCopy>}
      <VectorCopy as="p">原生核验 EXE：{c.identity?.exe ?? '不可获取'} · 启动时间：{c.identity?.startTime != null ? new Date(c.identity.startTime).toLocaleString() : '不可获取'} · 签名：未核验。上述进程是本地 bridge，不证明宿主或厂商身份；客户端自报名称不作为身份依据。</VectorCopy>
      {c.connected && <><VectorButton type="button" disabled={!s.enabled || projectId === undefined} onClick={() => { if (projectId !== undefined) connections.grant(c.id, projectId, editable, draft, { principalId, principalLabel, ...(boardAccess ? { whiteboards: { objects: restricted ? boardObjects.split(',').map(s => s.trim()).filter(Boolean) : 'all' as const, actions: ['read' as const, ...(editable ? ['create', 'edit', 'save'] as const : []), ...(draft ? ['draft_read'] as const : []), ...(boardDelete ? ['delete'] as const : []), ...(boardFiles ? ['import', 'export'] as const : [])] } } : {}), backdrop: backdropAccess, textAppearance: textAppearanceAccess, codeAppearance: codeAppearanceAccess, ...(mapAccess ? { mindmaps: { objects: restricted ? mapObjects.split(',').map(s => s.trim()).filter(Boolean) : 'all', actions: restricted ? selectedActions : ['read', ...(fileAccess ? ['export'] as const : []), ...(editable ? ['navigate', 'create', 'edit', 'save'] as const : []), ...(draft ? ['draft_read'] as const : [])] } } : {}), objects: restricted ? objects.split(',').map(s => s.trim()).filter(Boolean) : 'all', actions: restricted ? selectedActions : ['read', ...(fileAccess ? ['export'] as const : []), ...(editable ? ['navigate', 'create', 'edit', 'save'] as const : []), ...(draft ? ['draft_read'] as const : [])] }); }}>授权此连接</VectorButton>
        <VectorButton type="button" disabled={!c.grant} onClick={() => void connections.observe(c.id)}>查询原任务</VectorButton>
        {c.grant && s.taskCursors[c.id] && <VectorButton type="button" onClick={() => void connections.observe(c.id, true)}>加载更多原任务</VectorButton>}
        <VectorButton type="button" disabled={!c.grant || s.maintaining} onClick={() => void connections.capacity(c.id)}>查询操作容量</VectorButton>
        <VectorButton type="button" disabled={!c.grant || s.maintaining} onClick={() => void connections.capacity(c.id, true)}>维护当前主体终态（每批50）</VectorButton>
        <VectorButton type="button" disabled={!c.grant} onClick={() => connections.revoke(c.id)}>撤销授权</VectorButton></>}
    </VectorCopy>)}</ul>
    {s.maintaining && <VectorCopy as="p" role="status">正在查询容量或维护终态…</VectorCopy>}
    {s.capacity && <VectorCopy as="p" role="status">全库活动任务 {s.capacity.active}/{s.capacity.activeLimit}；永久身份 {s.capacity.archived}；恢复输入 {s.capacity.recoveryCount}/{s.capacity.recoveryLimit}，{s.capacity.recoveryBytes}/{s.capacity.recoveryByteLimit} 字节；身份及原回执逻辑存储 {s.capacity.metadataBytes} 字节（不含索引/WAL）。维护保留所有身份及原回执，不能释放未决恢复输入。</VectorCopy>}
    <VectorCopy as="p">本次实例配置在停止、重载或重启后失效。宿主报告 endpoint 不可用时，在选定实例重新启用、复制当前配置并重新授权；不会自动选择库或恢复旧批准。</VectorCopy>
    {s.error && <VectorCopy as="p" role="alert">{s.error}</VectorCopy>}
    {s.tasks.length > 0 && <section aria-label="持久原任务"><VectorCopy as="h3">当前授权范围内原任务（每页 50 项）</VectorCopy><ul>{s.tasks.map(t => <VectorCopy as="li" key={`${t.clientId}:${t.operationId}`}>{t.operationId} · {t.object?.kind ?? 'note'} · {t.object?.id ?? t.noteId} · {t.state}
      <VectorButton type="button" onClick={() => void connections.task(t.clientId, t.operationId, 'get')}>核实原结果</VectorButton>
      <VectorButton type="button" onClick={() => void connections.task(t.clientId, t.operationId, 'retry')}>重试原任务</VectorButton>
      <VectorButton type="button" onClick={() => void connections.task(t.clientId, t.operationId, 'cancel')}>取消原任务</VectorButton>
    </VectorCopy>)}</ul></section>}
    {s.exports.length > 0 && <section aria-label="待确认源文件导出"><VectorCopy as="h3">固定已保存快照导出</VectorCopy><VectorCopy as="p">明确确认后选择新的 .md 或 .mosaicmap 目标；不会覆盖已有文件。后续编辑不改变本次快照。</VectorCopy>{s.exports.map(t => <div key={`${t.clientId}:${t.operationId}`}><VectorCopy as="p">{t.title} · {t.object.kind} · {t.object.id} · 已保存 revision {t.revision}</VectorCopy><details><VectorCopy as="summary">固定快照预览（前 4096 字符）</VectorCopy><VectorDocument>{t.preview}</VectorDocument></details><VectorButton type="button" key={`${t.clientId}:${t.operationId}`} onClick={() => void connections.confirmExport(t.clientId, t.operationId)}>确认导出并选择目标 · {t.operationId}</VectorButton></div>)}</section>}
    <section aria-label="白板待确认任务" data-refresh={boardRefresh}><VectorCopy as="h3">图示白板任务</VectorCopy><VectorButton type="button" onClick={() => refreshBoards(v => v + 1)}>刷新白板待确认任务</VectorButton>
      {[...connections.boardTools].flatMap(([clientId, tool]) => tool.pending().map(t => <VectorCopy as="p" key={clientId + t.operationId}>{t.action} · {t.documentId} · {t.operationId}<VectorButton type="button" onClick={() => { void tool.confirm(t.operationId).then(result => { setBoardResult(`${result.operationId} · ${result.state}${result.error ? ' · ' + result.error.message : ''}`); refreshBoards(v => v + 1); }).catch(e => setBoardResult(String(e))); }}>确认并续办原任务</VectorButton></VectorCopy>))}
      {boardResult && <VectorCopy as="p" role="status">{boardResult}</VectorCopy>}
    </section>
    {s.confirmations.length > 0 && <section aria-label="待确认操作"><VectorCopy as="h3">待确认的有损转换</VectorCopy>
      <VectorCopy as="p">将固定的旧富文本草稿转换为新的 Markdown 副本，部分格式可能丢失。原记录和输入保留；内容或授权变化后此确认失效。</VectorCopy>
      <ul>{s.confirmations.map(p => <VectorCopy as="li" key={p.operationId}>{p.title} · 操作 {p.operationId} · 期限 {new Date(p.expires).toLocaleTimeString()}
        <VectorButton type="button" onClick={() => void connections.confirm(p.clientId, p.operationId, true)}>确认有损转换并继续原操作</VectorButton>
        <VectorButton type="button" onClick={() => void connections.confirm(p.clientId, p.operationId, false)}>拒绝此操作</VectorButton>
      </VectorCopy>)}</ul>
    </section>}
    <details><VectorCopy as="summary">最近操作（最多 100 条，仅本次进程）</VectorCopy><ul>{s.audit.map((a, i) => <VectorCopy as="li" key={i}>{a.time} · {a.state} · {a.operationId ?? '查询'}</VectorCopy>)}</ul></details>
    <VectorCopy as="p">协议：2025-06-18。当前接入 Markdown 笔记查询、新建、打开、局部编辑与保存，以及可信确认后的旧 TipTap 转换副本；独立导图支持列表、范围读取、创建、定位、结构编辑与保存；高级样式、关系、剪贴板、AI 任务及历史恢复尚未接入。宿主验证范围见项目验证报告，阶段 1 尚未全部验收。</VectorCopy>
    <div className="dialog-actions"><VectorButton type="button" onClick={close}>关闭面板</VectorButton></div>
  </WorkspaceDialog>;
}
