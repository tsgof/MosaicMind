import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import initSqlJs from 'sql.js';

const directory = process.argv[2];
if (!directory) throw new Error('Expected isolated evidence directory');
const processes = JSON.parse(fs.readFileSync(path.join(directory, 'process-evidence.json'), 'utf8').replace(/^\uFEFF/, ''));
if (!/^com\.mosaicmind\.releasesmoke\.markdown(?:20261016\.t6|20261017\.t[789])\./.test(processes.appId) || !processes.normalClose || !processes.processRestart || processes.processes.length !== 2 || processes.processes[0].pid === processes.processes[1].pid) throw new Error('Expected verified isolation and genuine process restart');
const expected = JSON.parse(fs.readFileSync(path.join(directory, 'expected.json'), 'utf8'));
const organization = JSON.parse(fs.readFileSync(path.join(directory, 'organization-expected.json'), 'utf8'));
const databasePath = path.join(processes.databaseDirectory, 'mosaicmind.db');
const SQL = await initSqlJs();
const db = new SQL.Database(fs.readFileSync(databasePath)); // physical file read only; all SQL stays in memory
const rows = (query, parameters = []) => {
  const statement = db.prepare(query);
  try { statement.bind(parameters); const result = []; while (statement.step()) result.push(statement.getAsObject()); return result; }
  finally { statement.free(); }
};
const check = (name, passed) => { checks.push({ name, passed: !!passed }); if (!passed) throw new Error(name); };
const checks = [];
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)])) : value;
const equal = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
try {
  check('physical SQLite integrity', rows('PRAGMA integrity_check')[0].integrity_check === 'ok');
  const main = rows('SELECT content_json,plain_text FROM notes WHERE id=?', [expected.id])[0];
  check('physical complete Markdown source and derived index', JSON.parse(main.content_json).source === expected.source && main.plain_text === expected.source);
  check('physical textFormat', JSON.stringify(JSON.parse(main.content_json).textFormat) === JSON.stringify(expected.textFormat));
  check('physical legacy TipTap content', JSON.stringify(JSON.parse(rows('SELECT content_json FROM notes WHERE id=?', [expected.legacyId])[0].content_json)) === JSON.stringify(expected.legacyEdited));
  check('physical organization relations', equal(rows('SELECT note_id,folder_id,favorite FROM note_organization ORDER BY note_id'), organization.metadata));
  check('physical folders and project scope', equal(rows('SELECT id,project_id,parent_id,name,deleted_at FROM folders ORDER BY id'), organization.folders));
  check('physical appearance settings', JSON.stringify(JSON.parse(rows('SELECT value_json FROM app_settings WHERE key=?', ['markdown.editor.appearance.v1'])[0].value_json)) === JSON.stringify(expected.appearance));
  const ui = rows('SELECT * FROM notes WHERE id=?', [organization.uiId])[0];
  check('physical UI-created and restored content', ui.deleted_at === null && JSON.parse(ui.content_json).source === 'T6 UI 已保存 English 中文 🧩 %_\\' && ui.plain_text === 'T6 UI 已保存 English 中文 🧩 %_\\');
  const project = rows('SELECT * FROM notes WHERE id=?', [organization.projectNoteId])[0];
  check('physical UI project content and association', project.project_id === organization.projectId && JSON.parse(project.content_json).source === '项目独有中文 🧩');
  check('physical new UI document textFormat values', [ui, project].every(row => equal(JSON.parse(row.content_json).textFormat, { encoding: 'utf-8', bom: false, eol: 'lf' })));
  check('physical prepared pagination samples', organization.preparedFixtures.pagination.every((id, index) => {
    const row = rows('SELECT content_json,plain_text FROM notes WHERE id=?', [id])[0];
    return row.plain_text === '分页样本 ' + index && JSON.parse(row.content_json).source === row.plain_text;
  }));
  check('physical damaged record untouched', rows('SELECT content_json FROM notes WHERE id=?', [organization.preparedFixtures.damaged.id])[0].content_json === organization.preparedFixtures.damaged.raw);
  const defaultBinary = fs.readFileSync('src-tauri/target/release/mosaicmind.exe');
  check('ordinary Release output restored to default identifier', defaultBinary.includes(Buffer.from('com.mosaicmind.desktop')) && !defaultBinary.includes(Buffer.from(processes.appId)));
  console.log(JSON.stringify({ passed: true, checks: checks.length }));
} finally {
  fs.writeFileSync(path.join(directory, 'physical-sqlite-verification.json'), JSON.stringify({ databasePath, readOnlyPhysicalFile: true, checks,
    sourceBytes: Buffer.byteLength(expected.source), sourceSha256: crypto.createHash('sha256').update(expected.source).digest('hex'),
    isolatedExecutableSha256: crypto.createHash('sha256').update(fs.readFileSync(processes.executable)).digest('hex'),
  }, null, 2));
  db.close();
}
