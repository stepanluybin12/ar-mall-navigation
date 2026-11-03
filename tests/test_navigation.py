import json
import unittest
from copy import deepcopy
from pathlib import Path
from src.navigation import validate, search_shops, shortest_route, make_instructions

DATA = json.loads((Path(__file__).resolve().parents[1] / 'data/mall.json').read_text())


class NavigationTests(unittest.TestCase):
    def test_valid(self):
        validate(DATA)

    def test_search(self):
        self.assertEqual(search_shops(DATA['shops'], ' КНИГИ '), ['S1'])

    def test_empty_query(self):
        self.assertEqual(search_shops(DATA['shops'], '  '), [])

    def test_inactive(self):
        self.assertEqual(search_shops(DATA['shops'], 'закрыт'), [])

    def test_missing_shop(self):
        self.assertEqual(search_shops(DATA['shops'], 'аптека'), [])

    def test_normal(self):
        r = shortest_route(DATA, 'A', 'G')
        self.assertEqual((r['path'], r['distance_m']), (['A','B','C','F','G'], 28))

    def test_step_free(self):
        r = shortest_route(DATA, 'A', 'G', True)
        self.assertEqual((r['path'], r['distance_m']), (['A','B','E','F','G'], 32))

    def test_unreachable(self):
        r = shortest_route(DATA, 'A', 'Z')
        self.assertEqual(r['status'], 'unreachable')
        self.assertEqual(make_instructions(DATA, r), [{'type': 'unreachable'}])

    def test_same_node(self):
        r = shortest_route(DATA, 'A', 'A')
        self.assertEqual((r['path'], r['distance_m']), (['A'], 0))
        self.assertEqual(make_instructions(DATA, r), [{'type': 'arrived', 'node': 'A'}])

    def test_invalid_endpoint(self):
        with self.assertRaises(ValueError):
            shortest_route(DATA, '???', 'G')

    def test_disabled_transitions(self):
        d = deepcopy(DATA)
        for e in d['passages']:
            if e['kind'] in ('stairs','lift'):
                e['enabled'] = False
        self.assertEqual(shortest_route(d, 'A', 'G')['status'], 'unreachable')

    def test_negative_weight(self):
        d = deepcopy(DATA)
        d['passages'][0]['length_m'] = -1
        with self.assertRaises(ValueError):
            validate(d)

    def test_unknown_reference(self):
        d = deepcopy(DATA)
        d['shops'][0]['node_id'] = '?'
        with self.assertRaises(ValueError):
            validate(d)

    def test_duplicate_passage(self):
        d = deepcopy(DATA)
        d['passages'].append(deepcopy(d['passages'][0]))
        with self.assertRaises(ValueError):
            validate(d)

    def test_instructions(self):
        r = shortest_route(DATA, 'A', 'G')
        hints = make_instructions(DATA, r)
        self.assertEqual(hints[0]['yaw_deg'], 90)
        self.assertEqual(hints[2]['type'], 'change_floor')
        self.assertEqual(hints[2]['kind'], 'stairs')
        self.assertEqual(hints[-1], {'type': 'arrived', 'node': 'G'})


if __name__ == '__main__':
    unittest.main()
