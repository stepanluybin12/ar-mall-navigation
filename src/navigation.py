"""Процедурное ядро навигации. Координаты и длины заданы в метрах."""
import math


def validate(data):
    floors = {f['id'] for f in data['floors']}
    nodes = {n['id']: n for n in data['nodes']}
    if len(floors) != len(data['floors']) or len(nodes) != len(data['nodes']):
        raise ValueError('duplicate id')
    for n in nodes.values():
        if n['floor_id'] not in floors:
            raise ValueError('unknown floor')
        if not all(math.isfinite(n[k]) for k in ('x', 'z')):
            raise ValueError('invalid coordinate')
    pairs = set()
    for e in data['passages']:
        pair = (e['source'], e['target'])
        if pair[0] not in nodes or pair[1] not in nodes:
            raise ValueError('unknown node')
        if pair[0] == pair[1] or pair in pairs:
            raise ValueError('invalid passage')
        pairs.add(pair)
        if not math.isfinite(e['length_m']) or e['length_m'] <= 0:
            raise ValueError('invalid length')
        if e['kind'] not in ('corridor', 'stairs', 'lift'):
            raise ValueError('invalid kind')
        if nodes[pair[0]]['floor_id'] != nodes[pair[1]]['floor_id']:
            if e['kind'] == 'corridor':
                raise ValueError('invalid floor transition')
    ids = set()
    for s in data['shops']:
        if s['id'] in ids or s['node_id'] not in nodes:
            raise ValueError('invalid shop')
        ids.add(s['id'])
        if not s['name'].strip():
            raise ValueError('empty shop name')


def search_shops(shops, query):
    q = query.strip().casefold()
    if not q:
        return []
    result = []
    for shop in shops:
        if shop['active'] and q in shop['name'].casefold():
            result.append(shop['id'])
    return result


def shortest_route(data, start, goal, step_free=False):
    # data предварительно проверены validate(). Дуги ориентированные.
    ids = [n['id'] for n in data['nodes']]
    if start not in ids or goal not in ids:
        raise ValueError('unknown endpoint')
    graph = {v: [] for v in ids}
    for e in data['passages']:
        if e['enabled'] and (not step_free or e['kind'] != 'stairs'):
            graph[e['source']].append(e)
    dist = {v: math.inf for v in ids}
    previous, done = {}, set()
    dist[start] = 0
    while len(done) < len(ids):
        u = None
        for v in ids:
            if v not in done and (u is None or dist[v] < dist[u]):
                u = v
        if u is None or math.isinf(dist[u]):
            break
        done.add(u)
        if u == goal:
            break
        for edge in graph[u]:
            v = edge['target']
            candidate = dist[u] + edge['length_m']
            if candidate < dist[v]:
                dist[v], previous[v] = candidate, u
    if math.isinf(dist[goal]):
        return {'status': 'unreachable', 'path': [], 'distance_m': None}
    path, current = [], goal
    while True:
        path.append(current)
        if current == start:
            break
        current = previous[current]
    path.reverse()
    return {'status': 'ok', 'path': path, 'distance_m': dist[goal]}


def make_instructions(data, route):
    if route['status'] != 'ok':
        return [{'type': 'unreachable'}]
    nodes = {n['id']: n for n in data['nodes']}
    edges = {(e['source'], e['target']): e for e in data['passages']}
    result = []
    path = route['path']
    for i in range(len(path) - 1):
        a, b = nodes[path[i]], nodes[path[i + 1]]
        edge = edges[(a['id'], b['id'])]
        item = {'from': a['id'], 'to': b['id']}
        if a['floor_id'] != b['floor_id']:
            item.update(type='change_floor', kind=edge['kind'],
                        target_floor=b['floor_id'])
        else:
            yaw = math.degrees(math.atan2(b['x']-a['x'], b['z']-a['z'])) % 360
            item.update(type='move', length_m=edge['length_m'],
                        yaw_deg=round(yaw, 2))
        result.append(item)
    result.append({'type': 'arrived', 'node': path[-1]})
    return result
