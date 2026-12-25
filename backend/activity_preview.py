"""Small route, effort and elevation previews for the activity list and calendar."""
import math

from analytics import valid

VERSION = 2
POINTS = 60
ROUTE_POINTS = 120


def curve(records, sport):
    return _first_curve(records, ('power', 'speed', 'hr') if sport == 'ride' else ('speed', 'hr'))


def _first_curve(records, keys):
    """Averages over equal slices of the active time; pauses and missing readings leave no hole."""
    for key in keys:
        clock, previous, timed = 0, None, []
        for point in records:
            time = point.get('time')
            if not valid(time):
                continue
            if previous is not None:
                gap = time - previous
                clock += gap if 0 <= gap <= 30 else 1
            previous = time
            value = point.get(key)
            # Unlike power or heart rate, altitude can be below sea level.
            if key == 'elevation':
                if not isinstance(value, (float, int)) or isinstance(value, bool) or not math.isfinite(value):
                    continue
            elif not valid(value) or (key == 'hr' and value == 0):
                continue
            timed.append((clock, value))
        if len(timed) < 2 or not clock or not any(value for _, value in timed):
            continue
        slices = [[] for _ in range(min(POINTS, len(timed)))]
        for time, value in timed:
            slices[min(len(slices) - 1, int(time / clock * len(slices)))].append(value)
        values, last = [], timed[0][1]
        for part in slices:
            last = sum(part) / len(part) if part else last
            values.append(round(last, 1))
        return {'key': key, 'values': values}
    return None


def route_shape(records):
    """The route as an SVG path in a 100 x 100 box, north up and true to shape; None without a moving GPS track."""
    points = [(point['lat'], point['lng']) for point in records
              if all(isinstance(point.get(key), (int, float)) and not isinstance(point[key], bool) and math.isfinite(point[key]) for key in ('lat', 'lng'))
              and abs(point['lat']) <= 90 and abs(point['lng']) <= 180]
    if len(points) < 2:
        return None
    step = max(1, (len(points) - 1) / (ROUTE_POINTS - 1))
    picked = [points[round(index * step)] for index in range(int((len(points) - 1) / step) + 1)]
    scale = math.cos(math.radians(picked[0][0]))
    first = picked[0][1]
    # Longitudes relative to the start, so a route across the date line stays in one piece.
    xs = [((lng - first + 540) % 360 - 180) * scale for _, lng in picked]
    ys = [-lat for lat, _ in picked]
    width, height = max(xs) - min(xs), max(ys) - min(ys)
    size = max(width, height)
    if size < 1e-4:  # about 10 m: a trainer or a pool, not a route
        return None
    left, top = min(xs) - (size - width) / 2, min(ys) - (size - height) / 2
    return 'M' + ' '.join(f'{(x - left) / size * 100:.1f},{(y - top) / size * 100:.1f}' for x, y in zip(xs, ys))


def preview(records, sport):
    records = [point for point in records if isinstance(point, dict)]
    result = {'route': route_shape(records), 'curve': curve(records, sport)}
    profile = _first_curve(records, ('elevation',))
    if profile:
        result['elevationProfile'] = profile['values']
    return result
