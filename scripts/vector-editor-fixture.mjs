// Fresh SQLite and production Repository/CAS receipts. No real user storage.
export const persistentEditorFixtureSource = `
import { SqliteNoteRepository } from '/src/repositories/sqliteNoteRepository';
import { markdownContent } from '/src/domain/noteContent';
const editorMigrations=import.meta.glob('/src-tauri/migrations/*.sql',{query:'?raw',import:'default',eager:true});
window.mountPersistentVectorEditors=async()=>{
  window.unmountVectorShell();
  const SQL=await initSqlJs({locateFile:()=>wasmUrl});const db=new SQL.Database();db.run('PRAGMA foreign_keys=ON');
  for(const name of Object.keys(editorMigrations).sort()) db.run(editorMigrations[name]);
  const sql={
    async select(query,values=[]){const s=db.prepare(query);try{s.bind(values);const rows=[];while(s.step())rows.push(s.getAsObject());return rows;}finally{s.free();}},
    async execute(query,values=[]){const s=db.prepare(query);try{s.bind(values);s.step();}finally{s.free();}return {rowsAffected:db.getRowsModified()};}
  };
  const repository=new SqliteNoteRepository(sql);
  const source100k=Array.from({length:1800},(_,i)=>'SVG source '+i+' 中文 long document abcdefghijklmnopqrstuvwxyz 0123456789').join('\\n').slice(0,100000);
  const source1m=('SVG 1MiB source abcdefghijklmnopqrstuvwxyz 0123456789\\n').repeat(22000).slice(0,1048576);
  const notes={
    small:await repository.create({title:'SVG 100k',content:markdownContent(source100k)}),
    large:await repository.create({title:'SVG 1MiB',content:markdownContent(source1m)}),
    legacy:await repository.create({title:'SVG Legacy',content:{format:'tiptap',schemaVersion:1,document:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'旧 TipTap 原始正文'}]}]}}}),
    decorated:await repository.create({title:'SVG Decorated legacy',content:{format:'tiptap',schemaVersion:1,document:{type:'doc',content:[
      {type:'paragraph',content:[{type:'text',text:'真实旧格式装饰'}]},
      {type:'orderedList',attrs:{start:7},content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'第七项'}]}]},{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'第八项'}]}]}]},
      {type:'bulletList',content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'项目符号'}]}]}]},
      {type:'blockquote',content:[{type:'paragraph',content:[{type:'text',text:'引用边线'}]}]},
      {type:'codeBlock',content:[{type:'text',text:'exact source <html>  '+String.fromCharCode(10)+'second line'}]},
      {type:'horizontalRule'}, {type:'paragraph',content:[{type:'text',text:'原生编辑末尾'}]}
    ]}}})
  };
  const store=createWorkspaceStore(repository,60000);await store.getState().setProjectId(null);
  const host=document.createElement('div');host.id='vector-editor-fixture';host.style.cssText='position:fixed;inset:0;z-index:10002;background:var(--bg)';document.body.append(host);
  const root=createRoot(host);root.render(<App store={store} mindmaps={new MindmapWorkspace(new MemoryMindmaps())}/>);
  window.vectorPersistentEditors={repository,store,notes,source100k,source1m};
  window.unmountPersistentVectorEditors=()=>{store.getState().dispose();root.unmount();host.remove();db.close();};
};
`;
