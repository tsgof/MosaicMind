"""Independent read-only SQLite/WAL and physical file checks after exact-PID exit."""
import hashlib, json, os, pathlib, sqlite3, sys
output, app_id, phase = sys.argv[1:]
assert app_id.startswith('com.mosaicmind.releasesmoke.markdown20261018.t12.')
root = pathlib.Path(os.environ['APPDATA']) / app_id
db = sqlite3.connect((root / 'mosaicmind.db').as_uri() + '?mode=ro', uri=True)
db.row_factory = sqlite3.Row
assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
assert not db.execute('PRAGMA foreign_key_check').fetchall()
assert db.execute('SELECT max(version) FROM _sqlx_migrations').fetchone()[0] == max(int(p.name.split('_')[0]) for p in (pathlib.Path(__file__).resolve().parent.parent / 'src-tauri/migrations').glob('*.sql'))
tables = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
counts = {t: db.execute('SELECT count(*) FROM "' + t + '"').fetchone()[0] for t in tables}
files = []
for f in sorted((root / 'assets').glob('*')):
    if f.is_file(): files.append(dict(name=f.name, bytes=f.stat().st_size, sha256=hashlib.sha256(f.read_bytes()).hexdigest()))
expected_path = pathlib.Path(output) / 'expected.json'
if expected_path.exists() and '.target' in app_id:
    expected = json.loads(expected_path.read_text(encoding='utf-8-sig'))
    if phase in ('after-write-interrupt', 'after-rollback-interrupt'):
        assert counts['notes'] == 0 and counts['mindmap_documents'] == 0 and counts['document_backup_restores'] == 0
    else:
        assert counts['notes'] == len(expected['manifest']['tables']['notes'])
        receipt_table = 't12_receipts_offline' if phase == 'after-response-interrupt' else 'document_backup_restores'
        assert counts[receipt_table] == 1
        receipt = db.execute('SELECT * FROM "' + receipt_table + '"').fetchone()
        result = json.loads(receipt['result_json'])
        assert result['mapping'] == expected['intent']['mapping']
        assert receipt['operation_id'] == expected['restoreId']
        mapping = result['mapping']
        assert counts['mindmap_documents'] == len(expected['manifest']['tables']['mindmap_documents'])
        assert counts['mindmap_versions'] == len(expected['manifest']['tables']['mindmap_versions'])
        for old in expected['manifest']['tables']['mindmap_documents']:
            target = mapping['mindmap_documents'][old['id']]
            new = db.execute('SELECT * FROM mindmap_documents WHERE id=?', (target,)).fetchone()
            doc = json.loads(new['snapshot_json'])
            source = json.loads(old['snapshot_json'])
            assert doc['id'] == target and doc['projectId'] == mapping['projects'][source['projectId']]
            assert doc['backgroundImage'] == source['backgroundImage']
            for a,b in zip(doc['topics'],source['topics']):
                assert a['id'] == mapping['mindmap_topics'][old['id']+':'+b['id']]
                for key in ('text','note','collapsed','style','styleOverrides'): assert a[key] == b[key]
            assert len(doc['relationships']) == len(source['relationships'])
            assert db.execute('SELECT count(*) FROM mindmap_topics WHERE map_id=?',(target,)).fetchone()[0] == len(doc['topics'])
            assert db.execute('SELECT count(*) FROM mindmap_relationships WHERE map_id=?',(target,)).fetchone()[0] == len(doc['relationships'])
        def patched(raw, key, note_id):
            content = json.loads(raw)
            if content.get('format') == 'markdown':
                source = content['source'].encode('utf-16-le')
                for t in reversed(expected['manifest']['targets'][key]):
                    if t['url'].startswith('mosaicmind-resource:'):
                        old_id = t['url'].split(':', 1)[1]
                        uri = 'mosaicmind-resource:' + mapping['bindings'][note_id + ':' + old_id]
                        source = source[:t['start']*2] + uri.encode('utf-16-le') + source[t['end']*2:]
                content['source'] = source.decode('utf-16-le')
            return content
        for old in expected['manifest']['tables']['note_versions']:
            new = db.execute('SELECT * FROM note_versions WHERE id=?', (mapping['note_versions'][old['id']],)).fetchone()
            assert new is not None and new['note_id'] == mapping['notes'][old['note_id']]
            assert new['revision'] == old['revision'] and new['title'] == old['title'] and new['created_at'] == old['created_at']
            assert json.loads(new['content_json']) == patched(old['content_json'], 'note_versions:' + old['id'], old['note_id'])
        for old in expected['manifest']['tables']['notes']:
            new = db.execute('SELECT * FROM notes WHERE id=?', (mapping['notes'][old['id']],)).fetchone()
            assert new is not None and new['deleted_at'] == old['deleted_at'] and new['created_at'] == old['created_at']
            if old['id'] == expected['mainId'] and 'afterEdit' in expected:
                assert dict(new) == expected['afterEdit']
            else:
                assert new['revision'] == old['revision'] and new['title'] == old['title'] and new['updated_at'] == old['updated_at']
                assert json.loads(new['content_json']) == patched(old['content_json'], 'notes:' + old['id'], old['id'])
                if not expected['manifest']['targets']['notes:' + old['id']]: assert new['content_json'] == old['content_json']
        for table, pairs in [('note_links', [('source_note_id','notes'),('target_note_id','notes')]), ('folders',[('parent_id','folders')])]:
            for old in expected['manifest']['tables'][table]:
                new = db.execute('SELECT * FROM "'+table+'" WHERE id=?', (mapping[table][old['id']],)).fetchone()
                for field, target in pairs: assert new[field] == (mapping[target][old[field]] if old[field] is not None else None)
        for old in expected['manifest']['tables']['note_organization']:
            new = db.execute('SELECT * FROM note_organization WHERE note_id=?', (mapping['notes'][old['note_id']],)).fetchone()
            assert new['favorite'] == old['favorite'] and new['folder_id'] == mapping['folders'].get(old['folder_id'])
        for old in expected['manifest']['tables']['asset_records']:
            info = expected['intent']['assets'][old['id']]
            physical = root / 'assets' / (info['storage'] + '.bin')
            assert physical.stat().st_size == old['size_bytes']
            assert hashlib.sha256(physical.read_bytes()).hexdigest() == old['sha256']
        for h in db.execute('SELECT * FROM note_versions'):
            def framed(prefix, *values):
                out = b''
                for value in (prefix, *values):
                    b = value.encode('utf-8'); out += len(b).to_bytes(4, 'big') + b
                return hashlib.sha256(out).hexdigest()
            # SQL/T11 frames the domain and each UTF-8 field with a u32 BE byte length.
            if h['hash_state'] == 'verified-v1':
                assert h['content_hash'] == framed('mosaicmind.content-json.v1', h['content_json'])
                assert h['snapshot_hash'] == framed('mosaicmind.snapshot.v1', h['title'], h['content_json'])
db.close()
result = dict(passed=True, phase=phase, appId=app_id, database=str(root/'mosaicmind.db'), counts=counts, files=files)
(pathlib.Path(output) / ('physical-' + phase + '.json')).write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(result, ensure_ascii=False))
