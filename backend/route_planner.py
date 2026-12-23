"""The athlete's own routes: points set on the map, joined along real ways by an OpenStreetMap routing server.

Only the points and the kind of route leave this machine, never a name, a recording or anything else about the athlete.
The default is the Valhalla server of FOSSGIS e. V., which openstreetmap.org uses for its own directions. It is free under
simple rules (https://routing.openstreetmap.de/about.html): at most one request per second and no heavy use. With
TRAINHUB_ROUTING_URL the ways come from another Valhalla server instead, for example your own.
"""
import json
import math
import os
import threading
import time
import uuid
from datetime import datetime
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from flask import jsonify, request
from sqlalchemy.orm import defer

from activity_preview import route_shape

URL_ENV = 'TRAINHUB_ROUTING_URL'
SHARED_SERVER = 'https://valhalla1.openstreetmap.de/route'
SHARED_SERVER_PAUSE_SECONDS = 1
TIMEOUT_SECONDS = 15
MAX_ANSWER_BYTES = 10 * 1024 * 1024
MAX_LOCATIONS = 10  # The shared server's limit per request; longer routes are asked for in parts.
MAX_POINTS = 100
MAX_WAY_POINTS = 100_000
HEIGHT_STEP_METRES = 30
# Costing options: https://valhalla.github.io/valhalla/api/route/api-reference/#costing-options
# 'reach' is the shared server's limit for one request, in metres as the crow flies. Valhalla cannot prefer unpaved ways,
# only accept them: 'gravel' keeps away from traffic and takes any surface.
PROFILES = {
    'road': {'costing': 'bicycle', 'reach': 150_000,
             'options': {'bicycle_type': 'Road', 'use_roads': 0.5, 'use_hills': 0.5, 'avoid_bad_surfaces': 0.6}},
    'gravel': {'costing': 'bicycle', 'reach': 150_000,
               'options': {'bicycle_type': 'Cross', 'use_roads': 0, 'use_hills': 0.5, 'avoid_bad_surfaces': 0}},
    'run': {'costing': 'pedestrian', 'reach': 100_000,
            'options': {'use_tracks': 0.7, 'max_hiking_difficulty': 2}},
}
# Valhalla's error codes: https://valhalla.github.io/valhalla/api/route/api-reference/#http-status-codes-and-conditions
TOO_FAR = 154
NO_WAY = {170: 'Zwischen diesen beiden Punkten gibt es keinen durchgehenden Weg.',
          171: 'In der Nähe dieses Punkts gibt es keinen passenden Weg. Zieh ihn näher an eine Straße.',
          441: 'Zwischen diesen beiden Punkten gibt es keinen durchgehenden Weg.',
          442: 'Zwischen diesen beiden Punkten gibt es keinen durchgehenden Weg.',
          TOO_FAR: 'Diese beiden Punkte liegen zu weit auseinander. Setz einen weiteren Punkt dazwischen.'}
# Their recordings carry the positions of a virtual world or a hall, not of the athlete's surroundings.
INDOOR = {'virtual_activity', 'indoor_cycling', 'indoor_running', 'spin', 'treadmill', 'lap_swimming'}


class RouteError(ValueError):
    """Unusable input, with a message for the athlete."""


class RoutingUnavailable(RuntimeError):
    """The routing server gave no usable answer, with a message for the athlete."""


class NoWay(Exception):
    """The routing server answered that at least one pair of points cannot be joined."""


class Pace:
    """Keeps the starts of two requests apart, however many pages are open."""

    def __init__(self):
        self.lock = threading.Lock()
        self.next_start = 0

    def wait(self, seconds):
        with self.lock:
            pause = self.next_start - time.monotonic()
            if pause > 0:
                time.sleep(pause)
            self.next_start = time.monotonic() + seconds


PACE = Pace()


def number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def metres(a, b):
    """Great-circle distance between two positions given as latitude and longitude."""
    lat_a, lat_b = math.radians(a[0]), math.radians(b[0])
    half = (math.sin((lat_b - lat_a) / 2) ** 2
            + math.cos(lat_a) * math.cos(lat_b) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2)
    return 2 * 6371008.8 * math.asin(min(1, math.sqrt(half)))


def decode_shape(encoded):
    """Valhalla's encoded polyline: differences of latitude and longitude with six decimals."""
    points, position, index = [], [0, 0], 0
    while index < len(encoded):
        for axis in (0, 1):
            shift = value = 0
            while True:
                part = ord(encoded[index]) - 63
                index += 1
                value |= (part & 0x1f) << shift
                shift += 5
                if part < 0x20:
                    break
            position[axis] += ~(value >> 1) if value & 1 else value >> 1
        points.append((position[0] / 1e6, position[1] / 1e6))
    return points


def way_points(shape, heights, step, length):
    """The way as [lat, lng, metres above sea], with a point at least every 30 m: long straight roads have hills, too.

    Sample i of the heights was taken i * step metres along the way, the last one at its end.
    """
    gaps = [metres(a, b) for a, b in zip(shape, shape[1:])]
    total = sum(gaps)
    known = isinstance(heights, list) and len(heights) > 1 and all(number(height) and height > -1000 for height in heights)

    def height(distance):
        if not known:
            return None
        distance = distance / total * length if total else 0
        index = min(int(distance / step), len(heights) - 2)
        end = length if index == len(heights) - 2 else (index + 1) * step
        share = min(1, max(0, (distance - index * step) / (end - index * step))) if end > index * step else 0
        return round(heights[index] + (heights[index + 1] - heights[index]) * share, 1)

    points, distance = [[*shape[0], height(0)]], 0
    for (lat, lng), (next_lat, next_lng), gap in zip(shape, shape[1:], gaps):
        pieces = max(1, math.ceil(gap / HEIGHT_STEP_METRES))
        for piece in range(1, pieces + 1):
            share = piece / pieces
            points.append([round(lat + (next_lat - lat) * share, 6), round(lng + (next_lng - lng) * share, 6),
                           height(distance + gap * share)])
        distance += gap
    return points


def read_way(leg):
    length = leg['summary']['length'] * 1000
    points = way_points(decode_shape(leg['shape']), leg.get('elevation'), leg.get('elevation_interval') or HEIGHT_STEP_METRES, length)
    return {'points': points if len(points) > 1 else points * 2, 'distance': round(length), 'seconds': round(leg['summary']['time'])}


def ask(profile, points):
    """One request: the ways along these points. Raises NoWay when the server cannot join them."""
    configured = os.environ.get(URL_ENV, '').strip()
    settings = PROFILES[profile]
    body = {'locations': [{'lat': lat, 'lon': lng} for lat, lng in points], 'costing': settings['costing'],
            'costing_options': {settings['costing']: settings['options']}, 'elevation_interval': HEIGHT_STEP_METRES,
            'directions_type': 'none', 'units': 'kilometers'}
    try:
        query = Request(configured or SHARED_SERVER, data=json.dumps(body).encode('utf-8'),
                        headers={'Content-Type': 'application/json', 'User-Agent': 'route-planner/1.0'})
    except ValueError:
        raise RoutingUnavailable(f'{URL_ENV} ist keine gültige Adresse; bitte die Server-Konfiguration prüfen.') from None
    if not configured:
        PACE.wait(SHARED_SERVER_PAUSE_SECONDS)
    try:
        with urlopen(query, timeout=TIMEOUT_SECONDS) as response:
            answer = response.read(MAX_ANSWER_BYTES + 1)
    except HTTPError as error:
        with error:
            code = error_code(error)
        if code in NO_WAY:
            raise NoWay(NO_WAY[code]) from None
        if error.code == 429:
            raise RoutingUnavailable('Der Routendienst ist gerade ausgelastet. Bitte in einer Minute erneut versuchen.') from None
        raise RoutingUnavailable('Der Routendienst konnte die Route nicht berechnen. Bitte später erneut versuchen.') from None
    except (URLError, OSError):
        raise RoutingUnavailable('Der Routendienst ist gerade nicht erreichbar. Bitte später erneut versuchen.') from None
    try:
        ways = [read_way(leg) for leg in json.loads(answer)['trip']['legs']]
    except (ValueError, KeyError, IndexError, TypeError, AttributeError):
        ways = []
    if len(ways) != len(points) - 1:
        raise RoutingUnavailable('Der Routendienst hat keine lesbare Antwort geliefert. Bitte später erneut versuchen.')
    return ways


def error_code(response):
    try:
        return json.loads(response.read(MAX_ANSWER_BYTES)).get('error_code')
    except (ValueError, AttributeError, OSError):
        return None


def ways_between(profile, points):
    """One entry per pair of neighbouring points: the way between them, or an error message."""
    try:
        return ask(profile, points)
    except NoWay as error:
        if len(points) == 2:
            return [{'error': str(error)}]
        # The server does not say which pair is to blame, so ask again for each half.
        middle = len(points) // 2
        return ways_between(profile, points[:middle + 1]) + ways_between(profile, points[middle:])


def calculate(profile, points):
    """The ways along all points, in as few requests as the server's limits allow."""
    reach, ways, start = PROFILES[profile]['reach'], [], 0
    while start < len(points) - 1:
        end, distance = start + 1, metres(points[start], points[start + 1])
        if distance > reach:
            ways.append({'error': NO_WAY[TOO_FAR]})
            start = end
            continue
        while end + 1 < len(points) and end - start < MAX_LOCATIONS - 1:
            distance += metres(points[end], points[end + 1])
            if distance > reach:
                break
            end += 1
        ways += ways_between(profile, points[start:end + 1])
        start = end
    return ways


def read_profile(data):
    if data.get('profile') not in PROFILES:
        raise RouteError('Bitte Rennrad, Gravel oder Laufen wählen.')
    return data['profile']


def read_position(value):
    if not isinstance(value, list) or len(value) < 2 or not number(value[0]) or not number(value[1]) \
            or abs(value[0]) > 90 or abs(value[1]) > 180:
        raise RouteError('Die Route enthält eine ungültige Position.')
    return [round(value[0], 6), round(value[1], 6)]


def read_points(data):
    points = data.get('points')
    if not isinstance(points, list) or not 2 <= len(points) <= MAX_POINTS:
        raise RouteError(f'Eine Route braucht 2 bis {MAX_POINTS} Punkte.')
    return [read_position(point) for point in points]


def read_amount(data, key):
    if not number(data.get(key)) or data[key] < 0:
        raise RouteError('Distanz, Zeit und Höhenmeter der Route sind unvollständig.')
    return round(data[key])


def read_saved_way(way):
    points = way.get('points') if isinstance(way, dict) else None
    if not isinstance(points, list) or len(points) < 2:
        raise RouteError('Die Route ist noch nicht vollständig berechnet.')
    return {'points': [read_position(point) + [round(point[2], 1) if len(point) > 2 and number(point[2]) else None] for point in points],
            'distance': read_amount(way, 'distance'), 'seconds': read_amount(way, 'seconds')}


def read_route(data):
    """A complete route as the page sends it for saving."""
    if not isinstance(data, dict):
        raise RouteError('Bitte eine Route senden.')
    name = data['name'].strip() if isinstance(data.get('name'), str) else ''
    if not 1 <= len(name) <= 120:
        raise RouteError('Bitte einen Namen mit höchstens 120 Zeichen eingeben.')
    points, legs = read_points(data), data.get('legs')
    if not isinstance(legs, list) or len(legs) != len(points) - 1:
        raise RouteError('Die Route ist noch nicht vollständig berechnet.')
    legs = [read_saved_way(leg) for leg in legs]
    if sum(len(leg['points']) for leg in legs) > MAX_WAY_POINTS:
        raise RouteError('Die Route ist zu lang zum Speichern. Bitte teile sie auf.')
    has_heights = data.get('ascent') is not None
    return {'name': name, 'profile': read_profile(data), 'points': points, 'legs': legs,
            'ascent': read_amount(data, 'ascent') if has_heights else None,
            'descent': read_amount(data, 'descent') if has_heights else None}


def first_position(recording):
    return next(([point['lat'], point['lng']] for point in recording if isinstance(point, dict)
                 and number(point.get('lat')) and number(point.get('lng')) and (point['lat'] or point['lng'])), None)


def usual_speed(activities, sport):
    """Median of the latest recordings in km/h; None while there are too few of them."""
    speeds = [activity.distance / activity.duration * 60 for activity in activities
              if activity.sport == sport and activity.distance and activity.duration][:20]
    return round(sorted(speeds)[len(speeds) // 2], 1) if len(speeds) >= 3 else None


def register_routes(app, db, Activity, user_id):
    class PlannedRoute(db.Model):
        __tablename__ = 'planned_route'
        id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
        user_id = db.Column(db.String(36), db.ForeignKey('user.id'), nullable=False, index=True)
        name = db.Column(db.String(120), nullable=False)
        profile = db.Column(db.String(20), nullable=False)
        distance = db.Column(db.Integer, nullable=False)  # metres
        seconds = db.Column(db.Integer, nullable=False)  # the routing server's estimate; the page adapts it to the athlete
        ascent = db.Column(db.Integer, nullable=True)  # metres, as the page showed them; none without height data
        descent = db.Column(db.Integer, nullable=True)
        path = db.Column(db.Text, nullable=True)  # small picture for the list
        updated_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
        # Last on purpose, like Activity.time_series: the list must not read every route's points.
        definition = db.Column(db.Text, nullable=False)

        def fill(self, route):
            for key in ('name', 'profile', 'ascent', 'descent'):
                setattr(self, key, route[key])
            self.distance = sum(leg['distance'] for leg in route['legs'])
            self.seconds = sum(leg['seconds'] for leg in route['legs'])
            self.path = route_shape([{'lat': point[0], 'lng': point[1]} for leg in route['legs'] for point in leg['points']])
            self.definition = json.dumps({'points': route['points'], 'legs': route['legs']}, separators=(',', ':'))
            return self

        def summary(self):
            return {'id': self.id, 'name': self.name, 'profile': self.profile, 'distance': self.distance, 'seconds': self.seconds,
                    'ascent': self.ascent, 'descent': self.descent, 'path': self.path, 'updatedAt': self.updated_at.isoformat() + 'Z'}

    @app.errorhandler(RouteError)
    def invalid_route(error):
        return jsonify({'error': str(error)}), 400

    @app.errorhandler(RoutingUnavailable)
    def routing_unavailable(error):
        return jsonify({'error': str(error)}), 502

    @app.route('/api/routes', methods=['GET', 'POST'])
    def routes():
        if request.method == 'GET':
            rows = PlannedRoute.query.filter_by(user_id=user_id).options(defer(PlannedRoute.definition))
            return jsonify([row.summary() for row in rows.order_by(PlannedRoute.updated_at.desc()).all()])
        row = PlannedRoute(user_id=user_id).fill(read_route(request.get_json(silent=True)))
        db.session.add(row)
        db.session.commit()
        return jsonify(row.summary()), 201

    @app.route('/api/routes/<route_id>', methods=['GET', 'PUT', 'DELETE'])
    def saved_route(route_id):
        row = PlannedRoute.query.filter_by(id=route_id, user_id=user_id).first()
        if row is None:
            return jsonify({'error': 'Diese Route wurde nicht gefunden.'}), 404
        if request.method == 'GET':
            return jsonify({**json.loads(row.definition), **row.summary()})
        if request.method == 'DELETE':
            db.session.delete(row)
            db.session.commit()
            return '', 204
        row.fill(read_route(request.get_json(silent=True)))
        db.session.commit()
        return jsonify(row.summary())

    @app.route('/api/routes/calculate', methods=['POST'])
    def calculate_route():
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            raise RouteError('Bitte Punkte für die Route senden.')
        return jsonify({'legs': calculate(read_profile(data), read_points(data))})

    @app.route('/api/routes/start', methods=['GET'])
    def route_start():
        """What planning starts from: where the athlete last was outside, how fast they usually are and who finds the ways."""
        newest = Activity.query.filter_by(user_id=user_id).options(defer(Activity.time_series)).order_by(Activity.date.desc()).limit(100)
        outside = [activity for activity in newest if not any(
            session.get('subSport') in INDOOR for session in json.loads(activity.fit_details or '{}').get('sessions') or [])]
        position = next(filter(None, (first_position(json.loads(activity.time_series or '[]')) for activity in outside[:20])), None)
        return jsonify({'position': position, 'speed': {sport: usual_speed(outside, sport) for sport in ('ride', 'run')},
                        'sharedServer': not os.environ.get(URL_ENV, '').strip()})
