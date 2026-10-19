import sys, json, sqlite3, pathlib, os, hashlib
out, app_id, stage = sys.argv[1:]
assert app_id.startswith(('com.mosaicmind.releasesmoke.markdown20261019.t13.run','com.mosaicmind.releasesmoke.markdown20261018.t12.source20261019'))
root = pathlib.Path(os.environ['APPDATA']) / app_id
db = sqlite3.connect((root / 'mosaicmind.db').as_uri() + '?mode=ro', uri=True)
assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
expected = json.loads((pathlib.Path(out) / 'expected.json').read_text(encoding='utf-8'))
checked=[]
def framed(domain,*fields):
    h=hashlib.sha256()
    for value in (domain,*fields):
        data=value.encode('utf-8');h.update(len(data).to_bytes(4,'big'));h.update(data)
    return h.hexdigest()
for note in expected:
    raw, revision = db.execute('SELECT content_json,revision FROM notes WHERE id=?',(note['id'],)).fetchone()
    assert raw == note['raw'], note['title']
    assert hashlib.sha256(raw.encode()).hexdigest() == note['sha256']
    history=db.execute('SELECT content_json FROM note_versions WHERE note_id=? AND revision=?',(note['id'],revision)).fetchone()
    if history: assert history[0] == raw
    checked.append({'id':note['id'],'revision':revision,'sha256':note['sha256']})
histories=[]
for id,title,raw,state,content,snapshot in db.execute('SELECT id,title,content_json,hash_state,content_hash,snapshot_hash FROM note_versions'):
    if state=='verified-v1':
        assert content==framed('mosaicmind.content-json.v1',raw)
        assert snapshot==framed('mosaicmind.snapshot.v1',title,raw)
    histories.append({'id':id,'state':state,'rawSha256':hashlib.sha256(raw.encode()).hexdigest()})
resources=[]
for id,storage,size,sha in db.execute('SELECT id,storage_id,size,sha256 FROM document_resource_operations'):
    data=(root/'assets'/(storage+'.bin')).read_bytes()
    assert len(data)==size and hashlib.sha256(data).hexdigest()==sha
    resources.append({'id':id,'storageId':storage,'bytes':size,'sha256':sha})
receipts=[]
for id,request,result in db.execute('SELECT operation_id,request_json,result_json FROM note_operations'):
    if result:
        r=json.loads(result);q=json.loads(request)
        assert r['content_json']==q['content'] and r['title']==q['title']
        if 'revision' in q: assert r['revision']==q['revision']+1
    receipts.append({'id':id,'requestSha256':hashlib.sha256(request.encode()).hexdigest(),'resultSha256':hashlib.sha256(result.encode()).hexdigest() if result else None})
journals=[]
for file in (root/'drafts-v1').glob('*.draft'):
    envelope=json.loads(file.read_bytes());payload=envelope['payload'].encode()
    assert envelope['length']==len(payload) and envelope['sha256']==hashlib.sha256(payload).hexdigest()
    journals.append({'file':file.name,'sha256':envelope['sha256']})
assert db.execute('SELECT max(version) FROM _sqlx_migrations').fetchone()[0]==15
(pathlib.Path(out)/(stage+'-physical.json')).write_text(json.dumps({'passed':True,'database':str(root/'mosaicmind.db'),'notes':checked,'histories':histories,'resources':resources,'receipts':receipts,'journals':journals,'integrity':'ok','migration':15},indent=2),encoding='utf-8')
print('physical source/history/integrity',len(checked),'passed')
