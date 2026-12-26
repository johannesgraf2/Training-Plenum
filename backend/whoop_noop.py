"""Read the atomically published noop-web snapshot. Never open NOOP's live WAL database."""
import json
import sqlite3
import threading
import time
from contextlib import closing
from datetime import date, datetime, timedelta
from pathlib import Path

import whoop_analytics as wa

STALE_SECONDS = 30 * 60


def daily_values(db, zone):
    # The Mac stores imported WHOOP history and NOOP's calculations separately.
    # Prefer imports, filling missing fields (e.g. strain on the transition day).
    rows = db.execute("""
        SELECT d.day, d.totalSleepMin, d.efficiency, d.avgHrv, d.restingHr, d.strain,
               d.recovery, d.steps, m.value AS sleepPerformance
        FROM dailyMetric d LEFT JOIN metricSeries m
          ON m.deviceId = d.deviceId AND m.day = d.day AND m.key = 'sleep_performance'
        WHERE d.deviceId IN ('my-whoop', 'my-whoop-noop')
        ORDER BY d.day, d.deviceId
    """)
    merged = {}
    for row in rows:
        day = date.fromisoformat(row['day'])
        values = merged.setdefault(day, {})
        for key in row.keys():
            if key != 'day' and row[key] is not None:
                values.setdefault(key, row[key])

    sessions = {}
    for row in db.execute("""
        SELECT deviceId, startTs, endTs FROM sleepSession
        WHERE deviceId IN ('my-whoop', 'my-whoop-noop') AND endTs > startTs
        ORDER BY deviceId, startTs
    """):
        day = datetime.fromtimestamp(row['endTs'] - 1, zone).date()
        sessions.setdefault((day, row['deviceId']), []).append((row['startTs'], row['endTs']))

    days = {}
    for day, values in merged.items():
        if not values:
            continue
        sleep = None
        if values.get('totalSleepMin', 0) > 0:
            sleep = {'minutes': round(values['totalSleepMin']), 'efficiency': values.get('efficiency')}
            periods = sessions.get((day, 'my-whoop')) or sessions.get((day, 'my-whoop-noop'))
            if periods:
                start, end = max(periods, key=lambda pair: pair[1] - pair[0])
                sleep.update(start=wa.utc_iso(start), end=wa.utc_iso(end),
                             inBedMinutes=round((end - start) / 60), sessions=len(periods))
        # NOOP stores 0–100. Training Plenum and noop-web display 0–21.
        strain = {'strain': round(values['strain'] * 0.21, 1)} if 'strain' in values else None
        days[day] = {'date': day.isoformat(), 'source': 'noop', 'sleep': sleep, 'strain': strain,
                     'hrv': round(values['avgHrv'], 1) if 'avgHrv' in values else None,
                     'rhr': values.get('restingHr'), 'steps': values.get('steps'),
                     'sleepPerformance': values.get('sleepPerformance'), 'noopRecovery': values.get('recovery')}
    scores = wa.score_days(days)
    return {day: {**values, **scores[day]} for day, values in days.items()}


def device_status(db):
    # The physical device id differs from the aggregate ids. Use indexed lookups
    # so the first request after a refresh doesn't scan millions of samples.
    device = db.execute("""SELECT id, model FROM pairedDevice WHERE status = 'active' AND brand = 'WHOOP' COLLATE NOCASE
                           ORDER BY lastSeenAt DESC LIMIT 1""").fetchone()
    if not device:
        return {}
    args = (device['id'],)
    hr = db.execute('SELECT ts, bpm FROM hrSample WHERE deviceId=? ORDER BY ts DESC LIMIT 1', args).fetchone()
    rr = db.execute('SELECT max(ts) FROM rrInterval WHERE deviceId=?', args).fetchone()
    battery = db.execute('SELECT soc FROM battery WHERE deviceId=? ORDER BY ts DESC LIMIT 1', args).fetchone()
    return {'model': device['model'], 'lastHrAt': hr['ts'] if hr else None, 'bpm': hr['bpm'] if hr else None,
            'lastRrAt': rr[0], 'batteryPercent': battery[0] if battery else None}


def pulse_for_day(db, start, end):
    """Min, mean and max per ten minutes. Keep gaps and 23/25-hour local days."""
    device = db.execute("""SELECT id FROM pairedDevice WHERE brand='WHOOP' COLLATE NOCASE
                           ORDER BY status='active' DESC, lastSeenAt DESC""")
    for row in device:
        samples = db.execute("""
            SELECT (ts - ?) / 600 AS bucket, min(bpm), avg(bpm), max(bpm), count(*)
            FROM hrSample WHERE deviceId=? AND ts>=? AND ts<? AND bpm>0
            GROUP BY bucket ORDER BY bucket
        """, (start, row['id'], start, end)).fetchall()
        if samples:
            return {'start': start, 'end': end,
                    'mean': round(sum(r[2] * r[4] for r in samples) / sum(r[4] for r in samples)),
                    'points': [[start + r[0] * 600, r[1], round(r[2], 1), r[3]] for r in samples]}
    return None


def sleep_detail(db, start, end):
    """Imported nights may have only totals. Only plot intervals actually recorded."""
    rows = db.execute("""
        SELECT deviceId, startTs, endTs, stagesJSON FROM sleepSession
        WHERE deviceId IN ('my-whoop', 'my-whoop-noop') AND endTs>? AND endTs<=? AND startTs<endTs
        ORDER BY deviceId, startTs
    """, (start, end)).fetchall()
    if not rows:
        return [], []
    sessions = [r for r in rows if r['deviceId'] == rows[0]['deviceId']]
    periods = [[r['startTs'], r['endTs']] for r in sessions]
    phases = []
    for row in sessions:
        try:
            values = json.loads(row['stagesJSON'] or '[]')
        except ValueError:
            continue
        if not isinstance(values, list):
            continue
        for part in values:
            if not isinstance(part, dict) or part.get('stage') not in ('wake', 'rem', 'light', 'deep'):
                continue
            left, right = part.get('start'), part.get('end')
            if isinstance(left, (int, float)) and isinstance(right, (int, float)) and row['startTs'] <= left < right <= row['endTs']:
                phases.append([left, right, part['stage']])
    return periods, phases


def day_detail(db, day, zone):
    start, end = wa.local_bounds(day, zone)
    periods, phases = sleep_detail(db, start, end)
    metrics = {}
    for row in db.execute("""
        SELECT lightMin, deepMin, remMin, respRateBpm, spo2Pct, activeKcalEst,
               coalesce(skinTempC, CASE WHEN skinTempDevC >= 20 THEN skinTempDevC END) AS skinTempC
        FROM dailyMetric WHERE day=? AND deviceId IN ('my-whoop', 'my-whoop-noop') ORDER BY deviceId
    """, (day.isoformat(),)):
        for key in row.keys():
            if row[key] is not None:
                metrics.setdefault(key, row[key])
    for key, value in db.execute("""
        SELECT key, value FROM metricSeries WHERE day=? AND deviceId IN ('my-whoop', 'my-whoop-noop')
          AND key IN ('stress', 'awake_min', 'sleep_need_min') AND value IS NOT NULL ORDER BY deviceId
    """, (day.isoformat(),)):
        metrics.setdefault(key, value)
    if phases:
        metrics.setdefault('awake_min', sum(b - a for a, b, stage in phases if stage == 'wake') / 60)
    workouts = [dict(row) for row in db.execute("""
        SELECT DISTINCT startTs, endTs, sport, avgHr, durationS FROM workout
        WHERE deviceId IN ('my-whoop', 'my-whoop-noop') AND startTs>=? AND startTs<? ORDER BY startTs
    """, (start, end))]
    return {'metrics': metrics, 'periods': periods, 'phases': phases, 'workouts': workouts,
            'pulse': pulse_for_day(db, start, end)}


class NoopSnapshot:
    """Cache only summaries. A replacement gets a new inode and a new connection."""

    def __init__(self, path, zone):
        self.path = Path(path).absolute()
        self.zone = zone
        self.lock = threading.Lock()
        self.stamp = None
        self.updated = None
        self.days = {}
        self.device = {}

    def connect(self):
        db = sqlite3.connect(self.path.as_uri() + '?mode=ro', uri=True, timeout=1)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        return db

    def dashboard(self, day):
        days, status = self.read()
        result = {'date': day.isoformat(), 'day': days.get(day),
                  'first': min(days).isoformat() if days else None,
                  'previous': max((d.isoformat() for d in days if d < day), default=None),
                  'next': min((d.isoformat() for d in days if d > day), default=None),
                  'history': [values for d, values in days.items() if day - timedelta(days=29) <= d <= day]}
        if status['lastError']:
            return {**result, 'unavailable': True}
        try:
            with closing(self.connect()) as db:
                details = day_detail(db, day, self.zone)
            if wa.utc_iso(self.path.stat().st_mtime) != status['snapshotAt']:
                # A replacement raced this request. Never mix two snapshot generations.
                return {**result, 'unavailable': True}
            return {**result, **details}
        except (sqlite3.Error, OSError):
            return {**result, 'unavailable': True}

    def read(self):
        with self.lock:
            error = None
            try:
                info = self.path.stat()
                stamp = (info.st_ino, info.st_mtime_ns, info.st_size)
                if stamp != self.stamp:
                    with closing(self.connect()) as db:
                        days = daily_values(db, self.zone)
                        device = device_status(db)
                    self.days, self.device = days, device
                    self.updated, self.stamp = info.st_mtime, stamp
            except (OSError, sqlite3.Error, ValueError, TypeError, OverflowError):
                error = 'NOOP-Kopie nicht lesbar. Bitte den Snapshot-Dienst auf dem Mac prüfen.'
            stale = bool(error) or time.time() - self.updated > STALE_SECONDS
            updated = wa.utc_iso(self.updated) if self.updated is not None else None
            latest = next(reversed(self.days.values()), None)
            status = {'today': datetime.now(self.zone).date().isoformat(), 'source': 'noop', 'connected': not error, 'snapshotAt': updated,
                      'stale': stale, 'lastError': error, 'device': self.device, 'days': len(self.days),
                      'analytics': {'computedAt': updated, 'latest': latest, 'computing': False,
                                    'nights': latest['nights'] if latest else 0,
                                    'provisionalAt': wa.PROVISIONAL, 'solidAt': wa.SOLID}}
            return self.days, status
