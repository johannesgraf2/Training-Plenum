"""Observed training vs the next priority race. No extrapolation of race times or fitness scores."""
import json
from datetime import datetime, time, timedelta, timezone

from sqlalchemy.orm import load_only, selectinload

from best_efforts import VERSION, finite
from coach_domain import day_date, week_start
from coach_review import session_info

RUN_KM = {'5k': 5, '10k': 10, 'halfMarathon': 21.0975, 'marathon': 42.195}
SPORTS = {'triathlon': {'run', 'ride', 'swim'}, 'duathlon': {'run', 'ride'}}
WINDOW = 42


def next_race(profile, day):
    upcoming = (e for e in profile['events'] if e['endDate'] >= day.isoformat())
    event = min(upcoming, key=lambda e: (e['priority'] != 'A', e['startDate']), default=None)
    if not event:
        return None
    race = {k: event.get(k) for k in ('id', 'title', 'sport', 'subtype', 'startDate', 'endDate', 'priority',
                                      'distanceKm', 'elevationM', 'targetSeconds')}
    if race['sport'] == 'run' and not race['distanceKm']:
        race['distanceKm'] = RUN_KM.get(race['subtype'])
    return race


def race_records(Activity, user_id, race, today, zone):
    # No GPS or streams. Use cached continuous efforts where available.
    sports = SPORTS.get(race['sport'], {race['sport']})
    end = datetime.combine(today + timedelta(days=2), time.min)
    rows = Activity.query.filter(Activity.user_id == user_id, Activity.sport.in_(sports),
                                 Activity.date >= end - timedelta(days=2 * WINDOW + 2), Activity.date < end).options(
        load_only(Activity.date, Activity.sport, Activity.distance, Activity.duration, Activity.elevation,
                  Activity.fit_details), selectinload(Activity.effort_cache)).all()
    for row in rows:
        details = json.loads(row.fit_details or '{}')
        date = row.date.replace(tzinfo=timezone.utc).astimezone(zone).date() if details else row.date.date()
        cache = row.effort_cache
        efforts = []
        if cache and cache.version == VERSION and cache.sport == row.sport:
            efforts = json.loads(cache.efforts).get(row.sport, [])
        yield {'date': date, 'sport': row.sport, 'km': row.distance, 'minutes': row.duration, 'climb': row.elevation,
               'elapsed': details.get('elapsedSeconds'), 'efforts': efforts}


def plan_volume(plan, sports, end, rows):
    # Compare like sports over completed days only. An absent recording remains unknown.
    first = end - timedelta(days=28)
    first = max(first, day_date(plan['settings']['startDate']))
    weeks = {key: week_start(key) for key in plan['weeks'] if first - timedelta(days=6) <= week_start(key) < end}
    planned = [session_info(s) for key in weeks for s in plan['weeks'][key]['sessions'] if s['template'] != 'rest']
    target = sum(s['minutes'] for s in planned if s['sport'] in sports and first <= day_date(s['date']) < end and s['minutes'])
    if not target:
        return None
    actual = [r['minutes'] for r in rows if first <= r['date'] < end and
              any(monday <= r['date'] < monday + timedelta(days=7) for monday in weeks.values())
              and finite(r['minutes']) and r['minutes'] > 0]
    return {'planned': round(target), 'recorded': round(sum(actual)) if actual else None,
            'start': max(first, min(weeks.values())).isoformat(), 'end': (end - timedelta(days=1)).isoformat()}


def race_progress(race, today, plan, records):
    start = day_date(race['startDate'])
    end = min(start, today)
    rows = [r for r in records if r['sport'] in SPORTS.get(race['sport'], {race['sport']})
            and 0 <= (today - r['date']).days < 2 * WINDOW and r['date'] < start]
    active = (plan.get('frame') or {}).get('status') == 'active'
    began = day_date(plan['settings']['startDate']) if active else None
    span = (start - began).days if began else 0
    days = max(0, (start - today).days)
    current = [r for r in rows if (today - r['date']).days < WINDOW]
    previous = [r for r in rows if (today - r['date']).days >= WINDOW]
    result = {**race, 'days': days, 'windowDays': WINDOW, 'sessions': len(current),
              'timeline': {'start': began.isoformat(), 'total': span, 'elapsed': max(0, span - days)} if span > 0 else None,
              'volume': plan_volume(plan, SPORTS.get(race['sport'], {race['sport']}), end, current) if active else None}
    if race['sport'] == 'ride':
        def power(items, seconds):
            values = [(e['value'], r['date']) for r in items for e in r['efforts']
                      if e['target'] == seconds and finite(e['value']) and e['value'] > 0]
            if values:
                watts, date = max(values)
                return {'value': round(watts), 'date': date.isoformat()}

        result['power'] = [{'minutes': n // 60, 'recent': power(current, n), 'previous': power(previous, n)}
                           for n in (300, 1200)]
    # A triathlon leg or a single stage is not comparable to the entire event.
    if race['sport'] in SPORTS or race['sport'] in ('hyrox', 'other') or race['startDate'] != race['endDate']:
        return result

    def peak(items, field):
        best = max((r for r in items if finite(r[field]) and r[field] > 0), key=lambda r: (r[field], r['date']), default=None)
        return {'date': best['date'].isoformat(), 'value': round(best[field], 2)} if best else None

    for field in ('km', 'climb'):
        result[field] = {'recent': peak(current, field), 'previous': peak(previous, field)}
    km = race['distanceKm']
    if not km or not race['targetSeconds']:
        return result

    def fastest(items):
        candidates = []
        for r in items:
            # No scaling of shorter workouts, moving time or 21 km splits to a race time.
            if finite(r['km']) and km <= r['km'] <= km * 1.01 and finite(r['elapsed']) and r['elapsed'] > 0:
                candidates.append((r['elapsed'], r['km'], r['date']))
            if race['sport'] != 'run':
                continue
            for effort in r['efforts']:
                if effort['target'] == round(km * 1000) and finite(effort['value']) and effort['value'] > 0:
                    candidates.append((effort['value'], km, r['date']))
        if candidates:
            seconds, distance, date = min(candidates)
            return {'seconds': round(seconds), 'km': round(distance, 3), 'date': date.isoformat(),
                    'gapSeconds': round(seconds) - race['targetSeconds']}

    result['time'] = {'recent': fastest(current), 'previous': fastest(previous)}
    return result
