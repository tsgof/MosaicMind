export function cherryWorkbenchEntry(fixture, { app = false, title = false } = {}) {
const context = title ? ' context={<input className="title-input" aria-label="合成笔记标题" defaultValue="Cherry Markdown · 合成文档"/>}' : '';
const editor = app ? '<App store={store}/>' : `<CherryMarkdownHost store={store} settings={settings} disabled={disabled}${context}/>`;
const entry = `import React from 'react';
import {createRoot} from 'react-dom/client';
import {EditorView} from '@codemirror/view';
import {EditorSelection} from '@codemirror/state';
${app ? "import {App} from '/src/App';" : "import {CherryMarkdownHost} from '/src/editor/cherry/CherryMarkdownHost';"}
import {createWorkspaceStore} from '/src/state/workspace';
import {createMarkdownSettings} from '/src/editor/markdownSettings';
import {markdownContent} from '/src/domain/noteContent';
import {createMcpSession} from '/src/application/mcp';
import {createApplicationService} from '/src/application/service';
import {MemoryOrganization} from '/src/test/memoryOrganization';
import {MemoryDrafts} from '/src/test/memoryDrafts';
import {MemoryOperations} from '/src/test/memoryOperations';
import {MemoryNavigationRepository} from '/src/repositories/navigationRepository';
import {navigationHandler,trustedNavigationGrant} from '/src/application/navigationHandler';
import {createNavigationTool} from '/src/application/navigationTool';
import '/src/styles.css';
class Repo extends MemoryOrganization {
 records=new Map(); operations=new MemoryOperations(); navigation=new MemoryNavigationRepository();
 async find(id){return this.records.get(id)??null;}
 async get(id){return this.records.get(id);}
 async list(){return [...this.records.values()];}
 async save(id,draft,revision){const note={...this.records.get(id),...draft,revision:revision+1};this.records.set(id,note);return note;}
}
const repo=new Repo(),id=crypto.randomUUID(),source=${JSON.stringify(fixture)};
repo.records.set(id,{id,title:'Cherry Markdown · 合成文档',projectId:null,revision:1,createdAt:'',updatedAt:'',deletedAt:null,content:markdownContent(source),plainText:source,excerpt:''});
const store=createWorkspaceStore(repo,60000,undefined,undefined,undefined,{port:new MemoryDrafts()});
await store.getState().openNote(id);
const settings=createMarkdownSettings(async()=>({get:async()=>null,set:async()=>undefined}));
await settings.getState().load(); await settings.getState().change({inputMode:'standard'});
const grant={clientId:'synthetic-table-editor',projectId:null,objects:'all',actions:['read','draft_read','edit','save']};
const mcp=createMcpSession(createApplicationService(repo,store,()=>grant), {navigation:createNavigationTool(store,()=>grant),markdownFormatting:true,backdrop:{settings,authorize:()=>({principalId:'synthetic-reader',generation:'synthetic-grant'})}});
await mcp.handle({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'synthetic-reader',version:'1'}}});
await mcp.handle({jsonrpc:'2.0',method:'notifications/initialized'});
window.editorAcceptance={store,settings,mcp,navigation:input=>navigationHandler(store).run(input,()=>trustedNavigationGrant(store)),view:()=>EditorView.findFromDOM(document.querySelector('.cm-editor'))};
const root=createRoot(document.getElementById('root'));
window.editorAcceptance.renderEditor=(disabled=false)=>root.render(${editor});
window.editorAcceptance.multiSelect=()=>window.editorAcceptance.view().dispatch({selection:EditorSelection.create([EditorSelection.range(0,2),EditorSelection.range(3,4)])});
window.editorAcceptance.renderEditor();`;
return entry;
}
