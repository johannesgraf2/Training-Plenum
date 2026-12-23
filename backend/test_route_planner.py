"""Own routes: the ways from the routing server, its limits and errors, and saving; never against the real server."""
import importlib.util
import io
import json
import os
from datetime import datetime
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError

from cryptography.fernet import Fernet

import route_planner
from route_planner import SHARED_SERVER, Pace, decode_shape, metres, way_points

BERLIN = [52.5, 13.4]


def encode_shape(points):
    """The counterpart of decode_shape, for the pretended server."""
    result, last = '', [0, 0]
    for point in points:
        for axis in (0, 1):
            value = round(point[axis] * 1e6)
            step, last[axis] = value - last[axis], value
            step = ~(step << 1) if step < 0 else step << 1
            while step >= 0x20:
                result += chr((0x20 | (step & 0x1f)) + 63)
                step >>= 5
            result += chr(step + 63)
    return result


class PretendedServer:
    """Valhalla as measured on the shared server: straight ways, ten locations and 150 km per request, open sea east of 13.5°."""

    def __init__(self):
        self.requests = []

    def __call__(self, request, timeout):
        body = json.loads(request.data)
        self.requests.append((request, body))
        points = [(place['lat'], place['lon']) for place in body['locations']]
        if len(points) > 10:
            self.refuse(150)
        if sum(metres(a, b) for a, b in zip(points, points[1:])) > 150_000:
            self.refuse(154)
        if any(lng > 13.5 for _, lng in points):
            self.refuse(171)
        return io.BytesIO(json.dumps({'trip': {'legs': [self.leg(a, b) for a, b in zip(points, points[1:])]}}).encode())

    @staticmethod
    def leg(a, b):
        length = metres(a, b)
        heights = [100 + 30 * index / 10 for index in range(int(length / 30) + 1)] + [100 + length / 10]
        return {'shape': encode_shape([a, b]), 'elevation': heights, 'elevation_interval': 30.0,
                'summary': {'length': round(length / 1000, 3), 'time': length / 5}}

    @staticmethod
    def refuse(code, status=400):
        raise HTTPError(SHARED_SERVER, status, 'Bad Request', {}, io.BytesIO(json.dumps({'error_code': code}).encode()))


class GeometryTests(unittest.TestCase):
    def test_reads_the_encoded_polyline(self):
        # Google's own example, read with six decimals instead of five.
        self.assertEqual(decode_shape('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), [(3.85, -12.02), (4.07, -12.095), (4.3252, -12.6453)])

    def test_a_long_straight_road_keeps_its_hills(self):
        shape = [(52.5, 13.4), (52.5009, 13.4)]  # 100 m
        points = way_points(shape, [10, 40, 10, 10, 20], 30, 100)
        self.assertEqual([point[2] for point in points], [10.0, 35.0, 20.0, 10.0, 20.0])
        self.assertTrue(all(metres(a, b) <= 30 for a, b in zip(points, points[1:])))
        self.assertEqual(points[-1][:2], [52.5009, 13.4])

    def test_without_height_data_the_height_stays_unknown(self):
        shape = [(52.5, 13.4), (52.5001, 13.4)]
        for heights in (None, [], [5], [5, None], [5, -32768]):
            self.assertEqual([point[2] for point in way_points(shape, heights, 30, 11)], [None, None], heights)

    def test_the_shared_server_gets_at_most_one_request_per_second(self):
        clock = {'now': 50.0}
        pauses = []

        def sleep(seconds):
            pauses.append(round(seconds, 3))
            clock['now'] += seconds

        with patch.object(route_planner.time, 'monotonic', lambda: clock['now']), patch.object(route_planner.time, 'sleep', sleep):
            pace = Pace()
            pace.wait(1)
            clock['now'] += 0.3
            pace.wait(1)
            pace.wait(1)
            clock['now'] += 5
            pace.wait(1)
        self.assertEqual(pauses, [0.7, 1.0])


class RoutePlannerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        root = Path(cls.temp.name)
        cls.environment = patch.dict(os.environ, {'DATABASE_URL': 'sqlite:///' + (root / 'routes.db').as_posix(),
                                                 'UPLOAD_FOLDER': str(root / 'uploads'),
                                                 'TRAINHUB_AI_ENCRYPTION_KEY': Fernet.generate_key().decode()})
        cls.environment.start()
        os.environ.pop(route_planner.URL_ENV, None)
        spec = importlib.util.spec_from_file_location('route_test_application', Path(__file__).with_name('app.py'))
        cls.backend = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = cls.backend
        spec.loader.exec_module(cls.backend)
        cls.backend.app.config['TESTING'] = True
        cls.backend.initialize_database()
        cls.client = cls.backend.app.test_client()
        cls.client.get('/api/user')

    @classmethod
    def tearDownClass(cls):
        with cls.backend.app.app_context():
            cls.backend.db.session.remove()
            cls.backend.db.engine.dispose()
        cls.environment.stop()
        sys.modules.pop('route_test_application', None)
        cls.temp.cleanup()

    def setUp(self):
        self.server = PretendedServer()
        self.use(self.server)
        pauses = patch.object(route_planner.PACE, 'wait')
        self.pause = pauses.start()
        self.addCleanup(pauses.stop)

    def use(self, server):
        replaced = patch.object(route_planner, 'urlopen', server)
        replaced.start()
        self.addCleanup(replaced.stop)

    def calculate(self, points, profile='road'):
        return self.client.post('/api/routes/calculate', json={'profile': profile, 'points': points})

    def route(self, name='Runde am Wannsee', points=None, **changes):
        points = points or [BERLIN, [52.51, 13.41], [52.52, 13.4]]
        return {'name': name, 'profile': 'gravel', 'points': points, 'legs': self.calculate(points).json['legs'],
                'ascent': 220, 'descent': 180, **changes}

    def test_joins_neighbouring_points_along_ways_with_heights(self):
        legs = self.calculate([BERLIN, [52.51, 13.4], [52.51, 13.42]]).json['legs']
        self.assertEqual(len(legs), 2)
        self.assertEqual(legs[0]['points'][0], [52.5, 13.4, 100.0])
        self.assertEqual(legs[0]['points'][-1], [52.51, 13.4, 211.2])
        self.assertEqual(legs[1]['points'][0][:2], [52.51, 13.4])
        self.assertEqual((legs[0]['distance'], legs[0]['seconds']), (1112, 222))
        self.assertEqual(len(self.server.requests), 1)

    def test_only_points_and_the_kind_of_route_leave_the_machine(self):
        self.calculate([BERLIN, [52.51, 13.4]], 'run')
        request, body = self.server.requests[0]
        self.assertEqual(request.full_url, SHARED_SERVER)
        self.assertEqual(set(body), {'locations', 'costing', 'costing_options', 'elevation_interval', 'directions_type', 'units'})
        self.assertEqual(body['locations'], [{'lat': 52.5, 'lon': 13.4}, {'lat': 52.51, 'lon': 13.4}])
        self.assertEqual((body['costing'], list(body['costing_options'])), ('pedestrian', ['pedestrian']))
        self.assertEqual({key.lower(): value for key, value in request.header_items()},
                         {'content-type': 'application/json', 'user-agent': 'route-planner/1.0'})

    def test_road_and_gravel_ask_for_different_ways(self):
        for profile in ('road', 'gravel'):
            self.calculate([BERLIN, [52.51, 13.4]], profile)
        road, gravel = [body['costing_options']['bicycle'] for _, body in self.server.requests]
        self.assertGreater(road['avoid_bad_surfaces'], gravel['avoid_bad_surfaces'])
        self.assertGreater(road['use_roads'], gravel['use_roads'])

    def test_long_routes_are_asked_for_in_parts(self):
        points = [[52.5 + index / 1000, 13.4] for index in range(21)]
        self.assertEqual(len(self.calculate(points).json['legs']), 20)
        self.assertEqual([len(body['locations']) for _, body in self.server.requests], [10, 10, 3])
        self.assertEqual(self.pause.call_count, 3)
        self.server.requests.clear()
        # 111 km each: two pairs together would exceed the limit of 150 km per request.
        self.assertEqual(len(self.calculate([[52.0, 13.4], [53.0, 13.4], [54.0, 13.4]]).json['legs']), 2)
        self.assertEqual([len(body['locations']) for _, body in self.server.requests], [2, 2])

    def test_points_too_far_apart_are_answered_without_a_request(self):
        legs = self.calculate([[52.0, 13.4], [54.0, 13.4]]).json['legs']
        self.assertIn('zu weit auseinander', legs[0]['error'])
        self.assertEqual(self.server.requests, [])

    def test_one_unreachable_point_leaves_the_other_ways_intact(self):
        points = [BERLIN, [52.51, 13.4], [52.52, 13.4], [52.52, 13.51], [52.53, 13.4], [52.54, 13.4]]
        legs = self.calculate(points).json['legs']
        self.assertEqual(['error' in leg for leg in legs], [False, False, True, True, False])
        self.assertIn('keinen passenden Weg', legs[2]['error'])

    def test_a_silent_server_is_reported_in_german(self):
        def offline(request, timeout):
            raise URLError('no route to host')

        def busy(request, timeout):
            PretendedServer.refuse(0, 429)

        def broken(request, timeout):
            PretendedServer.refuse(0, 500)

        def garbled(request, timeout):
            return io.BytesIO(b'<html>')

        def incomplete(request, timeout):
            return io.BytesIO(b'{"trip": {"legs": []}}')

        for server, expected in ((offline, 'nicht erreichbar'), (busy, 'ausgelastet'), (broken, 'nicht berechnen'),
                                 (garbled, 'keine lesbare Antwort'), (incomplete, 'keine lesbare Antwort')):
            self.use(server)
            response = self.calculate([BERLIN, [52.51, 13.4]])
            self.assertEqual(response.status_code, 502)
            self.assertIn(expected, response.json['error'])

    def test_another_server_is_asked_without_a_pause(self):
        with patch.dict(os.environ, {route_planner.URL_ENV: 'http://valhalla:8002/route'}):
            self.assertEqual(self.calculate([BERLIN, [52.51, 13.4]]).status_code, 200)
        self.assertEqual(self.server.requests[0][0].full_url, 'http://valhalla:8002/route')
        self.pause.assert_not_called()
        with patch.dict(os.environ, {route_planner.URL_ENV: 'valhalla'}):
            self.assertIn(route_planner.URL_ENV, self.calculate([BERLIN, [52.51, 13.4]]).json['error'])

    def test_refuses_unusable_points(self):
        for body in (None, [], {}, {'profile': 'road'}, {'profile': 'car', 'points': [BERLIN, BERLIN]}, {'profile': 'road', 'points': [BERLIN]},
                     {'profile': 'road', 'points': [BERLIN] * 101}, {'profile': 'road', 'points': [BERLIN, [91, 0]]},
                     {'profile': 'road', 'points': [BERLIN, ['52', '13']]}, {'profile': 'road', 'points': [BERLIN, None]}):
            response = self.client.post('/api/routes/calculate', json=body)
            self.assertEqual(response.status_code, 400, body)
            self.assertTrue(response.json['error'])
        self.assertEqual(self.server.requests, [])

    def test_saves_opens_changes_and_deletes_a_route(self):
        route = self.route()
        created = self.client.post('/api/routes', json=route)
        self.assertEqual(created.status_code, 201)
        address = f"/api/routes/{created.json['id']}"
        self.assertEqual({key: created.json[key] for key in ('name', 'profile', 'ascent', 'descent')},
                         {'name': 'Runde am Wannsee', 'profile': 'gravel', 'ascent': 220, 'descent': 180})
        self.assertEqual(created.json['distance'], sum(leg['distance'] for leg in route['legs']))

        listed = next(row for row in self.client.get('/api/routes').json if row['id'] == created.json['id'])
        self.assertEqual(listed, created.json)
        self.assertTrue(listed['path'].startswith('M'))
        self.assertNotIn('legs', listed)

        opened = self.client.get(address).json
        self.assertEqual((opened['points'], opened['legs']), (route['points'], route['legs']))

        changed = self.client.put(address, json=self.route('  Kurze Runde ', [BERLIN, [52.505, 13.4]], profile='road'))
        self.assertEqual((changed.status_code, changed.json['name'], changed.json['profile']), (200, 'Kurze Runde', 'road'))
        self.assertLess(changed.json['distance'], created.json['distance'])
        self.assertEqual(len(self.client.get(address).json['legs']), 1)

        self.assertEqual(self.client.delete(address).status_code, 204)
        for response in (self.client.get(address), self.client.put(address, json=route), self.client.delete(address)):
            self.assertEqual(response.status_code, 404)

    def test_the_latest_change_comes_first_in_the_list(self):
        first = self.client.post('/api/routes', json=self.route('Erste')).json['id']
        second = self.client.post('/api/routes', json=self.route('Zweite')).json['id']
        ids = [row['id'] for row in self.client.get('/api/routes').json]
        self.assertLess(ids.index(second), ids.index(first))
        self.client.put(f'/api/routes/{first}', json=self.route('Erste, geändert'))
        ids = [row['id'] for row in self.client.get('/api/routes').json]
        self.assertLess(ids.index(first), ids.index(second))

    def test_a_route_without_heights_is_saved_without_ascent(self):
        route = self.route(ascent=None, descent=None)
        for leg in route['legs']:
            leg['points'] = [point[:2] + [None] for point in leg['points']]
        saved = self.client.post('/api/routes', json=route).json
        self.assertIsNone(saved['ascent'])
        self.assertIsNone(self.client.get(f"/api/routes/{saved['id']}").json['legs'][0]['points'][0][2])

    def test_refuses_incomplete_routes(self):
        route = self.route()
        for body in (None, {**route, 'name': '  '}, {**route, 'name': 'x' * 121}, {**route, 'name': 7}, {**route, 'legs': route['legs'][:1]},
                     {**route, 'legs': [route['legs'][0], {'error': 'Kein Weg'}]}, {**route, 'legs': [route['legs'][0], None]},
                     {**route, 'legs': [route['legs'][0], {**route['legs'][1], 'points': [BERLIN, [200, 0]]}]},
                     {**route, 'legs': [route['legs'][0], {**route['legs'][1], 'distance': -1}]},
                     {**route, 'profile': 'car'}, {**route, 'ascent': 'viel'}):
            response = self.client.post('/api/routes', json=body)
            self.assertEqual(response.status_code, 400)
            self.assertTrue(response.json['error'])

    def test_planning_starts_where_and_how_the_athlete_last_was_outside(self):
        backend = self.backend

        def record(day, sub_sport, position, sport='ride', speed=30):
            series = [{'time': 0}, {'time': 1, 'lat': 0, 'lng': 0}] + ([{'time': 2, 'lat': position[0], 'lng': position[1]}] if position else [])
            backend.db.session.add(backend.Activity(
                user_id=backend.DEMO_USER_ID, sport=sport, date=datetime(2026, 5, day), time_series=json.dumps(series), duration=60, distance=speed,
                fit_details=json.dumps({'sessions': [{'sport': sport, 'subSport': sub_sport}]} if sub_sport else {})))

        self.assertEqual(self.client.get('/api/routes/start').json,
                         {'position': None, 'speed': {'ride': None, 'run': None}, 'sharedServer': True})
        with backend.app.app_context():
            record(1, 'generic', [51.0, 9.0], speed=24)
            record(2, 'road', [52.5, 13.4], speed=28)
            record(3, None, None, speed=26)
            for day in range(4, 8):
                record(day, 'virtual_activity', [-11.6, 166.9], speed=40)
            record(8, 'treadmill', None, sport='run', speed=11)
            record(9, 'generic', None, sport='run', speed=12)
            backend.db.session.commit()
        with patch.dict(os.environ, {route_planner.URL_ENV: 'http://valhalla:8002/route'}):
            start = self.client.get('/api/routes/start').json
        self.assertEqual(start, {'position': [52.5, 13.4], 'speed': {'ride': 26.0, 'run': None}, 'sharedServer': False})


if __name__ == '__main__':
    unittest.main()
