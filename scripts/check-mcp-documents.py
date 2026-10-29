"""Read-only physical check after verified isolated app exit; never opens a live/default DB."""
import hashlib
import json
import re
import sqlite3
import sys
from pathlib import Path
out = Path(sys.argv[1]).resolve()
phase = sys.argv[2]
def read(name):
    return json.loads((out / (name + '.json')).read_text(encoding='utf-8-sig'))
machine, identity, closed, fixed = read('machine'), read(phase+'-identity'), read(phase+'-process'), read('documents-fixed')
assert re.fullmatch(r'com\.mosaicmind\.releasesmoke\.mindmap20261022\.run\d{14}', machine['appId'])
assert identity['verified'] and not closed['forced'] and closed['exitCode'] == 0
assert machine['appId'] == identity['appId'] == closed['appId']
database = Path(machine['database']).resolve()
assert database.parent.name == machine['appId'] and database.name == 'mosaicmind.db'
assert str(database).lower() == str(Path(identity['database']).resolve()).lower()
assert Path(machine['executable']).resolve() == Path(closed['executable']).resolve()
db = sqlite3.connect(database.as_uri()+'?mode=ro', uri=True)
db.row_factory = sqlite3.Row
md = db.execute('SELECT content_json,revision FROM notes WHERE id=?', (fixed['markdown']['operationId'],)).fetchone()
assert md['revision'] == 1 and json.loads(md['content_json'])['source'] == fixed['markdown']['source']
mm = db.execute('SELECT snapshot_json,revision FROM mindmap_documents WHERE id=?', (fixed['map']['operationId'],)).fetchone()
assert mm['revision'] == 2
source = json.loads(mm['snapshot_json'])
assert len(source['topics']) == 17 and source['layout'] == 'right'
assert db.execute('SELECT count(*) FROM mindmap_topics WHERE map_id=?', (fixed['map']['operationId'],)).fetchone()[0] == 17
for result in [fixed['mm'], fixed['saved']]:
    receipt = db.execute('SELECT receipt_json FROM mindmap_operations WHERE operation_id=?', (result['operationId'],)).fetchone()
    assert json.loads(receipt[0]) == result['data']['mapReceipt']
    ledger = db.execute('SELECT metadata,recovery FROM application_operations WHERE operation_id=?', (result['operationId'],)).fetchone()
    assert ledger['recovery'] is None and json.loads(ledger['metadata'])['result']['state'] == 'committed'
assert (out/'exported.md').read_bytes() == fixed['markdown']['source'].encode('utf-8')
assert json.loads((out/'exported.mosaicmap').read_text(encoding='utf-8'))['document'] == source
for exported in fixed['exportTasks']:
    file = exported['data']['file']
    path = Path(file['location']).resolve()
    assert path.parent.samefile(out)
    data = path.read_bytes()
    assert file['files'][0]['sha256'] == hashlib.sha256(data).hexdigest() and file['files'][0]['size'] == len(data)
capacity = db.execute('SELECT * FROM application_operation_capacity').fetchone()
actual = db.execute('SELECT sum(archived=0),sum(archived=1),sum(length(CAST(metadata AS BLOB))+coalesce(length(CAST(result_pack AS BLOB)),0)),count(recovery),coalesce(sum(length(CAST(recovery AS BLOB))),0) FROM application_operations').fetchone()
assert tuple(capacity)[1:] == tuple(actual)
assert capacity['archived'] > 0
assert db.execute('SELECT label FROM application_principals WHERE principal_id=?',(fixed['principalId'],)).fetchone()[0]
if fixed.get('largeMapId'):
    large = json.loads(db.execute('SELECT snapshot_json FROM mindmap_documents WHERE id=?',(fixed['largeMapId'],)).fetchone()[0])
    assert len(large['topics']) == 130 and large['topics'][0]['note'] == '\u0000'*65536
assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
db.close()
print('Verified original domain receipts, exact Markdown bytes, complete map tree/index, published files and isolated physical restart.')
