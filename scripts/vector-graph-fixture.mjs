const migrations=['0001_notes','0002_note_operations','0003_backup_restore','0004_core_entities','0005_library','0006_ai_pipeline','0007_multi_view_exploration','0008_view_layout_and_timeline','0009_explorer_history'];
export const graphFixtureSource=`
import graphInitSql from 'sql.js';
import graphWasm from '/node_modules/sql.js/dist/sql-wasm.wasm?url';
import {CoreRepository as GraphCore} from '/src/repositories/coreRepository';
import {ExplorerRepository as GraphRepository} from '/src/repositories/explorerRepository';
import {createViewWorkspaceStore as createGraphStore} from '/src/state/viewWorkspace';
import {GraphView} from '/src/views/KnowledgeGraphView';
import {CanvasView} from '/src/views/CanvasView';
${migrations.map((name,i)=>`import graphMigration${i} from '/src-tauri/migrations/${name}.sql?raw';`).join('\n')}
window.mountVectorGraph=async()=>{
  const SQL=await graphInitSql({locateFile:()=>graphWasm}),db=new SQL.Database();db.run('PRAGMA foreign_keys=ON');
  for(const migration of [${migrations.map((_,i)=>`graphMigration${i}`).join(',')}])db.run(migration);
  const sql={
    async select(query,values=[]){const statement=db.prepare(query);try{statement.bind(values);const rows=[];while(statement.step())rows.push(statement.getAsObject());return rows;}finally{statement.free();}},
    async execute(query,values=[]){const statement=db.prepare(query);try{statement.bind(values);statement.step();}finally{statement.free();}return{rowsAffected:db.getRowsModified()};}
  };
  const core=new GraphCore(sql),workspace=await core.createWorkspace('SVG graph synthetic'),project=await core.createProject({workspaceId:workspace.id,name:'SVG graph'});
  const repository=new GraphRepository(sql),children=[];
  for(const [index,kind] of ['人物','地点','人物'].entries())children.push(await repository.createEntity({projectId:project.id,name:'SVG '+kind+index,kind}));
  const root=await repository.createEntity({projectId:project.id,name:'SVG 0 根实体',kind:'概念'}),relations=[];
  for(const child of children)relations.push(await repository.createRelation({projectId:project.id,sourceEntityId:root.id,targetEntityId:child.id,kind:'SVG关联',confirmation:'confirmed'}));
  const store=createGraphStore(repository);await store.getState().setProject(project.id);
  const fixture=document.createElement('div');fixture.id='vector-graph-fixture';fixture.style.cssText='position:fixed;inset:12px;z-index:10002;background:var(--bg);display:flex;flex-direction:column';document.body.append(fixture);
  window.vectorGraph={repository,store,root,children,relations,project};
  window.vectorGraph.grow=async total=>{
    for(let index=4;index<total;index++){
      const entity=await repository.createEntity({projectId:project.id,name:'SVG perf '+index,kind:index%2?'人物':'地点'});
      await repository.createRelation({projectId:project.id,sourceEntityId:root.id,targetEntityId:entity.id,kind:'SVG性能关系',confirmation:'confirmed'});
    }
    await store.getState().focus(root.id,1);
  };
  const host=createRoot(fixture);host.render(<GraphView repository={repository} store={store} projectId={project.id} onEntitySelect={entity=>{window.vectorGraph.selectedEntity=entity.id;}} onRelationSelect={relation=>{window.vectorGraph.selectedRelation=relation.id;}}/>);
  window.showVectorCanvas=()=>host.render(<CanvasView repository={repository} store={store} projectId={project.id} onEntitySelect={entity=>{window.vectorGraph.selectedEntity=entity.id;}}/>);
  window.unmountVectorGraph=()=>{host.unmount();fixture.remove();db.close();delete window.vectorGraph;};
};
`;
