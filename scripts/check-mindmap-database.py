import json, os, pathlib, sqlite3, sys
out, app_id, phase = sys.argv[1:]
assert app_id.startswith('com.mosaicmind.releasesmoke.mindmap20261022.run')
machine = json.loads(pathlib.Path(out, 'machine.json').read_text(encoding='utf-8-sig'))
database = pathlib.Path(os.environ['APPDATA'], app_id, 'mosaicmind.db')
assert str(database).lower() == machine['database'].lower()
db = sqlite3.connect(database.as_uri() + '?mode=ro', uri=True)
assert db.execute('pragma integrity_check').fetchone()[0] == 'ok'
assert not db.execute('pragma foreign_key_check').fetchall()
for map_id, raw in db.execute('select id,snapshot_json from mindmap_documents'):
    d = json.loads(raw)
    topics = [json.loads(row[0]) for row in db.execute('select data_json from mindmap_topics where map_id=?', (map_id,))]
    relationships = [json.loads(row[0]) for row in db.execute('select data_json from mindmap_relationships where map_id=?', (map_id,))]
    assert sorted(topics, key=lambda t:t['id']) == sorted(d['topics'], key=lambda t:t['id'])
    assert sorted(relationships, key=lambda r:r['id']) == sorted(d['relationships'], key=lambda r:r['id'])
    assert sum(t['role']=='main' for t in topics) == 1
result = {'passed':True,'phase':phase,'maps':db.execute('select count(*) from mindmap_documents').fetchone()[0], 'topics':db.execute('select count(*) from mindmap_topics').fetchone()[0], 'receipts':db.execute('select count(*) from mindmap_operations').fetchone()[0], 'checkpoints':db.execute('select count(*) from mindmap_checkpoints').fetchone()[0], 'notes':db.execute('select count(*) from notes').fetchone()[0]}
if phase == 'natural-soak':
    expected = json.loads(pathlib.Path(out, 'soak-pre-close.json').read_text(encoding='utf-8'))
    assert expected['editing'], 'Normal close must exercise an actual unconfirmed editor draft'
    final = json.loads(db.execute('select snapshot_json from mindmap_documents where id=?', (expected['mapId'],)).fetchone()[0])
    assert next(t for t in final['topics'] if t['id'] == final['rootId'])['text'] == expected['expectedText']
    assert result['checkpoints'] == 0, 'Successful close must acknowledge/clear the synthetic saved checkpoints'
    result['guardedCloseDraftPersisted'] = True
pathlib.Path(out, phase+'-physical.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
print(json.dumps(result))
