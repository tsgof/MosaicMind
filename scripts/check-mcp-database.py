"""Read-only physical verification after the isolated MCP process has normally exited."""
import json
import re
import sqlite3
import sys
from pathlib import Path

out = Path(sys.argv[1]).resolve()
read = lambda name: json.loads((out / (name + '.json')).read_text(encoding='utf-8-sig'))
machine, identity, closed = read('machine'), read('features-identity'), read('features-process')
assert re.fullmatch(r'com\.mosaicmind\.releasesmoke\.mindmap20261022\.run\d{14}', machine['appId'])
assert identity['verified'] and closed['forced'] is False and closed['exitCode'] == 0
assert machine['appId'] == identity['appId'] == closed['appId']
assert machine['database'].lower() == identity['database'].lower()
database = Path(machine['database']).resolve()
assert database.parent.name == machine['appId'] and database.name == 'mosaicmind.db'
assert Path(machine['executable']).resolve() == Path(closed['executable']).resolve()
db = sqlite3.connect(database.as_uri() + '?mode=ro', uri=True)
db.row_factory = sqlite3.Row
notes = db.execute('SELECT * FROM notes').fetchall()
assert len(notes) == 3
main = next(n for n in notes if n['title'] == 'MCP synthetic')
assert main['revision'] == 3
assert json.loads(main['content_json'])['source'] == '# DUO synthetic 🧩  \r\né\r\n```unknown\r\nraw\r\n```\r\n'
legacy = next(n for n in notes if n['title'] == 'Synthetic legacy fixture')
assert legacy['revision'] == 1 and json.loads(legacy['content_json'])['type'] == 'doc'
copy = next(n for n in notes if 'Markdown' in n['title'])
assert copy['revision'] == 1 and json.loads(copy['content_json'])['format'] == 'markdown'
assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
db.close()
print('Read-only physical SQLite: 3 notes; exact CRLF/Unicode; revision 3; original legacy retained; new Markdown copy; integrity ok')
