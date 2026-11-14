
const migrations = ['0001_notes', '0002_note_operations', '0003_backup_restore', '0004_core_entities', '0005_library', '0006_ai_pipeline', '0007_multi_view_exploration', '0008_view_layout_and_timeline', '0009_explorer_history'];

// Uses the production repository and SQLite transactions, with a fresh in-memory database.
export const dateFixtureSource = `
import initSqlJs from 'sql.js';
import wasmUrl from '/node_modules/sql.js/dist/sql-wasm.wasm?url';
import { CoreRepository } from '/src/repositories/coreRepository';
import { ExplorerRepository } from '/src/repositories/explorerRepository';
import { TimelineView } from '/src/views/TimelineView';
import { VectorDateField } from '/src/ui/VectorDateField';
${migrations.map((name, i) => `import dateMigration${i} from '/src-tauri/migrations/${name}.sql?raw';`).join('\n')}
window.mountVectorTimeline = async () => {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const db = new SQL.Database(); db.run('PRAGMA foreign_keys=ON');
  for (const migration of [${migrations.map((_, i) => `dateMigration${i}`).join(',')}]) db.run(migration);
  const sql = {
    async select(query, values = []) { const s=db.prepare(query); try {s.bind(values); const rows=[]; while(s.step()) rows.push(s.getAsObject()); return rows;} finally {s.free();} },
    async execute(query, values = []) {const s=db.prepare(query);try{s.bind(values);s.step();}finally{s.free();}return {rowsAffected:db.getRowsModified()};}
  };
  const core = new CoreRepository(sql);
  const workspace = await core.createWorkspace('SVG synthetic timeline');
  const project = await core.createProject({workspaceId:workspace.id,name:'SVG dates'});
  const repository = new ExplorerRepository(sql);
  const entity = await repository.createEntity({projectId:project.id,name:'合成日期来源',kind:'概念'});
  window.vectorTimeline = {repository,projectId:project.id};
  const host=document.createElement('div');host.id='vector-date-fixture';
  host.style.cssText='position:fixed;inset:15px;z-index:10001;overflow:auto;background:var(--bg);padding:10px';
  document.body.append(host);
  function Dates() {return <>
    <form aria-label="日期原生约束" style={{marginBottom:12}}>
      <VectorDateField aria-label="边界日期" name="day" required min="2024-01-01" max="2028-12-31" defaultValue="2024-02-29" style={{padding:8,width:180}} />
      <button type="reset">重置日期</button>
    </form>
    <TimelineView projectId={project.id} repository={repository} onEntitySelect={()=>{}} />
  </>;}
  const root=createRoot(host);root.render(<Dates/>);
  window.unmountVectorTimeline=()=>{root.unmount();host.remove();db.close();delete window.vectorTimeline;};
};
`;
