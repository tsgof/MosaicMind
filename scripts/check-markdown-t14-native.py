import sys, json, sqlite3, pathlib, os, hashlib

out = pathlib.Path(sys.argv[1])
identity = json.loads((out / 'prelaunch-isolation.json').read_text(encoding='utf-8-sig'))
app_id = identity['appId']
assert app_id.startswith('com.mosaicmind.releasesmoke.markdown20261017.t9.run')
root = pathlib.Path(os.environ['APPDATA']) / app_id
db_path = root / 'mosaicmind.db'
db = sqlite3.connect(db_path.as_uri() + '?mode=ro', uri=True)
checks = []
def check(name, condition):
    checks.append({'name': name, 'passed': bool(condition)})
    assert condition, name
def sha(data):
    return hashlib.sha256(data).hexdigest()
def framed(domain, *fields):
    digest = hashlib.sha256()
    for value in (domain, *fields):
        data = value.encode('utf-8'); digest.update(len(data).to_bytes(4, 'big')); digest.update(data)
    return digest.hexdigest()

expected = json.loads((out / 'native-expected.json').read_text(encoding='utf-8'))
check('physical SQLite integrity', db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok')
check('physical foreign keys', not db.execute('PRAGMA foreign_key_check').fetchall())
for note in expected['notes']:
    row = db.execute('SELECT title,content_json,plain_text,revision FROM notes WHERE id=?', (note['id'],)).fetchone()
    check('full raw JSON/index/revision ' + note['id'], row == (note['title'], note['content_json'], note['plain_text'], note['revision']))
for file in ['正常关闭前 原文.md', '新进程重开 原文.md']:
    check('real Save original UTF-8 bytes ' + file, sha((out / file).read_bytes()) == expected['originalSha256'])
check('original real Open file unchanged', sha(pathlib.Path(expected['inputFile']).read_bytes()) == expected['originalSha256'])
resources = []
for operation, asset, storage, size, digest in db.execute('SELECT id,asset_id,storage_id,size,sha256 FROM document_resource_operations'):
    source = db.execute('SELECT source FROM asset_records WHERE id=?', (asset,)).fetchone()[0]
    actual_storage = source.removeprefix('mosaicmind-asset://')
    data = (root / 'assets' / (actual_storage + '.bin')).read_bytes()
    check('actual operation/asset/source/storage bytes ' + operation, len(data) == size and sha(data) == digest)
    resources.append({'operationId': operation, 'assetId': asset, 'preparedStorageId': storage, 'actualStorageId': actual_storage, 'bytes': size, 'sha256': digest})
history_count = 0
for title, raw, state, content_hash, snapshot_hash in db.execute('SELECT title,content_json,hash_state,content_hash,snapshot_hash FROM note_versions'):
    if state == 'verified-v1':
        check('verified content framed SHA ' + str(history_count), content_hash == framed('mosaicmind.content-json.v1', raw))
        check('verified snapshot framed SHA ' + str(history_count), snapshot_hash == framed('mosaicmind.snapshot.v1', title, raw))
    history_count += 1
receipt_count = 0
for operation, request, result in db.execute('SELECT operation_id,request_json,result_json FROM note_operations'):
    if result:
        q, r = json.loads(request), json.loads(result)
        check('fixed request/exact receipt body ' + operation, q['content'] == r['content_json'] and q['title'] == r['title'])
        if 'revision' in q:
            check('receipt expectedRevision ' + operation, r['revision'] == q['revision'] + 1)
    receipt_count += 1
journals = []
for file in (root / 'drafts-v1').glob('*.draft'):
    envelope = json.loads(file.read_bytes()); payload = envelope['payload'].encode('utf-8'); record = json.loads(payload)
    check('private checkpoint exact length/SHA ' + file.name, envelope['length'] == len(payload) and envelope['sha256'] == sha(payload))
    journals.append({'file': file.name, 'generation': record['generation'], 'localVersion': record['localVersion'], 'committedVersion': record['committedVersion'], 'pending': record.get('pending') is not None, 'sha256': envelope['sha256']})
result = {'passed': True, 'database': str(db_path), 'checks': checks, 'notes': len(expected['notes']), 'histories': history_count, 'receipts': receipt_count, 'resources': resources, 'journals': journals, 'mode': 'Direct physical SQLite/WAL read-only after both application processes exited'}
(out / 'physical-native.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
print('native physical checks:', len(checks), 'passed')
