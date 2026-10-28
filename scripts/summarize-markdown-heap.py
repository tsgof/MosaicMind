"""Shallow ownership accounting, not additive retained sizes or a leak detector."""
import collections
import json
import re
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
    mindmap_sessions, measurement_caches, workspaces = [], [], []
    maps = []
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
            if name == 'Map':
                maps.append(i)
            if {'sessionId', 'document', 'baseline', 'history', 'future'}.issubset(props):
                mindmap_sessions.append({'id': nodes[i+nf.index('id')], 'shallowBytes': size,
                                         '_history': props['history'], '_future': props['future'], '_document': props['document']})
                for field in ['document', 'baseline', 'history', 'future', 'pending']:
                    if field in props:
                        roots['mindmap.' + field].append(props[field])
            if {'snapshotBytes', 'measurements', 'store', 'repository'}.issubset(props):
                workspaces.append({'id': nodes[i+nf.index('id')], 'shallowBytes': size, '_measurements': props['measurements']})
                roots['mindmap.workspaceMeasurements'].append(props['measurements'])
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
    def property_target(node, name):
        a = offsets[node//width]
        for e in range(a, a+nodes[node+ne]*ew, ew):
            if edge_types[edges[e+et]] == 'property' and strings[edges[e+en]] == name:
                return edges[e+to]
        return None

    def element_count(node):
        if node is None:
            return 0
        a = offsets[node//width]
        return sum(edge_types[edges[e+et]] == 'element' for e in range(a, a+nodes[node+ne]*ew, ew))

    def internal_edges(node):
        a = offsets[node//width]
        return [(strings[edges[e+en]], edges[e+to]) for e in range(a, a+nodes[node+ne]*ew, ew)
                if edge_types[edges[e+et]] == 'internal']

    def map_pairs(node):
        table = next((t for name, t in internal_edges(node) if name == 'table'), None)
        if table is None:
            return None
        slots = [(int(name), t) for name, t in internal_edges(table) if name.isdigit()]
        # These maps have string keys and object values. Reject layouts that omit
        # a scalar/Smi value rather than fabricating an entry count.
        if len(slots) % 2 or any(slots[j+1][0] != slots[j][0]+1 for j in range(0, len(slots), 2)):
            return None
        return [(slots[j][1], slots[j+1][1]) for j in range(0, len(slots), 2)]

    def string_value(node):
        kind = types[nodes[node+nt]]
        if kind == 'string':
            return strings[nodes[node+nn]]
        if kind == 'concatenated string':
            parts = dict(internal_edges(node))
            first, second = string_value(parts['first']), string_value(parts['second'])
            return None if first is None or second is None else first + second
        return None

    for workspace in workspaces:
        pairs = map_pairs(workspace.pop('_measurements'))
        workspace['measurementArrays'] = None if pairs is None else len(pairs)
        workspace['measurementTopics'] = None if pairs is None else sum(element_count(v) for _, v in pairs)
    for node in maps:
        pairs = map_pairs(node)
        if not pairs:
            continue
        first = string_value(pairs[0][0])
        if first is None or not re.match(r'^\d+:\d+:(true|false):', first):
            continue
        keys = [string_value(k) for k, _ in pairs]
        if any(k is None or not re.match(r'^\d+:\d+:(true|false):', k) for k in keys):
            continue
        measurement_caches.append({'id': nodes[node+nf.index('id')], 'entries': len(keys),
                                   'estimatedKeyAndEntryBytes': sum(len(k.encode('utf-16-le')) + 128 for k in keys)})
        roots['mindmap.measurementCache'].append(node)

    for session in mindmap_sessions:
        session['historyEntries'] = element_count(session.pop('_history'))
        session['futureEntries'] = element_count(session.pop('_future'))
        session['topics'] = element_count(property_target(session.pop('_document'), 'topics'))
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
    row['mindmap'] = {'sessions': mindmap_sessions, 'measurementCaches': measurement_caches, 'workspaces': workspaces}
    rows.append(row)
    print(json.dumps(row, ensure_ascii=False))
    del snapshot, nodes, edges, strings
