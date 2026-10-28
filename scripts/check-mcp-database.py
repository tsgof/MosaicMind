"""Read-only physical verification after the isolated MCP process has normally exited."""
import json
import re
import sqlite3
import sys
from pathlib import Path

out = Path(sys.argv[1]).resolve()
read = lambda name: json.loads((out / (name + '.json')).read_text(encoding='utf-8-sig'))
phase = sys.argv[2] if len(sys.argv)>2 else 'features'
machine, identity, closed = read('machine'), read(phase+'-identity'), read(phase+'-process')
assert re.fullmatch(r'com\.mosaicmind\.releasesmoke\.mindmap20261022\.run\d{14}', machine['appId'])
assert identity['verified'] and closed['forced'] is (phase == 'crash-ready')
if phase != 'crash-ready': assert closed['exitCode'] == 0
assert machine['appId'] == identity['appId'] == closed['appId']
assert machine['database'].lower() == identity['database'].lower()
database = Path(machine['database']).resolve()
assert database.parent.name == machine['appId'] and database.name == 'mosaicmind.db'
assert Path(machine['executable']).resolve() == Path(closed['executable']).resolve()
db = sqlite3.connect(database.as_uri() + '?mode=ro', uri=True)
db.row_factory = sqlite3.Row
notes = db.execute('SELECT * FROM notes').fetchall()
hosts = read('mcp-host-results') if (out/'mcp-host-results.json').exists() else []
fixed = read('mcp-persistent-intents')
assert len(notes) == 3 + sum(1 + int(bool(h.get('copyNoteId'))) for h in hosts if h['passed']) + int(fixed.get('pendingCommitted', False))
if fixed.get('pendingOperation'):
    task = json.loads(db.execute('SELECT metadata FROM application_operations WHERE operation_id=?',(fixed['pendingOperation'],)).fetchone()[0])
    assert task['phase'] == ('settled' if fixed.get('pendingCommitted') else 'running' if phase == 'crash-ready' else 'awaiting_user')
if fixed.get('pendingCommitted'):
    recovered = next(n for n in notes if n['id'] == fixed['pendingOperation'])
    assert recovered['revision'] == 1 and json.loads(recovered['content_json'])['format'] == 'markdown'
for h in hosts:
    if not h['passed']: continue
    n = next(n for n in notes if n['id'] == h['noteId'])
    assert n['revision'] == 2 and json.loads(n['content_json'])['source'] == h['source']
    if h.get('copyNoteId'):
        c = next(n for n in notes if n['id'] == h['copyNoteId'])
        assert c['revision'] == 1 and json.loads(c['content_json'])['format'] == 'markdown'
main = next(n for n in notes if n['title'] == 'MCP synthetic')
assert main['revision'] == 3
assert json.loads(main['content_json'])['source'] == '# DUO synthetic 🧩  \r\né\r\n```unknown\r\nraw\r\n```\r\n'
legacy = next(n for n in notes if n['title'] == 'Synthetic legacy fixture')
assert legacy['revision'] == 1 and json.loads(legacy['content_json'])['type'] == 'doc'
copy = next(n for n in notes if 'Markdown' in n['title'])
assert copy['revision'] == 1 and json.loads(copy['content_json'])['format'] == 'markdown'
assert db.execute("SELECT count(*) FROM application_operations WHERE recovery IS NOT NULL AND json_extract(metadata,'$.phase')='settled'").fetchone()[0] == 0
assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
db.close()
print('Read-only physical SQLite: base + successful host notes; exact CRLF/Unicode; revision 3; original legacy retained; new Markdown copy; integrity ok')
