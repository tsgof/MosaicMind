export function cherryWorkbenchEntry(fixture, { app = false, title = false, writing = false, switchDocuments = false, appearanceSettings = false } = {}) {
const context = title ? ` context={<input className="title-input" aria-label="合成笔记标题" defaultValue="Cherry Markdown · 合成文档"/>}${writing ? ' writingPrototype={prototype}' : ''}` : writing ? ' context={<div className="document-context"><span title={store.getState().draft.title}>{store.getState().draft.title}</span></div>} writingPrototype={prototype}' : '';
const editor = app ? '<App store={store}/>' : `<${switchDocuments ? 'SessionEditor' : 'CherryMarkdownHost'} store={store} settings={settings} disabled={disabled}${context}/>`;
const settingsFixture = appearanceSettings ? `import { SettingsDialog } from '/src/workbench/SettingsDialog';
import { useTheme } from '/src/useTheme';
function TestSettings() {
  const [, , preference, setPreference] = useTheme();
  const [open, toggle] = React.useState(false);
  return <><button style={{position:'absolute',bottom:0,left:0,zIndex:1}} onClick={() => toggle(true)}>工作台设置：主题与纸面</button>{open && <SettingsDialog settings={settings} preference={preference} setPreference={setPreference} close={() => toggle(false)} />}</>;
}` : '';
const entry = `import React from 'react';
import {createRoot} from 'react-dom/client';
${settingsFixture}
${switchDocuments ? `import {flushSync} from 'react-dom';
import {useStore} from 'zustand';
function SessionEditor(props){const sessionId=useStore(props.store,state=>state.session?.sessionId);return <CherryMarkdownHost key={sessionId} {...props}/>;}` : ''}
import {EditorView} from '@codemirror/view';
import {EditorSelection} from '@codemirror/state';
${app ? "import {App} from '/src/App';" : "import {CherryMarkdownHost} from '/src/editor/cherry/CherryMarkdownHost';"}
${writing ? "import {DocumentResourceControl} from '/src/DocumentResourceDialog'; import {CommandPaletteControl} from '/src/workbench/CommandPalette'; import {EditorCommandRegistry,createEditorCommandRegistry} from '/src/workbench/editorCommandRegistry';" : ''}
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
${writing ? `const receipts=new Map();
const resources={backend:{commitResource:async request=>{
 const receipt={id:request.id,noteId:request.noteId,assetId:request.file.storageId,name:request.file.name,image:true};
 receipts.set(request.id,receipt);return receipt;
},inspectResource:async request=>receipts.get(request.id)??null},files:{
 select:async()=>[{token:'synthetic-image',name:'合成图.png',size:12}],
 prepare:async(item,id)=>({storageId:id,source:'mosaicmind-asset://'+id,name:item.name,mime:'image/png',kind:'image',sha256:'a'.repeat(64),size:item.size,dimensions:{width:1,height:1}}),
 inspect:async()=>null,verify:async()=>{},discard:async()=>{},
}};` : 'const resources=undefined;'}
const store=createWorkspaceStore(repo,60000,undefined,resources,undefined,{port:new MemoryDrafts()});
await store.getState().openNote(id);
${switchDocuments ? `const other=crypto.randomUUID(), otherSource='# Next document\\n\\nThis is a different source.';
repo.records.set(other,{...repo.records.get(id),id:other,title:'Next document',content:markdownContent(otherSource),plainText:otherSource});` : ''}
const settings=createMarkdownSettings(async()=>({get:async()=>null,set:async()=>${appearanceSettings ? "{ if (window.paperSaveFails) throw Error('synthetic paper save failure'); }" : 'undefined'}}));
await settings.getState().load(); await settings.getState().change({inputMode:'standard'});
const grant={clientId:'synthetic-table-editor',projectId:null,objects:'all',actions:['read','draft_read','edit','save']};
const mcp=createMcpSession(createApplicationService(repo,store,()=>grant), {navigation:createNavigationTool(store,()=>grant),markdownFormatting:true,backdrop:{settings,authorize:()=>({principalId:'synthetic-reader',generation:'synthetic-grant'})}});
await mcp.handle({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'synthetic-reader',version:'1'}}});
await mcp.handle({jsonrpc:'2.0',method:'notifications/initialized'});
window.editorAcceptance={store,settings,mcp,navigation:input=>navigationHandler(store).run(input,()=>trustedNavigationGrant(store)),view:()=>EditorView.findFromDOM(document.querySelector('.cm-editor'))};
${switchDocuments ? `Object.assign(window.editorAcceptance,{openOther:()=>store.getState().openNote(other),otherSource,flushSync});` : ''}
const root=createRoot(document.getElementById('root'));
${writing ? 'const commands=createEditorCommandRegistry();' : ''}
window.editorAcceptance.renderEditor=(disabled=false,prototype=false)=>root.render(${writing ? `<EditorCommandRegistry.Provider value={commands}><div className="synthetic-resource-control"><DocumentResourceControl store={store}/><CommandPaletteControl registry={commands} store={store} visibleObject="document" showDocument={()=>{}} prepareDocument={async()=>true} openExport={()=>{}}/></div>${appearanceSettings ? "<TestSettings/>" : ""}${editor}</EditorCommandRegistry.Provider>` : appearanceSettings ? `<><TestSettings/>${editor}</>` : editor});
window.editorAcceptance.multiSelect=()=>window.editorAcceptance.view().dispatch({selection:EditorSelection.create([EditorSelection.range(0,2),EditorSelection.range(3,4)])});
window.editorAcceptance.renderEditor(false, ${writing} && new URLSearchParams(location.search).get('layout')==='writing');`;
return entry;
}
