import { useState } from 'react';
import { useStore } from 'zustand';
import { WorkspaceDialog } from '../workbench/WorkspaceDialog';
import type { Connections } from './connections';

export function ConnectionsPanel({ connections, projectId, close }: { connections: Connections; projectId: string | null | undefined; close(): void }) {
  const s = useStore(connections.store);
  const [editable, setEditable] = useState(false), [draft, setDraft] = useState(false);
  const [copyError, setCopyError] = useState('');
  return <WorkspaceDialog title="AI 与外部连接" description="实验阶段：笔记 MCP 贯穿链路。仅连接已运行实例；所有授权随断连或退出失效。" close={close}>
    <p role="status">{s.enabled ? '本地 named pipe 已启用' : '本地连接已关闭'}</p>
    <button type="button" onClick={() => void (s.enabled ? connections.disable() : connections.enable())}>{s.enabled ? '停止连接并撤销授权' : '启用本地 MCP 连接'}</button>
    <p>外部客户端取得正文后，可能发送给其模型服务。本应用无法核实其后续处理。显示的 PID 来自本机管道，不证明模型或厂商身份。请先在宿主启动连接，再核对并授权。</p>
    {s.config && <><label>通用 stdio 配置（本次实例有效）<textarea readOnly rows={5} value={JSON.stringify({ command: s.config.command, args: s.config.args }, null, 2)} /></label>
      <button type="button" onClick={() => { void navigator.clipboard.writeText(JSON.stringify({ command: s.config!.command, args: s.config!.args }, null, 2)).then(() => setCopyError('配置已复制'), () => setCopyError('复制失败，可手动选择配置文本')); }}>复制接入配置</button><p role="status">{copyError}</p></>}
    <fieldset><legend>下一次授权范围：当前项目全部笔记</legend>
      <p>{projectId === undefined ? '尚未选择明确项目，不能授权' : projectId === null ? '未归属项目的笔记' : `项目 ID：${projectId}`}</p>
      <label><input type="checkbox" checked={editable} onChange={e => setEditable(e.target.checked)} />可创建、打开、局部编辑和保存</label>
      <label><input type="checkbox" checked={draft} onChange={e => setDraft(e.target.checked)} />允许读取当前未保存草稿（独立授权）</label>
    </fieldset>
    <ul>{s.clients.map(c => <li key={c.id}>PID {c.pid} · {c.connected ? c.grant ? '已授权' : '等待用户授权' : '已断开'}
      {c.connected && <><button type="button" disabled={!s.enabled || projectId === undefined} onClick={() => { if (projectId !== undefined) connections.grant(c.id, projectId, editable, draft); }}>授权此连接</button>
        <button type="button" disabled={!c.grant} onClick={() => connections.revoke(c.id)}>撤销授权</button></>}
    </li>)}</ul>
    {s.error && <p role="alert">{s.error}</p>}
    {s.confirmations.length > 0 && <section aria-label="待确认操作"><h3>待确认的有损转换</h3>
      <p>将固定的旧富文本草稿转换为新的 Markdown 副本，部分格式可能丢失。原记录和输入保留；内容或授权变化后此确认失效。</p>
      <ul>{s.confirmations.map(p => <li key={p.operationId}>{p.title} · 操作 {p.operationId} · 期限 {new Date(p.expires).toLocaleTimeString()}
        <button type="button" onClick={() => void connections.confirm(p.clientId, p.operationId, true)}>确认有损转换并继续原操作</button>
        <button type="button" onClick={() => void connections.confirm(p.clientId, p.operationId, false)}>拒绝此操作</button>
      </li>)}</ul>
    </section>}
    <details><summary>最近操作（最多 100 条，仅本次进程）</summary><ul>{s.audit.map((a, i) => <li key={i}>{a.time} · {a.state} · {a.operationId ?? '查询'}</li>)}</ul></details>
    <p>协议：2025-06-18。当前接入 Markdown 笔记查询、新建、打开、局部编辑与保存，以及可信确认后的旧 TipTap 转换副本；其余旧 TipTap 编辑、导图、文件、AI 任务及历史恢复尚未接入。具体 Codex / DeepSeek Harness 实测待完成。</p>
    <div className="dialog-actions"><button type="button" onClick={close}>关闭面板</button></div>
  </WorkspaceDialog>;
}
