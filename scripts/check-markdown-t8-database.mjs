import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import initSqlJs from 'sql.js';
const directory = process.argv[2];
const processEvidence = JSON.parse(fs.readFileSync(path.join(directory, 'process-evidence.json'), 'utf8').replace(/^\uFEFF/, ''));
if (!/^com\.mosaicmind\.releasesmoke\.markdown20261017\.t[89]\./.test(processEvidence.appId) || !processEvidence.normalClose || !processEvidence.processRestart || processEvidence.processes[0].pid === processEvidence.processes[1].pid) throw new Error('Expected T8 isolated normal-close and real-process-restart evidence');
await import('./check-markdown-t7-database.mjs');
const expected = JSON.parse(fs.readFileSync(path.join(directory, 'resource-expected.json'), 'utf8'));
const fixtures = JSON.parse(fs.readFileSync(path.join(directory, 'resource-fixtures.json'), 'utf8'));
const databasePath = path.join(processEvidence.databaseDirectory, 'mosaicmind.db'), assetsRoot = path.join(processEvidence.databaseDirectory, 'assets');
const SQL = await initSqlJs(); const db = new SQL.Database(fs.readFileSync(databasePath));
const rows = (query, values = []) => { const statement = db.prepare(query); try { statement.bind(values); const out = []; while (statement.step()) out.push(statement.getAsObject()); return out; } finally { statement.free(); } };
const checks = [], digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const check = (name, passed) => { checks.push({ name, passed: !!passed }); if (!passed) throw new Error(name); };
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => [key, canonical(value)])) : value;
const equal = (one, two) => JSON.stringify(canonical(one)) === JSON.stringify(canonical(two));
try {
  const row = rows('SELECT n.*,hex(n.plain_text) AS text_hex,o.folder_id,o.favorite FROM notes n JOIN note_organization o ON o.note_id=n.id WHERE n.id=?', [expected.targetId])[0], content = JSON.parse(row.content_json);
  check('T8 physical entire source and index bytes, including original CRLF, leading FEFF and authorized insertions', content.source === expected.source && row.text_hex === Buffer.from(expected.source).toString('hex').toUpperCase());
  check('T8 physical complete UTF-8/BOM/EOL metadata', equal(content.textFormat, expected.textFormat));
  check('T8 complete attachment copy bytes remain usable after process restart',digest(fs.readFileSync(expected.copyPath))===expected.copyHash && fs.readFileSync(expected.copyPath).equals(fs.readFileSync(path.join(path.dirname(expected.copyPath),'重启后另存 🧩.txt'))));
  check('T8 physical project, folder and favorite independently retained', row.project_id === expected.projectId && row.folder_id === expected.folderId && !!row.favorite === expected.favorite);
  for (const [table, values] of [['asset_records', expected.assetRows], ['asset_attachments', expected.attachmentRows], ['document_resource_operations', expected.operations]]) check('T8 physical full table preservation: ' + table, equal(rows(`SELECT * FROM ${table} ORDER BY id`), values));
  check('T8 legacy material inbox remains complete after document association',equal(rows('SELECT * FROM inbox_items ORDER BY id'),expected.inboxRows));
  // SQL.js's text decoder consumes a leading FEFF. Recover TEXT from SQLite hex bytes;
  // compare every original character rather than dropping it from the expected source.
  if (expected.versions) check('T8 physical full note history preservation', equal(rows('SELECT *,hex(plain_text) AS raw_text_hex FROM note_versions WHERE note_id=? ORDER BY revision', [expected.targetId]).map(({raw_text_hex,...row})=>({...row,plain_text:Buffer.from(raw_text_hex,'hex').toString('utf8')})), expected.versions));
  if (expected.bodyReceipts) check('T8 physical full original import and body receipt preservation', equal(rows("SELECT * FROM note_operations WHERE json_extract(request_json,'$.id')=? ORDER BY operation_id", [expected.targetId]), expected.bodyReceipts));
  for (const file of [...fixtures.files, ...fixtures.cancelFiles]) check('T8 source bytes unchanged: ' + path.basename(file.filename), digest(fs.readFileSync(file.filename)) === file.hash);
  check('T8 normal close cleaned only this batch known-uncommitted completed/staging file',!fs.existsSync(path.join(assetsRoot,expected.uncommitted.id+'.bin'))&&!fs.existsSync(path.join(assetsRoot,expected.uncommitted.id+'.part'))&&!rows('SELECT id FROM document_resource_operations WHERE id=?',[expected.uncommitted.id]).length);
  const samples = [...fixtures.files, ...fixtures.cancelFiles].map(file => ({ bytes: fs.readFileSync(file.filename), hash: file.hash }));
  for (const operation of expected.operations) {
    const ownPath = path.join(assetsRoot, operation.storage_id + '.bin'); const bytes = fs.readFileSync(ownPath);
    const record = expected.assetRows.find(asset => asset.id === operation.asset_id);
    if (!/^mosaicmind-asset:\/\/[a-f0-9-]{36}$/.test(record.source)) throw new Error('Unexpected managed source identity');
    const mapped = fs.readFileSync(path.join(assetsRoot, record.source.slice('mosaicmind-asset://'.length) + '.bin'));
    check('T8 managed prepared/mapped bytes and hash match the exact original: ' + operation.name, digest(bytes) === operation.sha256 && bytes.length === operation.size && bytes.equals(mapped) && samples.some(sample => sample.hash === operation.sha256 && sample.bytes.equals(bytes)));
    check('T8 physical logical/material/storage identity and authorized document association: ' + operation.id, operation.note_id === expected.targetId && expected.attachmentRows.some(item => item.asset_id === operation.asset_id && item.note_id === operation.note_id) && record.source.startsWith('mosaicmind-asset://'));
  }
  const managed = fs.readdirSync(assetsRoot).filter(name => name.endsWith('.bin')).sort().map(name => ({ name, hash: digest(fs.readFileSync(path.join(assetsRoot, name))) }));
  check('T8 every completed file is accounted for and retained; no pending staging files', equal(managed, [...expected.managed].sort((a, b) => a.name.localeCompare(b.name))) && !fs.readdirSync(assetsRoot).some(name => name.endsWith('.part')));
  check('T8 cancelled unpublished resource files remain absent', expected.cancellation.filter(item => item.status === '已取消').every(item => !fs.existsSync(path.join(assetsRoot, item.id + '.bin')) && !fs.existsSync(path.join(assetsRoot, item.id + '.part'))));
  check('T8 no completed path was overwritten by a duplicate filename', expected.operations.filter(item => item.name === '同名.png').length === 2 && new Set(expected.operations.filter(item => item.name === '同名.png').map(item => item.sha256)).size === 2);
  check('T8 invalid inputs created no false-success material or association', !expected.assetRows.some(asset => ['损坏.png', '伪装.jpg', '主动.svg', '空.txt', '大像素.png', '超限.png', '不存在.txt'].includes(asset.original_file_name)));
  check('T8 physical SQLite integrity after normal close and actual process restart', rows('PRAGMA integrity_check')[0].integrity_check === 'ok');
  console.log(JSON.stringify({ passed: true, physicalResourceChecks: checks.length }));
} finally {
  fs.writeFileSync(path.join(directory, 'physical-resource-verification.json'), JSON.stringify({ databasePath, readOnlyPhysicalFile: true, sourceBytes: Buffer.byteLength(expected.source), sourceSha256: digest(Buffer.from(expected.source)), driverBoundary: expected.driverBoundary, checks }, null, 2)); db.close();
}
