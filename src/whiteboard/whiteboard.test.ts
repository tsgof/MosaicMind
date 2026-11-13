import { afterEach, describe, expect, it } from 'vitest';
import { MemoryWhiteboards } from '../test/memoryWhiteboards';
import { WhiteboardWorkspace } from './workspace';
import { WhiteboardHandlers, planBoardCommands } from './handlers';
import { emptyWhiteboard, validateWhiteboard, type BoardElement } from './domain';
import { createWhiteboardTool, type BoardGrant } from './tool';
import { parseDrawnix, drawnixExchange } from './files';
import { planBoardImport } from './import';
const shape = (id = crypto.randomUUID()): BoardElement => ({ id, type: 'geometry', shape: 'rectangle', points: [[0, 0], [120, 80]], text: { children: [{ text: '流程节点' }] }, fill: '#fff' });
const spaces: WhiteboardWorkspace[] = [];
const setup = async () => { const repo = new MemoryWhiteboards(), workspace = new WhiteboardWorkspace(repo); spaces.push(workspace); const s = await workspace.create(null); return { repo, workspace, id: s.document.id, handler: new WhiteboardHandlers(workspace) }; };
afterEach(() => spaces.splice(0).forEach(w => w.dispose()));
describe('图示白板可靠操作', () => {
  it('拒绝未授权图片引用，保留原画板、版本和统一撤销历史', async () => {
    const { workspace: w, id, handler: h } = await setup(); const before = w.get()!;
    expect(() => h.edit(h.binding(id), [{ kind: 'add', parentId: null, element: { id: 'unapproved-image', type: 'image', points: [[0, 0], [100, 80]], url: `mosaicmind-resource://${crypto.randomUUID()}` } }])).toThrow('resource_denied');
    expect(w.get()).toBe(before); expect(w.get()!.history).toHaveLength(0);
    const tool = createWhiteboardTool(w, () => ({ principalId: 'p', generation: 'g', projectId: null, objects: 'all', actions: ['read', 'edit'] }));
    const request = { version: 1, projectId: null, action: 'edit', operationId: crypto.randomUUID(), ...h.binding(id), commands: [{ kind: 'add', parentId: null, element: { id: 'unapproved-image', type: 'image', points: [[0, 0], [100, 80]], url: `mosaicmind-resource://${crypto.randomUUID()}` } }] };
    const denied = await tool.run(request); expect(denied.error?.code).toBe('resource_denied'); expect(await tool.run(request)).toEqual(denied); expect(w.get()).toBe(before);
  });
  it('主题树、多顶层形状、连线、样式与交换文件真实数据往返；一次批量一次撤销', async () => {
    const { workspace: w, repo, id, handler: h } = await setup(); const a = shape(), b = shape();
    const tree: BoardElement = { id: 'root', type: 'mindmap', points: [[200, 100]], data: { topic: { children: [{ text: '中文主题' }] } }, children: [{ id: 'child', type: 'mind_child', data: { topic: { children: [{ text: '子主题' }] } }, children: [] }] };
    const link: BoardElement = { id: 'line', type: 'arrow-line', shape: 'straight', points: [[0, 0], [200, 100]], source: { boundId: a.id, connection: [1, 0.5], marker: 'none' }, target: { boundId: b.id, connection: [0, 0.5], marker: 'arrow' }, texts: [], opacity: 1 };
    h.edit(h.binding(id), [tree, a, b, link].map(element => ({ kind: 'add', parentId: null, element })));
    expect(w.get()!.history).toHaveLength(1); const edited = structuredClone(w.get()!.document);
    expect(w.undo()).toBe(true); expect(w.get()!.document.elements).toEqual([]); w.undo(id, true);
    expect(w.get()!.document).toEqual(edited); expect(await w.save()).toBe(true);
    expect(parseDrawnix(JSON.parse(JSON.stringify(drawnixExchange(edited))), edited)).toEqual(edited);
    expect(await w.close()).toBe(true); await w.open(id); expect(w.get()!.document).toEqual(edited); expect(repo.records.get(id)!.revision).toBe(2);
  });
  it('响应丢失保留原请求，原回执核实后重试不重复写入', async () => {
    const { workspace: w, repo, handler: h, id } = await setup(); h.edit(h.binding(id), [{ kind: 'add', parentId: null, element: shape() }]);
    repo.loseReply = true; expect(await w.save()).toBe(false); const fixed = w.get()!.pending!;
    expect(w.get()!.phase).toBe('unknown'); expect(await w.save()).toBe(true); expect(repo.receipts.has(fixed.value.operationId)).toBe(true); expect(repo.records.get(id)!.revision).toBe(2);
  });
  it('conflict 拒绝切换关闭；不能采纳别人的 revision 重放', async () => {
    const { workspace: w, repo, handler: h, id } = await setup(); h.edit(h.binding(id), [{ kind: 'rename', title: '我的草稿' }]); repo.rejectCommit = true;
    expect(await w.save()).toBe(false); expect(await w.close()).toBe(false); expect(w.get()!.document.title).toBe('我的草稿');
    repo.records.get(id)!.revision = 7; expect(w.get()!.revision).toBe(1); expect(await w.open(crypto.randomUUID())).toBe(false); expect(w.get()!.pending!.value.expectedRevision).toBe(1);
  });
  it('磁盘检查点失败不提交；恢复原请求保护输入，明确确认后恢复', async () => {
    const { workspace: w, repo, handler: h, id } = await setup(); h.edit(h.binding(id), [{ kind: 'rename', title: '崩溃前输入' }]); repo.failCheckpoint = true;
    expect(await w.save()).toBe(false); expect(repo.records.get(id)!.document.title).toBe('未命名白板'); repo.failCheckpoint = false; await w.checkpoint(id); w.dispose();
    const restored = new WhiteboardWorkspace(repo); spaces.push(restored); await restored.initialize(); await restored.open(id);
    expect(restored.get()!.phase).toBe('recoveryHold'); expect(await restored.save()).toBe(false); expect(restored.get()!.document.title).toBe('崩溃前输入'); expect(await restored.recover(id)).toBe(true);
  });
  it('过期快照、权限拒绝、重复请求和取消保持草稿一致', async () => {
    const { workspace: w, handler: h, id } = await setup();
    let grant: BoardGrant | null = { principalId: crypto.randomUUID(), generation: crypto.randomUUID(), projectId: null, objects: 'all', actions: ['read', 'draft_read', 'edit', 'save', 'create'] };
    const tool = createWhiteboardTool(w, () => grant), binding = h.binding(id), operationId = crypto.randomUUID();
    const request = { version: 1, projectId: null, action: 'edit', operationId, ...binding, commands: [{ kind: 'add', parentId: null, element: shape() }] };
    expect((await tool.run(request)).state).toBe('applied'); expect((await tool.run(request)).state).toBe('applied'); expect(w.get()!.document.elements).toHaveLength(1); expect(w.get()!.history).toHaveLength(1);
    expect((await tool.run({ ...request, operationId: crypto.randomUUID() })).error?.code).toBe('stale_snapshot');
    grant = null; expect((await tool.run(request)).error?.code).toBe('permission_denied');
    const abort = new AbortController(); abort.abort(); grant = { principalId: 'p', generation: 'g', projectId: null, objects: 'all', actions: ['read', 'edit'] }; expect((await tool.run(request, abort.signal)).state).toBe('cancelled');
  });
  it('删除须可信确认并可从回收站恢复', async () => {
    const { workspace: w, handler: h, id } = await setup(); const tool = createWhiteboardTool(w, () => ({ principalId: 'p', generation: 'g', projectId: null, objects: 'all', actions: ['read', 'edit', 'delete', 'save'] }));
    const operationId = crypto.randomUUID(); const req = { version: 1, projectId: null, action: 'delete', operationId, ...h.binding(id) };
    expect((await tool.run(req)).state).toBe('awaiting_user'); expect(w.get()!.deletedAt).toBe(null); expect((await tool.confirm(operationId)).state).toBe('committed'); expect(w.get()!.deletedAt).not.toBe(null); expect(await w.save(id, 'restore')).toBe(true); expect(w.get()!.deletedAt).toBe(null);
  });
  it('不可信导入、重复 ID、深度/URL/HTML/样式拒绝；原文档保留', () => {
    const base = emptyWhiteboard(null), value = shape();
    expect(() => validateWhiteboard({ ...base, elements: [value, value] })).toThrow();
    expect(() => validateWhiteboard({ ...base, elements: [{ ...value, url: 'https://evil.test/a.png' }] })).toThrow();
    expect(() => validateWhiteboard({ ...base, elements: [{ ...value, html: '<script>bad</script>' }] })).toThrow();
    expect(() => validateWhiteboard({ ...base, elements: [{ ...value, fill: 'url(https://evil.test)' }] })).toThrow();
    expect(() => planBoardImport({ type: 'drawnix', version: 2, elements: [] }, null, '拒绝')).toThrow();
    expect(base.elements).toEqual([]);
  });
  it('删除节点及其连线是同一批有效变化', () => {
    const a = shape(), b = shape(); const doc = validateWhiteboard({ ...emptyWhiteboard(null), elements: [a, b, { id: 'edge', type: 'arrow-line', shape: 'straight', points: [[0, 0], [200, 0]], source: { boundId: a.id, connection: [1, 0.5], marker: 'none' }, target: { boundId: b.id, connection: [0, 0.5], marker: 'arrow' }, texts: [] }] });
    expect(planBoardCommands(doc, [{ kind: 'remove', elementId: a.id }]).elements.map(e => e.id)).toEqual([b.id]);
  });
  it('rejects malformed bound connectors before the live engine sees them', () => {
    const a = shape(); const edge = { id: 'edge', type: 'arrow-line', shape: 'straight', points: [[0, 0], [200, 0]], source: { marker: 'none' }, target: { boundId: a.id, marker: 'arrow' }, texts: [] };
    expect(() => validateWhiteboard({ ...emptyWhiteboard(null), elements: [a, edge] })).toThrow('连接位置');
    expect(() => validateWhiteboard({ ...emptyWhiteboard(null), elements: [a, { ...edge, target: { ...edge.target, connection: [0, 0.5] } }] })).not.toThrow();
  });
  it('persists an AI effect receipt and its recovery draft together; uncertain effects never replay', async () => {
    const { workspace: w, repo, handler: h, id } = await setup();
    const tool = createWhiteboardTool(w, () => ({ principalId: 'p', generation: 'g', projectId: null, objects: 'all', actions: ['read', 'edit'] }));
    const request = { version: 1, projectId: null, action: 'edit', operationId: crypto.randomUUID(), ...h.binding(id), commands: [{ kind: 'add', parentId: null, element: shape() }] };
    const r = await tool.run(request); expect(r.state).toBe('applied'); expect(repo.journal.get(w.get()!.sessionId)!.record.document.elements).toHaveLength(1); expect(repo.tasks.get(request.operationId)!.result).toEqual(r);
    const failed = { ...request, ...h.binding(id), operationId: crypto.randomUUID(), commands: [{ kind: 'add', parentId: null, element: shape() }] };
    repo.failCheckpoint = true; await tool.run(failed); repo.failCheckpoint = false;
    expect((await tool.run(failed)).state).toBe('unknown'); expect(w.get()!.document.elements).toHaveLength(2); expect(w.get()!.history).toHaveLength(2);
  });

  it('resolves the original fixed AI save receipt after the task response is lost', async () => {
    const { workspace: w, repo, handler: h, id } = await setup(); h.edit(h.binding(id), [{ kind: 'add', parentId: null, element: shape() }]);
    const tool = createWhiteboardTool(w, () => ({ principalId: 'p', generation: 'g', projectId: null, objects: 'all', actions: ['read', 'save', 'edit'] }));
    const original = repo.task.bind(repo); let lose = true;
    repo.task = async (op, value) => { if (lose && (value?.result as { state?: string })?.state === 'committed') { lose = false; throw Error('reply_lost'); } return original(op, value); };
    const req = { version: 1, projectId: null, action: 'save', operationId: crypto.randomUUID(), ...h.binding(id) };
    await tool.run(req); h.edit(h.binding(id), [{ kind: 'rename', title: 'newer retained draft' }]);
    const retry = await tool.run(req); expect(retry.state).toBe('committed'); expect(w.get()!.document.title).toBe('newer retained draft'); expect(repo.records.get(id)!.revision).toBe(2); expect(await tool.run(req)).toEqual(retry);
  });

  it('reused creation/import identity cannot replace an existing unsaved session', async () => {
    const { workspace: w, handler: h, id } = await setup(); h.edit(h.binding(id), [{ kind: 'rename', title: 'retained original draft' }]);
    const original = w.get()!; await expect(w.create(null, 'replacement', id, false)).rejects.toThrow('operation_reused');
    expect(w.get()).toBe(original); expect(w.get()!.document.title).toBe('retained original draft');
  });

  it('AI create verifies its exact native receipt and never claims another document identity', async () => {
    const { workspace: w, repo, id } = await setup(); const tool=createWhiteboardTool(w,()=>({principalId:'p',generation:'g',projectId:null,objects:'all',actions:['read','create']}));
    const reused={version:1,projectId:null,action:'create',operationId:id,title:'other title'};expect((await tool.run(reused)).error?.code).toBe('operation_reused');expect((await tool.run(reused)).error?.code).toBe('operation_reused');
    const createdId=crypto.randomUUID(),request={...reused,operationId:createdId,title:'fixed create'},original=repo.task.bind(repo);let fail=true;
    repo.task=async(op,value)=>{if(fail&&(value?.result as {state?:string})?.state==='committed'){fail=false;throw Error('lost create reply');}return original(op,value);};
    await tool.run(request);const retry=await tool.run(request);expect(retry.state).toBe('committed');expect(retry.data.receipt).toEqual(repo.receipts.get(createdId));expect(repo.records.get(createdId)!.revision).toBe(1);expect(w.store.getState().activeId).toBe(id);
  });

});
