const middle = Array.from({ length: 10 }, (_, index) => `上下文行 ${String(index + 1).padStart(2, '0')}`);
export const historicalLines = ['# 合成笔记', '', '第一处：旧标题', ...middle, '第二处：旧说明', '', '结束。'];
export const currentLines = ['# 合成笔记', '', '第一处：新标题', ...middle, '第二处：新说明', '', '结束。'];
export const historical = historicalLines.join('\n');
export const current = currentLines.join('\n');
export const draftOnly = '第三处：仅存在于新草稿';
export const longHistorical = Array.from({ length: 5_002 }, (_, index) => `上下文 ${index + 1}`).join('\n');
export const longCurrent = longHistorical.replace('上下文 5002', '末行被改动');
export const historyFallbackBefore = '旧内容\n'.repeat(200);
export const historyFallbackAfter = '新内容\n'.repeat(200);
export const historyEolBefore = '\ufeff首行  \r\n第二行\r末行';
export const historyEolAfter = '首行\n第二行\n末行\n';

export const algorithmCases = [
  ['sparse', current, historical],
  ['crlf', '# 一\r\n第二行。', '# 一\n第二行。'],
  ['final-newline', '末行', '末行\n'],
  ['lone-cr', '第一行\r第二行', '第一行\r替换行'],
  ['whitespace', 'x  \ny\n', 'x\ny\n'],
  ['duplicate', 'A\nrepeat\nrepeat\nB\nC', 'repeat\nA\nrepeat\nB\nD'],
  ['empty', '', '非空版本'],
];

export function upstreamHistoryEntry(upstream, fileStub) {
  return `import {createApp, h, ref} from 'vue';
import Dialog from ${JSON.stringify(`${upstream}/components/ui/VersionHistoryDialog.tsx`)};
import {saveLatest, listVersions} from ${JSON.stringify(`${upstream}/services/localVersions.ts`)};
import {diffLines, summarizeDiff} from ${JSON.stringify(`${upstream}/utils/diffLines.ts`)};
import {fixtureDisk} from ${JSON.stringify(fileStub)};
import ${JSON.stringify(`${upstream}/styles/global.css`)};
const args = new URLSearchParams(location.search);
if (args.get('theme') === 'dark') document.body.dataset.cherryTheme = 'dark';
const long = args.get('fixture') === 'long';
const filePath = long ? '/synthetic/long.md' : '/synthetic/history.md';
fixtureDisk.value = long ? ${JSON.stringify(longCurrent)} : ${JSON.stringify(current)};
await saveLatest(filePath, long ? ${JSON.stringify(longHistorical)} : ${JSON.stringify(historical)});
const visible = ref(false);
const applied = [];
window.historyProbe = {diffLines, summarizeDiff, applied, list: () => listVersions(filePath)};
createApp({ render: () => h('main', {style: 'padding: 1rem'}, [h('button', {onClick: () => visible.value = true}, '打开本地历史版本'),
  h(Dialog, {visible: visible.value, filePath, onClose: () => visible.value = false, onApply: (...values) => applied.push(values)})]) }).mount('#root');`;
}

export function mosaicHistoryEntry() {
  return `import React from 'react';
import {createRoot} from 'react-dom/client';
import {NoteHistoryControl} from '/src/NoteHistoryPanel';
import {createWorkspaceStore} from '/src/state/workspace';
import {markdownContent} from '/src/domain/noteContent';
import {MemoryOrganization} from '/src/test/memoryOrganization';
import {MemoryDrafts} from '/src/test/memoryDrafts';
import '/src/styles.css';
const args = new URLSearchParams(location.search), fixture = args.get('fixture');
const cases = ${JSON.stringify({ long: [longHistorical, longCurrent], over: [historyFallbackBefore, historyFallbackAfter], eol: [historyEolBefore, historyEolAfter], same: [current, current] })};
const [historical, source] = cases[fixture] ?? ${JSON.stringify([historical, current])};
const id = crypto.randomUUID();
const active = {id,title:'当前标题',projectId:null,revision:2,createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:01:00Z',deletedAt:null,content:markdownContent(source),plainText:source,excerpt:''};
const repo = Object.assign(new MemoryOrganization(), {
  find: async key => key === id ? active : null, get: async () => active, list: async () => [active],
  save: async () => { throw Error('Read-only comparison probe never persists a draft'); },
});
const store = createWorkspaceStore(repo,600000,undefined,undefined,undefined,{port:new MemoryDrafts()});
await store.getState().openNote(id);
const content = markdownContent(historical);
if (fixture === 'same') content.textFormat.bom = true;
const raw = JSON.stringify(content);
const detail = { id:'synthetic-r1',noteId:id,revision:1,title:'历史标题',createdAt:'2026-01-01T00:00:00Z',reason:'save',format:'markdown',bytes:raw.length,
  contentHash:null,snapshotHash:null,hashState:'verified-v1',protectedUntil:null,restoredFrom:null,group:'2026-01-01',raw,content:fixture === 'invalid' ? null : JSON.parse(raw),issue:fixture === 'invalid' ? '合成损坏记录' : null };
const backend = {historyPage: async noteId => ({ items: noteId === id ? [detail] : [], next:null, range:{epoch:1,count:1,bytes:raw.length,oldest:1,newest:1,removed:0} }),
  historyDetail: async (noteId, versionId) => { if (noteId !== id || versionId !== detail.id) throw Error('unexpected fixture identity'); return detail; }};
window.editorAcceptance = { snapshot() {
  const {active,draft,session} = store.getState();
  return { source: draft.content.source, version: session.localVersion, revision: active.revision };
}, bumpDraft() {
  const state = store.getState();
  state.edit({...state.draft,content:markdownContent(state.draft.content.source+'\\n'+${JSON.stringify(draftOnly)})});
}};
createRoot(document.getElementById('root')).render(<main style={{padding:'1rem'}}><NoteHistoryControl store={store} backend={backend}/></main>);
if (new URLSearchParams(location.search).get('theme') === 'dark') document.documentElement.dataset.theme = 'dark';
`;
}
