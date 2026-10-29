"""Read-only physical verification after gates runner closes the exact isolated process."""
import json
import re
import sqlite3
import sys
from pathlib import Path

out = Path(sys.argv[1]).resolve()
phase = sys.argv[2]
read = lambda n: json.loads((out / (n + '.json')).read_text(encoding='utf-8-sig'))
machine, identity, closed = read('machine'), read(phase+'-identity'), read(phase+'-process')
assert re.fullmatch(r'com\.mosaicmind\.releasesmoke\.mindmap20261022\.run\d{14}', machine['appId'])
assert identity['verified'] and not closed['forced'] and closed['exitCode'] == 0
assert machine['appId'] == identity['appId'] == closed['appId']
assert machine['database'].lower() == identity['database'].lower()
assert Path(machine['executable']).resolve() == Path(closed['executable']).resolve()
dbpath = Path(machine['database']).resolve()
assert dbpath.parent.name == machine['appId'] and dbpath.name == 'mosaicmind.db'
db = sqlite3.connect(dbpath.as_uri()+'?mode=ro',uri=True)
fixed_name = phase+'-fixed' if (out/(phase+'-fixed.json')).exists() else 'gates-fixed'
fixed = read(fixed_name)
for name in [fixed_name,'gates-lost']:
    if not (out / (name+'.json')).exists(): continue
    f = read(name)
    row = db.execute('SELECT content_json,revision FROM notes WHERE id=?',(f['args']['operationId'],)).fetchone()
    assert row and json.loads(row[0])['source'] == f.get('expectedSource',f['args']['source'])
    assert row[1] == f.get('expectedRevision',1)
    metadata, recovery = db.execute('SELECT metadata,recovery FROM application_operations WHERE operation_id=?',(f['args']['operationId'],)).fetchone()
    assert json.loads(metadata)['phase'] == 'settled' and recovery is None
if (out/'gates-host-results.json').exists():
    for host in read('gates-host-results'):
        row = db.execute('SELECT content_json,revision FROM notes WHERE id=?',(host['noteId'],)).fetchone()
        assert host['passed'] and row[1] == 3 and json.loads(row[0])['source'] == host['source']
        metadata, recovery = db.execute('SELECT metadata,recovery FROM application_operations WHERE operation_id=?',(host['operationId'],)).fetchone()
        assert json.loads(metadata)['phase'] == 'settled' and recovery is None
        metadata, recovery = db.execute('SELECT metadata,recovery FROM application_operations WHERE operation_id=?',(host['lostSave'],)).fetchone()
        assert json.loads(metadata)['phase'] == 'settled' and recovery is None
if phase == 'budget':
    assert db.execute('SELECT active FROM application_operation_capacity').fetchone()[0] == 4096
    assert db.execute('SELECT archived FROM application_operation_capacity').fetchone()[0] >= 1
    assert db.execute("SELECT count(*) FROM notes WHERE title='Must not exist'").fetchone()[0] == 0
if phase.startswith('close-'):
    f = read('close-original-intent')
    row = db.execute('SELECT content_json,revision FROM notes WHERE id=?',(f['args']['operationId'],)).fetchone()
    metadata, recovery = db.execute('SELECT metadata,recovery FROM application_operations WHERE operation_id=?',(f['args']['operationId'],)).fetchone()
    if row:
        assert row[1] == 1 and json.loads(row[0])['source'] == f['args']['source']
    else:
        assert recovery is not None, 'unsubmitted fixed create must remain recoverable'
        assert json.loads(recovery)['args'] == f['args']
    if phase == 'close-reopen':
        assert row and f['recovered'] and json.loads(metadata)['phase'] == 'settled' and recovery is None
assert db.execute('PRAGMA integrity_check').fetchone()[0]=='ok'
db.close()
print('Read-only physical verification: exact synthetic source/revision, original task settled, recovery cleared, integrity ok')
