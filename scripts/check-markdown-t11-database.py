"""Read-only physical SQLite/WAL, private journal and resource checks after each real process."""
import sys,os,json,sqlite3,hashlib,pathlib,shutil
out,app,stage=sys.argv[1:4]
expected_migration=int(sys.argv[4]) if len(sys.argv)>4 else 14
assert expected_migration in (14,15,20)
assert app.startswith('com.mosaicmind.releasesmoke.markdown20261018.t11.run')
root=pathlib.Path(os.environ['APPDATA'])/app
expected=json.loads((pathlib.Path(out)/'expected.json').read_text(encoding='utf-8-sig'))
checks=[]
def check(name,passed):
    checks.append({'name':name,'passed':bool(passed)})
    if not passed: raise AssertionError(name)
con=sqlite3.connect((root/'mosaicmind.db').as_uri()+'?mode=ro',uri=True)
con.row_factory=sqlite3.Row
def rows(sql,args=()):return [dict(r) for r in con.execute(sql,args)]
try:
    check('physical SQLite integrity',rows('PRAGMA integrity_check')[0]['integrity_check']=='ok')
    check('exact requested native migration '+str(expected_migration),rows('SELECT max(version) AS v FROM _sqlx_migrations')[0]['v']==expected_migration)
    item=rows('SELECT * FROM notes WHERE id=?',(expected['id'],))[0]
    check('original document stays present and live',item['deleted_at'] is None)
    operation_table='t11_held_operations' if stage=='after-1' else 'note_operations'
    original_op=expected['record']['pending']['operationId']
    # The response-lost original never has a durable acknowledgment; it remains exact.
    receipt=rows(f'SELECT * FROM {operation_table} WHERE operation_id=?',(original_op,))
    check('lost restore receipt retained exactly once',len(receipt)==1)
    check('lost restore exact selected source',json.loads(receipt[0]['result_json'])['content_json']==expected['committed']['content_json'])
    journals=[]
    for file in sorted((root/'drafts-v1').glob('*.draft')):
        envelope=json.loads(file.read_bytes())
        payload=envelope['payload'].encode('utf-8')
        check('physical journal length/hash '+file.name,envelope['formatVersion']==1 and envelope['length']==len(payload) and envelope['sha256']==hashlib.sha256(payload).hexdigest())
        journals.append(json.loads(payload))
    target=pathlib.Path(out)/('physical-'+stage)
    target.mkdir(exist_ok=True)
    for file in (root/'drafts-v1').glob('*.draft'):shutil.copy2(file,target/file.name)
    if stage=='after-1':
        check('committed lost response revision',item['revision']==expected['committed']['revision'])
        check('separate durable newer draft and restore intent',any(r['pending'] and r['pending'].get('historyRestore') and r['draft']['content']==expected['record']['draft']['content'] for r in journals))
    if stage=='after-2':
        before=expected['beforeMaintenance']
        check('killed native transaction rolls back versions',rows('SELECT * FROM note_versions ORDER BY revision')==before['versions'])
        check('killed native transaction rolls back receipts',rows('SELECT * FROM note_operations ORDER BY operation_id')==before['receipts'])
        check('killed native transaction rolls back ack records',rows('SELECT * FROM note_operation_acknowledgements ORDER BY operation_id')==before['acks'])
        check('killed native transaction rolls back epoch counters',rows('SELECT * FROM note_history_state ORDER BY note_id')==before['states'])
        check('killed native transaction publishes no tombstone',not rows('SELECT * FROM note_operation_tombstones'))
    if stage in ('after-3','after-4','after-5','final'):
        check('external original remains exact',item['content_json']==expected['external']['content_json'])
        check('receipt compaction creates durable anti-replay identities',len(rows('SELECT * FROM note_operation_tombstones'))>0)
        for tomb in rows('SELECT * FROM note_operation_tombstones'):
            raw=next(r['request_json'] for r in expected['beforeMaintenance']['receipts'] if r['operation_id']==tomb['operation_id'])
            h=hashlib.sha256()
            for field in ['mosaicmind.operation.v1',raw]:
                b=field.encode('utf-8');h.update(len(b).to_bytes(4,'big'));h.update(b)
            check('framed request tombstone '+tomb['operation_id'],tomb['request_hash']==h.hexdigest() and tomb['hash_version']==1)
        for r in [expected['base']['revision'],expected['beforeBrowse']['revision']]:check('pre/selected history protected '+str(r),bool(rows('SELECT 1 FROM note_versions WHERE note_id=? AND revision=?',(expected['id'],r))))
    if stage in ('after-4','after-5','final'):
        copy=rows('SELECT * FROM notes WHERE id=?',(expected['copyId'],))[0]
        check('copy exact raw source/format/title/revision',copy==expected['savedCopy'])
        check('copy authorization full receipt remains',len(rows("SELECT * FROM note_operations WHERE json_extract(request_json,'$.kind')='recovery_copy'"))==1)
        check('copy retains legal asset associations',len(rows('SELECT * FROM asset_attachments WHERE note_id=?',(expected['copyId'],)))==len(expected['bindings']))
    for asset in expected['managed']:check('managed file bytes preserved '+asset['name'],(root/'assets'/asset['name']).read_bytes().hex()==asset['hex'])
    for v in rows('SELECT * FROM note_versions'):
        if v['hash_state']=='verified-v1':
            def framed(domain,*fields):
                h=hashlib.sha256()
                for field in (domain,*fields):
                    b=field.encode('utf-8');h.update(len(b).to_bytes(4,'big'));h.update(b)
                return h.hexdigest()
            check('exact content/snapshot hashes r'+str(v['revision']),v['content_hash']==framed('mosaicmind.content-json.v1',v['content_json']) and v['snapshot_hash']==framed('mosaicmind.snapshot.v1',v['title'],v['content_json']))
    result={'passed':True,'appId':app,'stage':stage,'checks':checks,'databaseBytes':(root/'mosaicmind.db').stat().st_size,'walBytes':(root/'mosaicmind.db-wal').stat().st_size if (root/'mosaicmind.db-wal').exists() else 0,'versions':rows('SELECT id,note_id,revision,reason,protected_until FROM note_versions ORDER BY note_id,revision'),'journalRecords':journals}
    (pathlib.Path(out)/('physical-'+stage+'.json')).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'passed':True,'checks':len(checks),'stage':stage}))
finally:con.close()
