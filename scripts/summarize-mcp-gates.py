"""Summarize raw gate observations; never treats memory samples as proof of no leaks."""
import json
import math
import sys
from pathlib import Path

def load(p):
    return json.loads(p.read_text(encoding='utf-8-sig'))

def quantile(values, p):
    return sorted(values)[max(0, math.ceil(len(values)*p)-1)]

for argument in sys.argv[1:]:
    root = Path(argument)
    result = {'evidence': str(root), 'phases': {}}
    for f in sorted(root.glob('*-mcp-checks.json')):
        checks = load(f)
        phase = f.name.removesuffix('-mcp-checks.json')
        result['phases'][phase] = {
            'passed': sum(bool(c['passed']) for c in checks),
            'failed': sum(not c['passed'] for c in checks),
        }
        process_file = root/(phase+'-process.json')
        close_file = root/(phase+'-close-outcome.json')
        result['phases'][phase]['completedProcessAndPhysicalCheck'] = process_file.exists() and (root/(phase+'-physical.log')).exists()
        if close_file.exists(): result['phases'][phase]['normalClose'] = load(close_file)
    if (root/'resources-latency.json').exists():
        raw = load(root/'resources-latency.json')
        values = raw['durationsMs']
        result['latency'] = {k: raw[k] for k in ['metric','requestedMinutes','elapsedMs','rounds']}
        result['latency'].update(reads=raw['rounds']*8, p50Ms=quantile(values,.5),
                                 p95Ms=quantile(values,.95), p99Ms=quantile(values,.99), maxMs=max(values))
    if (root/'resources-samples.json').exists():
        samples = load(root/'resources-samples.json')
        result['memory'] = {
            'samples': len(samples),
            'firstLastJsBytes': [s['heap']['usedSize'] for s in [samples[0],samples[-1]]],
            'firstLastPrivateBytes': [sum(p['PrivateMemorySize64'] for p in s['processes']) for s in [samples[0],samples[-1]]],
            'caveat': 'Natural observations; app + WebView descendants + eight bridges; no forced GC. No leak attribution or stable-memory claim.',
        }
    if (root/'release-process-samples.json').exists():
        samples = load(root/'release-process-samples.json')
        result['release'] = {'cycles': samples[-1]['cycle'], 'first': samples[0], 'last': samples[-1]}
    (root/'gates-summary.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(result,ensure_ascii=False))
