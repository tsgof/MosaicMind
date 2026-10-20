"""Shallow ownership accounting, not additive retained sizes or a leak detector."""
import collections
import json
import sys
from pathlib import Path

rows = []
for filename in sys.argv[1:]:
    snapshot = json.loads(Path(filename).read_text(encoding='utf-8'))
    meta = snapshot['snapshot']['meta']
    nf, ef = meta['node_fields'], meta['edge_fields']
    nodes, edges, strings = snapshot['nodes'], snapshot['edges'], snapshot['strings']
    width, ew = len(nf), len(ef)
    nt, nn, ns, ne = (nf.index(k) for k in ['type', 'name', 'self_size', 'edge_count'])
    et, en, to = (ef.index(k) for k in ['type', 'name_or_index', 'to_node'])
    types, edge_types = meta['node_types'][nt], meta['edge_types'][et]
    totals, counts, ast, analyses, history, react = collections.Counter(), collections.Counter(), collections.Counter(), [], [], []
    offset = 0
    offsets = []
    roots = collections.defaultdict(list)
    for i in range(0, len(nodes), width):
        offsets.append(offset)
        kind, name, size = types[nodes[i+nt]], strings[nodes[i+nn]], nodes[i+ns]
        totals[kind] += size
        counts[kind] += 1
        props = {}
        for e in range(offset, offset + nodes[i+ne]*ew, ew):
            if edge_types[edges[e+et]] == 'property':
                props[strings[edges[e+en]]] = edges[e+to]
        offset += nodes[i+ne]*ew
        if kind == 'object':
            if 'type' in props:
                target = props['type']
                ast[strings[nodes[target+nn]]] += 1
            if 'ast' in props and 'tree' in props:
                analyses.append({'id': nodes[i+nf.index('id')], 'shallowBytes': size, 'properties': list(props)})
                for field in ['ast', 'tree', 'derived', 'exportTargets', 'previewKeys']:
                    if field in props:
                        roots[field].append(props[field])
            if 'done' in props and 'undone' in props:
                history.append({'id': nodes[i+nf.index('id')], 'shallowBytes': size})
                roots['commonHistory'].append(i)
            if 'memoizedProps' in props and 'stateNode' in props:
                react.append(size)
    reachable = {}
    for label, starts in roots.items():
        seen, pending = set(), list(starts)
        while pending:
            i = pending.pop()
            if i in seen:
                continue
            seen.add(i)
            kind = types[nodes[i+nt]]
            if kind == 'closure':
                continue  # Count function only, never its global/context graph.
            a = offsets[i//width]
            for e in range(a, a+nodes[i+ne]*ew, ew):
                edge_type = edge_types[edges[e+et]]
                edge_name = strings[edges[e+en]] if edge_type != 'element' and edge_type != 'hidden' else ''
                if edge_type == 'element' or edge_type == 'property' and edge_name != '__proto__' or edge_type == 'internal' and edge_name in ['elements', 'first', 'second', 'parent', 'backing_store']:
                    pending.append(edges[e+to])
        reachable[label] = {'nodes': len(seen), 'reachableDataBytes': sum(nodes[i+ns] for i in seen)}
    row = {'file': filename, 'gcDiagnostic': True, 'nodeCount': len(nodes)//width, 'shallowBytesByKind': dict(totals), 'countsByKind': dict(counts), 'typedObjectCounts': dict(ast), 'completeAnalyses': analyses, 'historyObjects': history, 'dataReachability': reachable, 'reactFibers': {'n': len(react), 'shallowBytes': sum(react)}, 'boundary': 'Reachable data sizes include owned properties/arrays/string backing; exclude prototypes and function contexts. These are overlapping reachable sizes, NOT exclusive dominator retained sizes. Browser/native backing and worker isolate are separate. Snapshot implies GC and cannot replace natural results.'}
    rows.append(row)
    print(json.dumps(row, ensure_ascii=False))
    del snapshot, nodes, edges, strings
