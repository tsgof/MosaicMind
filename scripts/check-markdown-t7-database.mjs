import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import initSqlJs from 'sql.js';

const directory = process.argv[2];
const processes = JSON.parse(fs.readFileSync(path.join(directory, 'process-evidence.json'), 'utf8').replace(/^\uFEFF/, ''));
if (!/^com\.mosaicmind\.releasesmoke\.markdown20261017\.t[789]\./.test(processes.appId) || !processes.normalClose || !processes.processRestart || processes.processes.length !== 2 || processes.processes[0].pid === processes.processes[1].pid) throw new Error('Expected isolated T7 genuine process restart evidence');
await import('./check-markdown-t6-database.mjs'); // inherited 13 physical checks remain independent
const expected = JSON.parse(fs.readFileSync(path.join(directory, 'import-expected.json'), 'utf8'));
const fixtures = JSON.parse(fs.readFileSync(path.join(directory, 'import-fixtures.json'), 'utf8'));
const SQL = await initSqlJs();
const databasePath = path.join(processes.databaseDirectory, 'mosaicmind.db');
const db = new SQL.Database(fs.readFileSync(databasePath)); // never write the physical database
const rows = (query, values = []) => { const s = db.prepare(query); try { s.bind(values); const out = []; while (s.step()) out.push(s.getAsObject()); return out; } finally { s.free(); } };
const checks = [];
const check = (name, passed) => { checks.push({ name, passed: !!passed }); if (!passed) throw new Error(name); };
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
try {
  for (const item of expected.imports) {
    const row = rows('SELECT n.*,hex(n.plain_text) AS text_hex,o.folder_id,o.favorite FROM notes n JOIN note_organization o ON o.note_id=n.id WHERE n.id=?', [item.id])[0];
    const content = JSON.parse(row.content_json);
    check('physical T7 full source/index/format/target: ' + path.basename(item.filename), content.source === item.source && row.text_hex === Buffer.from(item.source).toString('hex').toUpperCase() && JSON.stringify(content.textFormat) === JSON.stringify(item.textFormat) && row.project_id === item.projectId && row.folder_id === item.folderId && !!row.favorite === item.favorite);
    check('physical original import receipt remains exact: ' + path.basename(item.filename), JSON.parse(JSON.parse(rows('SELECT result_json FROM note_operations WHERE operation_id=?', [item.id])[0].result_json).content_json).source === item.originalSource);
    check('source disk bytes unchanged since UI import/retry: ' + path.basename(item.filename), digest(fs.readFileSync(item.filename)) === item.fileSha256);
  }
  check('failed files produced no document', rows("SELECT id FROM notes WHERE title IN ('混合换行','错误类型','超限','不存在')").length === 0);
  check('cancellation accurately reports every committed file', rows("SELECT id FROM notes WHERE title LIKE '取消-%'").length === expected.cancellation.length && expected.cancellation.every(item => { const row = rows('SELECT * FROM notes WHERE id=?', [item.id])[0]; return row.project_id === item.projectId && JSON.parse(row.content_json).source === item.source; }));
  check('all selected original files unchanged except explicit harness encoding repair', fixtures.files.every(file => { const bytes = fs.readFileSync(file.filename); return file.repairedHex ? bytes.toString('hex') === file.repairedHex : file.originalHex === null ? digest(bytes) === file.originalSha256 : bytes.toString('hex') === file.originalHex; }));
  check('cancelled batch source files unchanged', fixtures.cancelFiles.every((filename, i) => fs.readFileSync(filename, 'utf8') === '取消样本 ' + i));
  check('physical SQLite integrity after import and genuine restart', rows('PRAGMA integrity_check')[0].integrity_check === 'ok');
  console.log(JSON.stringify({ passed: true, t7PhysicalChecks: checks.length }));
} finally {
  fs.writeFileSync(path.join(directory, 'physical-import-verification.json'), JSON.stringify({ checks, databasePath, readOnlyPhysicalFile: true, driverBoundary: expected.driverBoundary, imports: expected.imports.map(i => ({ id: i.id, sourceBytes: Buffer.byteLength(i.source), sourceSha256: digest(Buffer.from(i.source)), originalFileSha256: i.fileSha256 })) }, null, 2)); db.close();
}
