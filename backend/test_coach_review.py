"""Only synthetic sessions, streams and lap data."""
from datetime import date
import unittest

from coach_race import race_progress
from coach_review import compare, interval_detail, review_week, key_type


def step(secs, target=None, intensity='interval'):
    return {'kind': 'step', 'intensity': intensity, 'duration': {'type': 'time', 'value': secs},
            'target': target or {'type': 'power', 'low': 250, 'high': 275}}


SESSION = {'id': 'w', 'date': '2026-10-19', 'template': 'bike_vo2', 'minutes': 30, 'sport': 'ride',
           'steps': [step(10, intensity='warmup'), {'kind': 'repeat', 'count': 2, 'steps': [
               step(20), step(5, intensity='recovery')]}]}
ACTIVITY = {'id': 'a', 'minutes': 29, 'date': '2026-10-19', 'sport': 'ride', 'title': 'Training'}


class ReviewTests(unittest.TestCase):
    def test_race_measurements_do_not_infer_fitness_from_calendar_or_shorter_rides(self):
        day = date(2026, 9, 17)
        race = {'sport': 'ride', 'startDate': '2026-10-01', 'endDate': '2026-10-01',
                'targetSeconds': 14400, 'distanceKm': 120}
        plan = {'frame': {'status': 'active'}, 'settings': {'startDate': '2026-09-03'},
                'weeks': {'2026-W38': {'sessions': [
                    {'id': str(n), 'template': 'bike_z2', 'rendered': {'date': d, 'durationMin': 120, 'name': 'Locker'}}
                    for n, d in enumerate(['2026-09-15', '2026-09-17', '2026-09-19'])]}}}
        activity = {'sport': 'ride', 'date': date(2026, 9, 15), 'km': 65, 'minutes': 110,
                    'elapsed': 7200, 'climb': 900, 'efforts': []}
        data = race_progress(race, day, plan, [activity])
        self.assertEqual((data['timeline']['elapsed'], data['timeline']['total']), (14, 28))
        self.assertEqual((data['volume']['planned'], data['volume']['recorded']), (120, 110))
        self.assertEqual(data['climb']['recent']['value'], 900)
        powered = {**activity, 'efforts': [{'target': 1200, 'value': 245.1}, {'target': 300, 'value': 299.8}]}
        watts = race_progress({**race, 'distanceKm': 1.2}, day, plan, [powered])
        self.assertEqual([p['recent']['value'] for p in watts['power']], [300, 245])
        self.assertIsNone(watts['time']['recent'])  # 1200 s of power is not a time for 1200 m.
        self.assertIsNone(data['time']['recent'])
        self.assertIsNone(race_progress(race, day, plan, [])['volume']['recorded'])
        timed = race_progress(race, day, plan, [{**activity, 'km': 120, 'elapsed': 14300}])
        self.assertEqual(timed['time']['recent']['gapSeconds'], -100)
        self.assertNotIn('time', race_progress({**race, 'endDate': '2026-10-05'}, day, plan, [activity]))
        self.assertNotIn('km', race_progress({**race, 'sport': 'triathlon'}, day, plan, [activity]))

    def test_sunday_review_and_iso_year(self):
        self.assertEqual(review_week(date(2027, 1, 3)), '2026-W53')
        self.assertEqual(review_week(date(2027, 1, 4)), '2026-W53')
        self.assertEqual(key_type(SESSION), 'VO₂max')
        self.assertEqual(key_type({**SESSION, 'template': 'bike_threshold'}), 'Schwelle')

    def test_laps_take_precedence_and_no_gps_or_records_leave(self):
        laps = [{'timerSeconds': s, 'power': p, 'hrAvg': 150} for s, p in [(10, 100), (20, 260), (5, 120), (20, 230), (5, 120)]]
        records = [{'time': t, 'power': 250 if t < 20 else 200, 'lat': 10, 'lng': 20} for t in range(60)]
        data = interval_detail(SESSION, {'laps': laps, 'records': records})
        self.assertEqual((data['method'], data['inTarget'], data['assessed'], data['firstToLastPct']), ('laps', 1, 2, -11.5))
        self.assertEqual([row['inZonePct'] for row in data['intervals']], [50, 0])
        self.assertEqual([row['actual'] for row in data['intervals']], [260, 230])
        self.assertNotIn('lat', str(data))

    def test_estimates_and_partial_coverage_do_not_invent_an_interval(self):
        records = [{'time': t, 'power': 265} for t in range(10, 37)]
        data = interval_detail(SESSION, {'records': records})
        self.assertEqual((data['method'], data['assessed'], data['inTarget']), ('estimated', 1, 1))
        self.assertEqual(data['intervals'][1]['result'], 'unknown')
        paused = interval_detail(SESSION, {'records': records, 'timerSeconds': 40, 'elapsedSeconds': 60})
        self.assertEqual((paused['method'], paused['assessed']), ('unknown', 0))

    def test_one_shortened_lap_in_an_otherwise_aligned_set_stays_visible(self):
        laps = [{'timerSeconds': sec, 'power': 261} for sec in (10, 20, 5, 9, 5)]
        data = interval_detail(SESSION, {'laps': laps})
        self.assertEqual((data['method'], data['shortened']), ('laps', 1))
        self.assertEqual(data['intervals'][1]['durationPct'], 45)
        self.assertEqual(data['intervals'][1]['actualSeconds'], 9)

    def test_running_pace_direction(self):
        data = interval_detail({'steps': [step(60, {'type': 'pace', 'low': 290, 'high': 310})]},
                               {'laps': [{'timerSeconds': 60, 'speedAvg': 15}]})
        self.assertEqual((data['intervals'][0]['actual'], data['intervals'][0]['result']), (240, 'above'))

    def test_ambiguity_explicit_replacement_and_removed_session_keep_denominator(self):
        workouts = [SESSION, dict(SESSION, id='other')]
        def review(feedback):
            return compare('2026-W43', date(2026, 10, 25), workouts, [SESSION], [ACTIVITY], feedback)
        self.assertEqual(review({})['counts'], {'ambiguous': 2})
        summary = review({'w': {'status': 'replaced', 'activityId': 'a'}})
        self.assertEqual(summary['counts'], {'replaced': 1, 'removed': 1})
        self.assertNotIn('execution', summary['sessions'][0])
        self.assertEqual((summary['originalMinutes'], summary['plannedMinutes'], summary['recordedMinutes']), (60, 30, 29))
        self.assertEqual(review({'other': {'status': 'missed'}})['counts'], {'missed': 1, 'matched': 1})
        self.assertEqual(review({'other': {'status': 'completed', 'activityId': 'a'}})['counts'], {'completed': 1, 'unrecorded': 1})
