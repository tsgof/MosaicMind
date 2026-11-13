"""Read physical SQLite including its WAL after each terminated process; never seeds UI data."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import sys

output, app_id, stage = sys.argv[1:4]
expected_migration = int(sys.argv[4]) if len(sys.argv) > 4 else 13
assert expected_migration in (13, 14, 15, 20)
assert app_id.startswith('com.mosaicmind.releasesmoke.markdown20261017.t10.run')
out = Path(output)
identity = json.loads((out / 'phase-1-identity.json').read_text(encoding='utf-8-sig'))
assert identity['verified'] and identity['appId'] == app_id
root = Path(os.environ['APPDATA']) / app_id
assert Path(identity['database']).resolve() == (root / 'mosaicmind.db').resolve()
assert Path(identity['journalDirectory']).resolve() == (root / 'drafts-v1').resolve()
expected = json.loads((out / 'expected.json').read_text(encoding='utf-8-sig'))
db = sqlite3.connect((root / 'mosaicmind.db').as_uri() + '?mode=ro', uri=True)
db.row_factory = sqlite3.Row
checks = []

def check(name, passed):
    checks.append({'name': name, 'passed': bool(passed)})
    assert passed, name

def rows(query, params=()):
    return [dict(r) for r in db.execute(query, params)]

def note(id):
    return rows('SELECT * FROM notes WHERE id=?', (id,))[0]

def same_content(row, content):
    return json.loads(row['content_json']) == content and row['plain_text'].encode('utf-8') == content['source'].encode('utf-8')

try:
    check('physical SQLite integrity including WAL is ok', rows('PRAGMA integrity_check')[0]['integrity_check'] == 'ok')
    check('exact requested native migration '+str(expected_migration), rows('SELECT max(version) AS v FROM _sqlx_migrations')[0]['v'] == expected_migration)
    records = {}
    snapshot_dir = out / ('physical-' + stage)
    snapshot_dir.mkdir(exist_ok=True)
    journal_files = []
    for file in sorted((root / 'drafts-v1').glob('*.draft')):
        raw = file.read_bytes()
        envelope = json.loads(raw)
        payload = envelope['payload'].encode('utf-8')
        check('physical checkpoint full checksum and length ' + file.name, envelope['formatVersion'] == 1 and envelope['length'] == len(payload) and envelope['sha256'] == hashlib.sha256(payload).hexdigest())
        record = json.loads(payload)
        if record['sessionId'] not in records or records[record['sessionId']]['generation'] < record['generation']:
            records[record['sessionId']] = record
        shutil.copyfile(file, snapshot_dir / file.name)
        journal_files.append({'name': file.name, 'sha256': hashlib.sha256(raw).hexdigest(), 'size': len(raw)})
    for file in (root / 'drafts-v1').glob('*.part'):
        shutil.copyfile(file, snapshot_dir / file.name)
    quarantined = root / 'drafts-v1' / 'quarantine'
    if quarantined.exists():
        for file in quarantined.iterdir():
            if file.is_file():
                shutil.copyfile(file, snapshot_dir / file.name)
    check('all UI-imported managed resource bytes survive', all((root / 'assets' / f['name']).read_bytes().hex() == f['hex'] for f in expected['managed']))
    check('all original selected source files stay byte identical', all(hashlib.sha256(Path(f['filename']).read_bytes()).hexdigest() == f['hash'] for f in expected['resourceFiles']))
    original = note(expected['originalId'])
    if stage == 'after-1':
        check('physical committed body is the older immutable request', same_content(original, expected['record']['pending']['draft']['content']))
        check('physical newest checkpoint retains later exact draft', records[expected['record']['sessionId']]['draft'] == expected['latest'])
        receipt = rows('SELECT * FROM t10_held_operations WHERE operation_id=?', (expected['record']['pending']['operationId'],))
        check('original operation receipt exists once even though startup read is faulted', len(receipt) == 1)
        check('original receipt result is exact committed revision', json.loads(receipt[0]['result_json'])['revision'] == expected['committed']['revision'] == original['revision'])
        # These are corruption fixtures, not recovery data. Startup must isolate and retain them.
        valid = next((root / 'drafts-v1').glob('*.draft'))
        shutil.copyfile(valid, root / 'drafts-v1' / 'duplicate-identity.draft')
        (root / 'drafts-v1' / 'truncated.draft').write_bytes(b'{"formatVersion":')
        (root / 'drafts-v1' / 'unknown-format.draft').write_bytes(b'{"formatVersion":999}')
    else:
        receipt = rows('SELECT * FROM note_operations WHERE operation_id=?', (expected['record']['pending']['operationId'],))
        check('original committed operation still has exactly one unchanged receipt', len(receipt) == 1 and json.loads(receipt[0]['result_json'])['revision'] == expected['committed']['revision'])
        check('newer original database content was never overwritten by recovery', original['content_json'] == expected['external']['content_json'])
        check('corrupt/truncated/duplicate records are quarantined with original evidence', quarantined.exists() and len(list(quarantined.iterdir())) == 3)
        if 'copyId' in expected:
            copy = note(expected['copyId'])
            if stage == 'after-3':
                check('recovery handoff durable before UI, without recovered body auto-save', json.loads(copy['content_json'])['source'] == '' and records[expected['copyRecord']['sessionId']]['draft']['content'] == expected['conflictRecord']['draft']['content'])
            else:
                check('explicitly saved managed copy has exact source, format and Unicode bytes', same_content(copy, expected['conflictRecord']['draft']['content']))
            associations = rows('SELECT asset_id FROM asset_attachments WHERE note_id=? ORDER BY asset_id', (expected['copyId'],))
            check('copy inherits exactly the authorized original resource IDs', [r['asset_id'] for r in associations] == sorted(r['asset_id'] for r in expected['bindings']))
        if 'deletedId' in expected:
            check('deleted original is never revived', note(expected['deletedId'])['deleted_at'] is not None)
        if 'deletedCopyId' in expected:
            check('deleted-document recovery copy preserves complete LF/BOM/FEFF/trailing-newline semantics', same_content(note(expected['deletedCopyId']), expected['deletedRecord']['draft']['content']))
        if stage == 'final':
            check('exactly two safe copy operations, no duplicate documents', len(rows("SELECT * FROM note_operations WHERE json_extract(request_json,'$.kind')='recovery_copy'")) == 2 and len(rows('SELECT id FROM notes')) == 4)
            for id, revision in [(expected['copyId'], 2), (expected['deletedCopyId'], 2), (expected['originalId'], expected['external']['revision'])]:
                check('no duplicate history/revision after repeated recovery ' + id, note(id)['revision'] == revision and len(rows('SELECT * FROM note_versions WHERE note_id=?', (id,))) == revision)
            check('unconfirmed absent/conflicting operations remain in private recovery records', expected['conflictRecord']['sessionId'] in records and records[expected['conflictRecord']['sessionId']]['pending'] is not None and expected['deletedRecord']['sessionId'] in records)
            check('original resource operations retained exactly', rows('SELECT * FROM document_resource_operations WHERE note_id=? ORDER BY id', (expected['originalId'],)) == expected['bindings'])
    tables = [r['name'] for r in rows("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    business = {t: rows('SELECT * FROM "' + t.replace('"', '""') + '" ORDER BY rowid') for t in tables}
    (snapshot_dir / 'sqlite.json').write_text(json.dumps(business, ensure_ascii=False, indent=2, default=lambda value: {'sqliteBlobHex': value.hex()} if isinstance(value, bytes) else str(value)), encoding='utf-8')
    (out / ('physical-' + stage + '.json')).write_text(json.dumps({'passed': True, 'database': str(root / 'mosaicmind.db'), 'journalDirectory': str(root / 'drafts-v1'), 'checks': checks, 'journalFiles': journal_files, 'records': list(records.values())}, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'passed': True, 'stage': stage, 'checks': len(checks)}))
finally:
    db.close()
