import json
from pathlib import Path
from src.navigation import validate, search_shops, shortest_route, make_instructions

data = json.loads((Path(__file__).parent / 'data/mall.json').read_text())
validate(data)
output = {'search': search_shops(data['shops'], ' КНИГИ ')}
for name, start, goal, accessible in [
    ('normal', 'A', 'G', False), ('step_free', 'A', 'G', True),
    ('unreachable', 'A', 'Z', False), ('same_node', 'A', 'A', False)
]:
    route = shortest_route(data, start, goal, accessible)
    output[name] = dict(route, instructions=make_instructions(data, route))
print(json.dumps(output, ensure_ascii=False, indent=2))
