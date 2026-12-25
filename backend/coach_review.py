"""Local weekly reconciliation. Absence of a recording does not establish a missed workout."""
from bisect import bisect_left
from collections import Counter
from datetime import timedelta
import math

from coach_blocks import GROUPS
from coach_templates import flat_steps, TEMPLATES
from coach_domain import CoachError, iso_week, week_start

# FIT uses seconds from the start, speed in km/h and a separate active timer.
METRICS = {'power': ('power', 'power'), 'heart_rate': ('hr', 'hrAvg'), 'cadence': ('cadence', 'cadence'),
           'pace': ('speed', 'speedAvg'), 'speed': ('speed', 'speedAvg')}


def number(n):
    return not isinstance(n, bool) and isinstance(n, (int, float)) and math.isfinite(n) and n >= 0


def review_week(today):
    return iso_week(today if today.weekday() == 6 else today - timedelta(weeks=1))


def session_info(session):
    item = session['rendered']
    workout = item.get('workout') or {}
    return {'id': session['id'], 'template': session['template'], 'name': item['name'], 'date': item['date'],
            'sport': workout.get('sport') or TEMPLATES[session['template']]['sport'],
            'minutes': item['durationMin'], 'steps': workout.get('steps', [])}


def calendar_info(workout):
    steps = list(flat_steps(workout['steps']))
    duration = sum(s['duration']['value'] for s in steps) if all(s['duration']['type'] == 'time' for s in steps) else None
    return {**{k: workout[k] for k in ('id', 'sport', 'date', 'name', 'steps')},
            'template': None, 'minutes': round(duration / 60, 2) if duration is not None else None}


def key_type(item):
    template = item['template']
    label = item.get('name', '').lower().replace('₂', '2').replace(' ', '') if not template else ''
    if template in GROUPS['vo2'] or 'vo2' in label:
        return 'VO₂max'
    if template in GROUPS['threshold'] or 'schwelle' in label or 'threshold' in label:
        return 'Schwelle'
    if template in GROUPS['test']:
        return 'Leistungstest'
    if template in GROUPS['hard'] or any(s['intensity'] == 'interval' for s in flat_steps(item['steps'])):
        return 'Intervalle'
    return None


def metric(raw, kind):
    if not number(raw) or (raw == 0 and kind in ('heart_rate', 'pace')):
        return None
    return 3600 / raw if kind == 'pace' else raw


def measurement(points, start, end, kind, target=None):
    """Time-weighted mean. Never stretch a sample across a pause or a recording gap."""
    channel = METRICS[kind][0]
    total = seen = inside = 0.
    first = bisect_left(points, start - 5, key=lambda p: p['time'])
    for index in range(first, len(points)):
        pt = points[index]
        sec = pt['time']
        if sec >= end:
            break
        next_sec = points[index + 1]['time'] if index + 1 < len(points) else sec + 1
        stop = min(next_sec, sec + (1 if next_sec - sec > 5 else 5), end)
        weight = stop - max(sec, start)
        raw = pt.get(channel)
        value = metric(raw, kind)
        if weight <= 0 or value is None:
            continue
        seen += weight
        total += weight * raw
        if target and target['low'] <= value <= target['high']:
            inside += weight
    avg = metric(total / seen, kind) if seen else None
    return avg, seen, inside


def interval_detail(item, activity):
    """Prefer a one-to-one lap sequence. Otherwise show explicitly estimated planned time windows."""
    steps = list(flat_steps(item['steps']))
    if not any(s['intensity'] == 'interval' for s in steps):
        return {'method': 'unknown', 'reason': 'Der Plan enthält keine markierten Belastungsintervalle.', 'intervals': []}
    if len(steps) > 600:
        return {'method': 'unknown', 'reason': 'Zu viele Abschnitte für einen sicheren Vergleich.', 'intervals': []}
    laps = activity.get('laps') or []
    timed = all(s['duration']['type'] == 'time' for s in steps)
    def lap_matches(lap, step):
        duration = step['duration']
        if duration['type'] == 'time':
            return abs(lap['timerSeconds'] - duration['value']) <= max(3, .1 * duration['value'])
        if duration['type'] == 'distance' and number(lap.get('distanceKm')):
            return abs(lap['distanceKm'] * 1000 - duration['value']) <= .1 * duration['value']
        return False

    aligned = len(laps) == len(steps) and all(number(l.get('timerSeconds')) and l['timerSeconds'] > 0 for l in laps)
    if aligned:
        unmatched = [step for lap, step in zip(laps, steps) if not lap_matches(lap, step)]
        # A single early finish is meaningful when its position is anchored by the rest of the set.
        aligned = not unmatched or (len(steps) >= 4 and len(unmatched) == 1 and
                                     unmatched[0]['intensity'] == 'interval' and unmatched[0]['duration']['type'] == 'time')
    points = sorted((p for p in activity.get('records', []) if number(p.get('time'))), key=lambda p: p['time'])
    paused = (activity.get('elapsedSeconds') or 0) > (activity.get('timerSeconds') or math.inf) + 5
    use_series = timed and points and not paused
    method = 'laps' if aligned else 'estimated' if use_series else 'unknown'
    rows, start = [], 0
    for i, step in enumerate(steps):
        duration, target = step['duration'], step['target']
        secs = duration.get('value') if duration['type'] == 'time' else None
        lap = laps[i] if aligned else None
        end = start + (lap['timerSeconds'] if lap else secs or 0)
        if step['intensity'] == 'interval':
            kind = target['type']
            row = {'number': len(rows) + 1, 'duration': duration, 'target': target, 'result': 'unknown'}
            if aligned:
                row['actualSeconds'] = round(lap['timerSeconds'], 1)
                if secs:
                    row['durationPct'] = round(100 * lap['timerSeconds'] / secs)
                    row['shortened'] = lap['timerSeconds'] < secs - max(3, .1 * secs)
                elif duration['type'] == 'distance':
                    row['actualMeters'] = round(lap['distanceKm'] * 1000)
            for k, field in (('power', 'power'), ('heart_rate', 'hrAvg'), ('cadence', 'cadence'), ('pace', 'pace')):
                val = metric(lap.get(METRICS[k][1]), k) if lap else None
                if val is None and use_series:
                    avg, seen, _ = measurement(points, start, end, k)
                    if seen >= .8 * (end - start):
                        val = avg
                if val is not None:
                    row[field] = round(val, 1)
            if kind in METRICS:
                val = metric(lap.get(METRICS[kind][1]), kind) if lap else None
                if use_series:
                    avg, seen, inside = measurement(points, start, end, kind, target)
                    row['coveragePct'] = round(100 * seen / (end - start))
                    if seen >= .8 * (end - start):
                        row['inZonePct'] = round(100 * inside / seen)
                        if val is None:
                            val = avg
                if val is not None:
                    row['actual'] = round(val, 1)
                    row['result'] = 'in' if target['low'] <= val <= target['high'] else (
                        'below' if (val < target['low']) != (kind == 'pace') else 'above')
            rows.append(row)
        start = end
    counts = Counter(row['result'] for row in rows)
    result = {'method': method, 'intervals': rows, 'planned': len(rows), 'inTarget': counts['in'],
              'assessed': len(rows) - counts['unknown']}
    if aligned:
        result['shortened'] = sum(bool(row.get('shortened')) for row in rows)
    if method == 'unknown':
        result['reason'] = 'Keine passenden Runden oder verlässlichen Zeitfenster. Ausführung offen.'
    elif method == 'estimated':
        result['reason'] = 'Schätzung ab Aufzeichnungsstart anhand des geplanten Ablaufs. Verschiebungen sind möglich.'
    if len(rows) > 1 and rows[0].get('hrAvg') and rows[-1].get('hrAvg'):
        result['firstToLastHr'] = round(rows[-1]['hrAvg'] - rows[0]['hrAvg'], 1)
    if len(rows) > 1 and rows[0].get('actual') and rows[-1].get('actual') is not None and all(
            row['target'] == rows[0]['target'] for row in rows):
        result['firstToLastPct'] = round(100 * (rows[-1]['actual'] / rows[0]['actual'] - 1), 1)
    return result


def compare(week, today, originals, current, activities, feedback, missed=()):
    """One recording per session, explicit athlete feedback first. Ambiguity stays unresolved."""
    monday = week_start(week)
    if monday > today:
        raise CoachError('Für kommende Wochen gibt es noch keinen Rückblick.')
    now = {w['id']: w for w in current}
    old = {w['id']: w for w in originals}
    items = {**old, **now}
    by_id = {a['id']: a for a in activities}
    used, assigned = set(), {}
    for key in items:
        choice = feedback.get(key, {})
        if choice.get('activityId') in by_id:
            identity = choice['activityId']
            if identity in used:
                raise CoachError('Diese Aktivität ist bereits einer anderen Einheit zugeordnet.')
            used.add(identity)
            assigned[key] = by_id[identity]
    choices = {}
    for key, w in items.items():
        if key in assigned or key in missed or feedback.get(key, {}).get('status') in ('missed', 'completed', 'replaced'):
            continue
        choices[key] = [a for a in activities if a['id'] not in used and a['date'] == w['date'] and a['sport'] == w['sport']]
    counts = Counter(a['id'] for candidates in choices.values() for a in candidates)
    rows = []
    for key, w in items.items():
        chosen = feedback.get(key, {})
        candidates = choices.get(key, [])
        a = assigned.get(key)
        status = chosen.get('status') or ('missed' if key in missed else None)
        if not status and len(candidates) == 1 and counts[candidates[0]['id']] == 1:
            candidate = candidates[0]
            if w['minutes'] and candidate.get('minutes') and abs(candidate['minutes'] - w['minutes']) <= max(5, w['minutes'] * .25):
                a = candidate
                used.add(a['id'])
        if not status:
            status = ('matched' if a else 'ambiguous' if candidates else 'removed' if key not in now else
                      'upcoming' if w['date'] > today.isoformat() else 'unrecorded')
        row = {k: v for k, v in w.items() if k != 'steps'}
        row.update(status=status, originalName=old.get(key, {}).get('name'), feedback=chosen, activityId=a and a['id'], actualMinutes=a and a['minutes'],
                   keyType=key_type(w) or (key_type(old[key]) if key in old else None), originalMinutes=old.get(key, {}).get('minutes'), originalDate=old.get(key, {}).get('date'),
                   removed=key not in now, candidates=[c['id'] for c in candidates] if status == 'ambiguous' else [])
        if row['keyType'] and status != 'replaced':
            row['execution'] = interval_detail(w, a or {})
        rows.append(row)
    def minutes(entries):
        return round(sum(i['minutes'] for i in entries), 1) if all(i['minutes'] is not None for i in entries) else None
    return {'week': week, 'start': monday.isoformat(), 'end': (monday + timedelta(days=6)).isoformat(),
            'partial': today < monday + timedelta(days=6), 'originalMinutes': minutes(originals),
            'plannedMinutes': minutes(current), 'recordedMinutes': minutes(activities),
            'adherence': {'originalCount': len(originals), 'currentCount': len(current),
                          'confirmed': sum(r['status'] == 'completed' for r in rows),
                          'autoMatched': sum(r['status'] == 'matched' for r in rows),
                          'open': sum(r['status'] in ('ambiguous', 'unrecorded') for r in rows)},
            'sessions': sorted(rows, key=lambda x: x['date']),
            'activities': [{k: a[k] for k in ('id', 'date', 'sport', 'minutes', 'title')} | {'assigned': a['id'] in used}
                           for a in activities],
            'counts': dict(Counter(row['status'] for row in rows))}
