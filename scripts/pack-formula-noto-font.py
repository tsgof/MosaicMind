"""Pack unchanged regular WOFF shards from the pinned OFL Fontsource release."""
import hashlib
import json
from pathlib import Path
import re
import sys
import tarfile

archive = Path(sys.argv[1])
expected = 'f13f07c484b7b803027da41ac0a447ffac98675a119c9641fc2ac6c1fc468096becc0381831da5a993224d8fd66d0a4b1a53d1a97e331d7258234f42236abab4'
with archive.open('rb') as file:
    if hashlib.file_digest(file, 'sha512').hexdigest() != expected:
        raise SystemExit('Expected @fontsource/noto-sans-sc@5.2.8 npm archive')

output = Path('vendor/formula-noto-sans-sc')
output.mkdir(parents=True, exist_ok=True)
segments, codepoints = [], {}
with tarfile.open(archive) as tar, (output / 'regular.woffpack').open('wb') as data:
    def read(name):
        return tar.extractfile('package/' + name).read()

    (output / 'LICENSE').write_bytes(read('LICENSE'))
    css = read('400.css').decode()
    for block in re.findall(r'@font-face \{([^}]+)\}', css):
        filename, = re.findall(r'url\(\./(files/[a-z\d-]+\.woff)\)', block)
        coverage, = re.findall(r'unicode-range: ([^;]+);', block)
        woff = read(filename)
        if woff[:4] != b'wOFF':
            raise SystemExit(f'Not WOFF: {filename}')
        offset = data.tell()
        data.write(woff)
        segment = len(segments)
        segments.append((offset, len(woff)))
        for item in coverage.split(','):
            lo, _, hi = item.removeprefix('U+').partition('-')
            # CSS selects the last face if ranges overlap.
            for codepoint in range(int(lo, 16), int(hi or lo, 16) + 1):
                codepoints[codepoint] = segment

ranges = []
for codepoint, segment in sorted(codepoints.items()):
    if ranges and codepoint == ranges[-1][1] + 1 and segment == ranges[-1][2]:
        ranges[-1][1] = codepoint
    else:
        ranges.append([codepoint, codepoint, segment])
if not ranges:
    raise SystemExit('Missing Fontsource ranges')

(output / 'index.json').write_text(json.dumps({'segments': segments, 'ranges': ranges}, separators=(',', ':')) + '\n', encoding='utf-8')
