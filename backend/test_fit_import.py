"""Run: python -m unittest -v test_fit_import (isolated temporary database)."""
import gzip
import io
import json
import os
from pathlib import Path
import sqlite3
import struct
import tempfile
import unittest
from unittest.mock import patch
from datetime import datetime

from fit_import import parse_fit_file, FitImportError


def crc(data):
    value = 0
    for byte in data:
        value ^= byte
        for _ in range(8):
            value = (value >> 1) ^ (0xA001 if value & 1 else 0)
    return value


def definition(local, global_id, fields):
    return bytes([0x40 | local, 0, 0]) + struct.pack('<HB', global_id, len(fields)) + b''.join(bytes(f) for f in fields)


def fit_fixture(count=3, multisport=False, file_type=4, missing_timer=False):
    # Tiny binary files exercise the real FIT decoder, including CRC, scaling and sentinels.
    start = 1136073600  # fixed FIT epoch seconds
    body = definition(0, 0, [(0, 1, 0)]) + bytes([0, file_type])
    body += definition(1, 20, [(253, 4, 0x86), (3, 1, 2), (7, 2, 0x84), (6, 2, 0x84), (73, 4, 0x86), (0, 4, 0x85), (1, 4, 0x85)])
    for i in range(count):
        body += bytes([1]) + struct.pack('<IBHHIii', start + i * 3, 140 if i != 1 else 255,
                                         0 if i == 0 else 65535 if i == 1 else 220,
                                         1000, 0 if i == 0 else 2500, 0, 0)
    fields = [(2, 4, 0x86), (5, 1, 0), (7, 4, 0x86), (8, 4, 0x86), (9, 4, 0x86), (16, 1, 2), (20, 2, 0x84)]
    body += definition(2, 18, fields)
    body += bytes([2]) + struct.pack('<IBIIIBH', start, 2, 20500, 0xFFFFFFFF if missing_timer else 10250, 123456, 140, 0)
    if multisport:
        body += bytes([2]) + struct.pack('<IBIIIBH', start + 30, 1, 12500, 11000, 45678, 155, 200)
    header = struct.pack('<BBHI4s', 12, 0x20, 2100, len(body), b'.FIT')
    content = header + body
    return content + struct.pack('<H', crc(content))


class FitTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temp.name)
        os.environ['DATABASE_URL'] = 'sqlite:///' + str(cls.root / 'test.db').replace('\\', '/')
        os.environ['UPLOAD_FOLDER'] = str(cls.root / 'uploads')
        os.environ['TRAINHUB_AI_ENCRYPTION_KEY_FILE'] = str(cls.root / 'ai-encryption-key.txt')  # Never the real key file.
        import app as backend
        cls.backend = backend
        backend.initialize_database()
        backend.app.config['TESTING'] = True
        cls.client = backend.app.test_client()

    @classmethod
    def tearDownClass(cls):
        with cls.backend.app.app_context():
            cls.backend.db.session.remove()
            cls.backend.db.engine.dispose()
        cls.temp.cleanup()

    def setUp(self):
        with self.backend.app.app_context():
            self.backend.PlannedWorkout.query.delete()
            self.backend.AnalyticsCache.query.delete()
            self.backend.PreviewCache.query.delete()
            self.backend.BestEffortCache.query.delete()
            self.backend.Activity.query.delete()
            self.backend.db.session.commit()
        for path in (self.root / 'uploads').iterdir():
            path.unlink()

    def parse(self, content):
        path = self.root / 'fixture.fit'
        path.write_bytes(content)
        return parse_fit_file(path)

    def test_analytics_api_settings_cache_and_refresh(self):
        uploaded = self.upload(fit_fixture()).get_json()
        response = self.client.get('/api/analytics?year=all&timezone=Europe/Berlin')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()['totals']['count'], 1)
        self.assertIsNone(response.get_json()['totals']['elevation'])
        with self.backend.app.app_context():
            self.assertEqual(self.backend.AnalyticsCache.query.count(), 1)
        saved = self.client.put('/api/user', json={'ftp': 234, 'maxHr': 187})
        self.assertEqual(saved.get_json()['ftp'], 234)
        with patch.object(self.backend, 'activity_summary', side_effect=AssertionError('cache missed')):
            cached = self.client.get('/api/analytics?year=all').get_json()
        self.assertEqual(cached['settings'], {'ftp': 234, 'maxHr': 187})
        self.client.put('/api/activities/' + uploaded['id'], json={'sport': 'run'})
        self.assertEqual(self.client.get('/api/analytics?year=all').get_json()['cyclingYears'], [])
        self.client.delete('/api/activities/' + uploaded['id'])
        self.assertEqual(self.client.get('/api/analytics?year=all').get_json()['totals']['count'], 0)
        with self.backend.app.app_context():
            self.assertEqual(self.backend.AnalyticsCache.query.count(), 0)

    def test_activity_pages_get_load_zones_and_previews_from_the_cache(self):
        with self.backend.app.app_context():
            points = [{'time': t, 'power': 200, 'hr': 150, 'lat': 48 + t / 1e5, 'lng': 9} for t in range(3601)]
            self.backend.db.session.add_all([
                self.backend.Activity(id='ride', user_id=self.backend.DEMO_USER_ID, title='Fahrt', sport='ride', date=datetime(2026, 9, 1),
                                      duration=60, time_series=json.dumps(points)),
                self.backend.Activity(id='manual', user_id=self.backend.DEMO_USER_ID, title='Kraft', sport='run', date=datetime(2026, 9, 2), duration=30)])
            self.backend.db.session.commit()
        self.client.put('/api/user', json={'ftp': 200, 'maxHr': 200})
        detail = self.client.get('/api/activities/ride').get_json()
        self.assertEqual(len(detail['timeSeries']), 3601)
        self.assertEqual((detail['analysis']['load'], detail['analysis']['loadSource'], detail['analysis']['np']), (100, 'power', 200))
        first = self.client.get('/api/activities/previews?ids=ride,manual,unknown').get_json()
        self.assertEqual(set(first), {'ride', 'manual'})
        self.assertEqual(first['ride']['curve'], {'key': 'power', 'values': [200] * 60})
        self.assertTrue(first['ride']['route'].startswith('M50.0,100.0 '))
        self.assertEqual(first['manual'], {'route': None, 'curve': None, 'load': None, 'loadSource': None, 'np': None})
        self.client.put('/api/user', json={'ftp': 250})
        with patch.object(self.backend, 'activity_summary', side_effect=AssertionError('cache missed')), \
                patch.object(self.backend, 'preview', side_effect=AssertionError('cache missed')):
            self.assertEqual(self.client.get('/api/activities/previews?ids=ride').get_json()['ride']['load'], 64)
        self.assertEqual(self.client.get('/api/activities/previews').get_json(), {})
        self.client.put('/api/activities/ride', json={'sport': 'run'})
        self.assertEqual(self.client.get('/api/activities/previews?ids=ride').get_json()['ride']['curve']['key'], 'hr')
        self.client.delete('/api/activities/ride')
        with self.backend.app.app_context():
            self.assertEqual(self.backend.PreviewCache.query.filter_by(activity_id='ride').count(), 0)
        self.client.put('/api/user', json={'ftp': None, 'maxHr': None})

    def test_analytics_rejects_invalid_settings_and_filters(self):
        for query in ('year=nope', 'year=9999', 'timezone=invalid', 'sport=invalid'):
            self.assertEqual(self.client.get('/api/analytics?' + query).status_code, 400)
        for data in ({'ftp': 0}, {'ftp': '250'}, {'maxHr': 999}, {'ftp': True}):
            self.assertEqual(self.client.put('/api/user', json=data).status_code, 400)
        self.assertEqual(self.client.put('/api/user', json={'ftp': None, 'maxHr': None}).status_code, 200)

    def test_profile_fields_are_validated_and_saved(self):
        for data in ({'name': ''}, {'name': '   '}, {'name': 5}, {'name': 'x' * 101}, {'age': 0}, {'age': 30.5},
                     {'age': True}, {'weight': 5}, {'weight': '70'}, [], 'ftp'):
            self.assertEqual(self.client.put('/api/user', json=data).status_code, 400, data)
        saved = self.client.put('/api/user', json={'name': '  Alex Muster ', 'age': 41, 'weight': 68.5}).get_json()
        self.assertEqual((saved['name'], saved['age'], saved['weight']), ('Alex Muster', 41, 68.5))
        cleared = self.client.put('/api/user', json={'age': None, 'weight': None}).get_json()
        self.assertEqual((cleared['name'], cleared['age'], cleared['weight']), ('Alex Muster', None, None))

    def upload(self, content, filename='activity.fit'):
        return self.client.post('/api/upload', data={'file': (io.BytesIO(content), filename)}, content_type='multipart/form-data')

    def test_move_export_and_reimport_multisport(self):
        raw = fit_fixture(multisport=True)
        lap = definition(3, 19, [(2, 4, 0x86), (253, 4, 0x86)]) + struct.pack('<BII', 3, 1136073603, 1136073605)
        body = raw[:4] + struct.pack('<I', len(raw) - 14 + len(lap)) + raw[8:-2] + lap
        content = gzip.compress(body + struct.pack('<H', crc(body)))
        original = self.upload(content, 'test.fit.gz').json
        url = '/api/activities/' + original['id']
        for invalid in [None, 42, '2026-02-29T10:00Z', '2026-04-04', '2026-04-04T14:00', '2026-04-04T25:30Z']:
            self.assertEqual(self.client.put(url, json={'date': invalid, 'title': 'bad'}).status_code, 400)
        self.assertEqual(self.client.get(url).json, original)
        self.assertEqual(self.client.put(url, json={'date': '2026-02-01T10:00Z'}).status_code, 200)
        saved = self.client.put(url, json={'date': '2027-01-02T00:01:02+01:00'}).json
        self.assertEqual(saved['title'], 'Multisport · 02.01.2027')
        detail = self.client.get(url).json
        self.assertEqual(detail['date'], '2027-01-01T23:01:02Z')
        self.assertEqual(detail['fitDetails']['laps'][0]['startTime'], '2027-01-01T23:01:05Z')
        self.assertEqual(detail['fitDetails']['sessions'][1]['startTime'], '2027-01-01T23:01:32Z')
        self.assertEqual(detail['timeSeries'][-1]['timestamp'], '2027-01-01T23:01:08Z')
        for key in ('distance', 'duration', 'timerSeconds', 'elapsedSeconds'):
            self.assertEqual(original[key], detail[key])
        self.assertEqual(self.client.get('/api/analytics?year=2027').json['totals']['count'], 2)
        with self.client.get(original['originalFileUrl']) as download:
            self.assertEqual(download.data, content)
        exported, records = self.parse(self.client.get(detail['exportUrl']).data)
        self.assertEqual(records, detail['timeSeries'])
        self.assertEqual(exported['fit_details']['laps'], detail['fitDetails']['laps'])
        self.assertEqual(exported['fit_details']['sessions'], detail['fitDetails']['sessions'])
        self.assertEqual(self.upload(content, 'test.fit.gz').status_code, 409)
        self.client.put(url, json={'title': 'Training im Park'})
        self.assertEqual(self.client.put(url, json={'date': original['date']}).json['title'], 'Training im Park')

    def test_clock_jump_repair_requires_explicit_choice(self):
        raw = fit_fixture()
        body = raw[:-2].replace(struct.pack('<I', 1136073606), struct.pack('<I', 1136073600 + 86421))
        original = self.upload(body + struct.pack('<H', crc(body))).json
        url = '/api/activities/' + original['id']
        self.assertTrue(original['canRepairClockJump'])
        data = {'date': '2026-01-01T10:00:00Z'}
        self.client.put(url, json=data)
        self.assertEqual(self.client.get(url).json['timeSeries'][-1]['time'], 86421)
        self.assertEqual(self.client.put(url, json={**data, 'repairClockJump': True}).status_code, 200)
        detail = self.client.get(url).json
        self.assertEqual(detail['timeSeries'][-1]['time'], 21)
        self.assertEqual(self.parse(self.client.get(detail['exportUrl']).data)[1], detail['timeSeries'])
        self.assertNotIn('canRepairClockJump', detail)

    def test_xml_export_preserves_intervals_and_lap(self):
        from activity_time import xml_export
        tcx = (b'<Activity><Id>2025-01-01T10:00:00Z</Id><Lap StartTime="2025-01-01T10:00:00Z">'
               b'<Trackpoint><Time>2025-01-01T10:00:00Z</Time></Trackpoint>'
               b'<Trackpoint><Time>2025-01-01T10:00:04Z</Time></Trackpoint></Lap></Activity>')
        gpx = b'<gpx><trkpt><time>2025-01-01T10:00:00Z</time></trkpt></gpx>'
        start = datetime(2026, 1, 1, 11)
        with patch.dict(os.environ, {'TRAINHUB_TIMEZONE': 'Europe/Berlin'}):
            exported = xml_export(tcx, start, '.tcx')
            self.assertEqual(exported.count(b'2026-01-01T10:00:00Z'), 3)
            self.assertIn(b'2026-01-01T10:00:04Z', exported)
            self.assertIn(b'2026-01-01T10:00:00Z', xml_export(gpx, start, '.gpx'))

    def test_move_manual_activity_and_cached_best_efforts(self):
        self.add_effort_activity('first', '2025-06-01', 200)
        self.client.get('/api/best-efforts?year=2025')
        saved = self.client.put('/api/activities/first', json={'date': '2026-06-01T14:30:01'}).json
        self.assertEqual(saved['date'], '2026-06-01T14:30:01')
        self.assertIsNone(self.client.get('/api/best-efforts?year=2025').json['efforts'][0]['value'])
        self.assertEqual(self.client.get('/api/best-efforts?year=2026').json['efforts'][0]['value'], 200)

    def test_exact_time_zero_missing_enhanced_fields_and_gps(self):
        summary, points = self.parse(fit_fixture())
        self.assertEqual([p['time'] for p in points], [0, 3, 6])
        self.assertTrue(points[0]['timestamp'].endswith('Z'))
        self.assertEqual(points[0]['power'], 0)
        self.assertEqual(points[0]['speed'], 0)
        self.assertNotIn('power', points[1])
        self.assertNotIn('hr', points[1])
        self.assertEqual(points[1]['speed'], 9)
        self.assertEqual(points[0]['lat'], 0)
        self.assertEqual(points[0]['lng'], 0)
        self.assertEqual(summary['duration'] * 60, 10.25)
        self.assertEqual(summary['fit_details']['elapsedSeconds'], 20.5)
        self.assertEqual(summary['power_avg'], 0)
        self.assertAlmostEqual(summary['distance'], 1.23456)

    def test_multisport_keeps_each_session(self):
        summary, _ = self.parse(fit_fixture(multisport=True))
        self.assertEqual(summary['sport'], 'multisport')
        self.assertEqual([s['sport'] for s in summary['fit_details']['sessions']], ['ride', 'run'])
        self.assertEqual(summary['fit_details']['timerSeconds'], 21.25)
        self.assertEqual(summary['fit_details']['elapsedSeconds'], 42.5)
        self.assertIsNone(summary['hr_avg'])
        self.assertAlmostEqual(summary['distance'], 1.69134)

    def test_missing_timer_stays_missing(self):
        summary, _ = self.parse(fit_fixture(missing_timer=True))
        self.assertIsNone(summary['duration'])
        self.assertIsNone(summary['fit_details']['timerSeconds'])

    def test_invalid_crc_truncated_and_non_activity_rejected(self):
        valid = fit_fixture()
        for content in (b'not a fit', valid[:-4], valid[:-1] + bytes([valid[-1] ^ 1]), fit_fixture(file_type=5)):
            with self.subTest(size=len(content)), self.assertRaises(FitImportError):
                self.parse(content)

    def test_full_recording_persists_original_and_duplicate_does_not_write(self):
        content = fit_fixture(count=6001)
        response = self.upload(content, 'recording.FIT')
        self.assertEqual(response.status_code, 201, response.json)
        activity = response.json
        self.assertEqual(len(activity['timeSeries']), 6001)
        self.assertEqual(activity['timerSeconds'], 10.25)
        self.assertEqual(activity['fitDetails']['recordCount'], 6001)
        self.assertTrue(activity['date'].endswith('Z'))
        with self.backend.app.app_context():
            self.backend.db.session.remove()
        persisted = self.client.get('/api/activities/' + activity['id']).json
        self.assertEqual(persisted, activity)
        downloaded = self.client.get(activity['originalFileUrl'])
        self.assertEqual(downloaded.data, content)
        downloaded.close()
        duplicate = self.upload(gzip.compress(content), 'copy.fit.gz')
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(duplicate.json['existing_id'], activity['id'])
        self.assertEqual(len(self.client.get('/api/activities').json), 1)
        self.assertEqual(len(list((self.root / 'uploads').iterdir())), 1)

    def test_compressed_original_is_preserved(self):
        content = gzip.compress(fit_fixture())
        response = self.upload(content, 'recording.fit.gz')
        self.assertEqual(response.status_code, 201, response.json)
        self.assertEqual(response.json['source'], '.fit.gz')
        original = self.client.get(response.json['originalFileUrl'])
        self.assertEqual(original.data, content)
        original.close()

    def test_batch_summary_keeps_full_recording_in_database(self):
        content = fit_fixture(count=6001)
        response = self.client.post('/api/upload?summary=1', data={'file': (io.BytesIO(content), 'batch.fit')})
        self.assertEqual(response.status_code, 201, response.json)
        self.assertNotIn('timeSeries', response.json)
        self.assertEqual(response.json['origin'], 'file')
        self.assertTrue(response.json['importedAt'].endswith('Z'))
        detail = self.client.get('/api/activities/' + response.json['id']).json
        self.assertEqual(len(detail['timeSeries']), 6001)
        self.assertEqual(detail['fitDetails']['recordCount'], 6001)
        self.assertEqual(detail['timerSeconds'], response.json['timerSeconds'])

    def test_bad_upload_cleanup_and_json_errors(self):
        for content, filename, status in [(b'bad', 'bad.fit', 422), (b'bad', 'bad.fit.gz', 422), (b'bad', 'bad.txt', 400)]:
            response = self.upload(content, filename)
            self.assertEqual(response.status_code, status)
            self.assertIn('error', response.json)
        self.assertEqual(list((self.root / 'uploads').iterdir()), [])
        self.assertEqual(self.client.get('/api/activities').json, [])

    def test_decompressed_size_limit(self):
        with patch('fit_import.MAX_FIT_BYTES', 100):
            response = self.upload(gzip.compress(b'x' * 101), 'large.fit.gz')
        self.assertEqual(response.status_code, 422)
        self.assertEqual(list((self.root / 'uploads').iterdir()), [])

    def test_http_size_limit(self):
        with patch.dict(self.backend.app.config, MAX_CONTENT_LENGTH=100):
            response = self.upload(b'x' * 101)
        self.assertEqual(response.status_code, 413)
        self.assertIn('error', response.json)

    def test_existing_schema_migration_is_idempotent(self):
        # The app's existing database is never used by these tests.
        with self.backend.app.app_context():
            self.backend.db.session.remove()
            self.backend.db.engine.dispose()
        connection = sqlite3.connect(self.root / 'test.db')
        connection.execute('ALTER TABLE activity DROP COLUMN fit_details')
        connection.commit()
        connection.close()
        self.backend.initialize_database()
        self.backend.initialize_database()
        self.assertEqual(self.upload(fit_fixture()).status_code, 201)

    def test_databases_from_before_the_ai_switch_start_with_it_on(self):
        with self.backend.app.app_context():
            self.backend.db.session.remove()
            self.backend.db.engine.dispose()
        connection = sqlite3.connect(self.root / 'test.db')
        connection.execute('ALTER TABLE user DROP COLUMN ai_enabled')
        connection.commit()
        connection.close()
        self.backend.initialize_database()
        self.assertIs(self.client.get('/api/user').json['aiEnabled'], True)
        self.assertIs(self.client.put('/api/user', json={'aiEnabled': False}).json['aiEnabled'], False)
        self.addCleanup(self.client.put, '/api/user', json={'aiEnabled': True})
        self.backend.initialize_database()
        self.assertIs(self.client.get('/api/user').json['aiEnabled'], False)  # A restart keeps the choice.

    def test_older_table_gets_recordings_as_last_column_without_losing_data(self):
        # Older databases kept fit_details and created_at behind time_series (see Activity.time_series).
        created = self.upload(fit_fixture()).json
        before = self.client.get(f'/api/activities/{created["id"]}').json
        listed = self.client.get('/api/activities').json
        self.assertEqual(self.client.get('/api/analytics?year=2006').status_code, 200)  # fills analytics_cache
        with self.backend.app.app_context():
            self.backend.db.session.remove()
            self.backend.db.engine.dispose()
        connection = sqlite3.connect(self.root / 'test.db')
        old = [row[1] for row in connection.execute('PRAGMA table_info(activity)') if row[1] not in ('time_series', 'fit_details', 'created_at')]
        order = old + ['time_series', 'fit_details', 'created_at']
        connection.execute(f'CREATE TABLE activity_old AS SELECT {", ".join(order)} FROM activity')
        connection.execute('DROP TABLE activity')
        connection.execute('ALTER TABLE activity_old RENAME TO activity')
        connection.commit()
        connection.close()
        self.backend.initialize_database()
        self.backend.initialize_database()
        connection = sqlite3.connect(self.root / 'test.db')
        columns = [row[1] for row in connection.execute('PRAGMA table_info(activity)')]
        primary = [row[1] for row in connection.execute('PRAGMA table_info(activity)') if row[5]]
        caches = connection.execute('SELECT COUNT(*) FROM analytics_cache WHERE activity_id = ?', (created['id'],)).fetchone()[0]
        connection.close()
        self.assertEqual(columns[-1], 'time_series')
        self.assertEqual(sorted(columns), sorted(order))
        self.assertEqual(primary, ['id'])
        self.assertEqual(caches, 1)
        self.assertEqual(self.client.get(f'/api/activities/{created["id"]}').json, before)
        self.assertEqual(self.client.get('/api/activities').json, listed)
        self.assertEqual(self.client.delete(f'/api/activities/{created["id"]}').status_code, 200)

    def test_planned_workout_save_reload_edit_export_delete_keeps_activities_separate(self):
        from test_workout_export import example
        from garmin_fit_sdk import Decoder, Stream
        workout = example()
        self.client.post('/api/activities/manual', json={'title': 'Completed ride', 'sport': 'ride', 'date': '2026-09-23', 'duration': 60})
        before = self.client.get('/api/activities').json
        self.assertEqual(before[0]['origin'], 'manual')
        created = self.client.post('/api/workouts', json=workout)
        self.assertEqual(created.status_code, 201)
        identity = created.json['id']
        self.backend.initialize_database()  # Existing activities and plans survive startup.
        self.assertEqual(self.backend.app.test_client().get('/api/workouts').json, [created.json])
        workout.update(name='Changed workout', date='2026-09-25', sport='ride')
        updated = self.client.put(f'/api/workouts/{identity}', json=workout)
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json['id'], identity)
        download = self.client.post('/api/workouts/export', json=updated.json)
        self.assertEqual(download.status_code, 200)
        self.assertIn('2026-09-25_Changed_workout.fit', download.headers['Content-Disposition'])
        self.assertEqual(download.mimetype, 'application/vnd.ant.fit')
        self.assertTrue(Decoder(Stream.from_byte_array(bytearray(download.data))).check_integrity())
        decoded, errors = Decoder(Stream.from_byte_array(bytearray(download.data))).read()
        self.assertEqual(errors, [])
        self.assertEqual(decoded['workout_mesgs'][0]['wkt_name'], '25.09.2026 · Changed workout')
        self.assertEqual(self.client.get('/api/workouts').json, [updated.json])
        self.assertEqual(self.client.get('/api/activities').json, before)
        self.assertEqual(self.client.delete(f'/api/workouts/{identity}').status_code, 204)
        self.assertEqual(self.client.get('/api/workouts').json, [])
        self.assertEqual(self.client.get('/api/activities').json, before)
        self.assertEqual(self.client.put(f'/api/workouts/{identity}', json=workout).status_code, 404)

    def test_invalid_workout_requests_do_not_save_or_export(self):
        from test_workout_export import example
        for payload in [None, [], {}, {**example(), 'steps': []}]:
            for path in ['/api/workouts', '/api/workouts/export']:
                response = self.client.post(path, json=payload)
                self.assertEqual(response.status_code, 400)
                self.assertIn('error', response.json)
        self.assertEqual(self.client.get('/api/workouts').json, [])
        created = self.client.post('/api/workouts', json=example()).json
        self.assertEqual(self.client.put('/api/workouts/' + created['id'], json={'name': ''}).status_code, 400)
        self.assertEqual(self.client.get('/api/workouts').json, [created])
        with patch.object(self.backend, 'export_workout', side_effect=RuntimeError('CRC failed')):
            self.assertEqual(self.client.post('/api/workouts/export', json=example()).status_code, 500)

    def test_selected_workouts_download_as_one_zip_of_fit_files(self):
        import zipfile
        from test_workout_export import example
        from garmin_fit_sdk import Decoder, Stream
        later = self.client.post('/api/workouts', json={**example(), 'name': 'Later', 'date': '2026-09-27'}).json
        skipped = self.client.post('/api/workouts', json={**example(), 'name': 'Skipped', 'date': '2026-09-26'}).json
        first = self.client.post('/api/workouts', json={**example(), 'name': 'First', 'date': '2026-09-25'}).json
        download = self.client.post('/api/workouts/export-selection', json={'ids': [later['id'], first['id']]})
        self.assertEqual(download.status_code, 200)
        self.assertEqual(download.mimetype, 'application/zip')
        self.assertIn('trainhub_2026-09-25_2026-09-27.zip', download.headers['Content-Disposition'])
        with zipfile.ZipFile(io.BytesIO(download.data)) as bundle:
            self.assertEqual(bundle.namelist(), ['2026-09-25_001_First.fit', '2026-09-27_002_Later.fit'])
            decoded, errors = Decoder(Stream.from_byte_array(bytearray(bundle.read('2026-09-27_002_Later.fit')))).read()
        self.assertEqual(errors, [])
        self.assertEqual(decoded['workout_mesgs'][0]['wkt_name'], '27.09.2026 · Later')
        self.assertIn(skipped, self.client.get('/api/workouts').json)
        for payload in [None, {}, {'ids': []}, {'ids': 'x'}, {'ids': [1]}]:
            self.assertEqual(self.client.post('/api/workouts/export-selection', json=payload).status_code, 400)
        self.assertEqual(self.client.post('/api/workouts/export-selection', json={'ids': [first['id'], 'gone']}).status_code, 404)

    def add_effort_activity(self, identity, date, power, sport='ride'):
        self.client.get('/api/health')
        with self.backend.app.app_context():
            activity = self.backend.Activity(id=identity, user_id=self.backend.DEMO_USER_ID, title=identity,
                sport=sport, date=datetime.fromisoformat(date),
                time_series=json.dumps([{'time': t, 'power': power, 'distance': t * 10} for t in range(0, 61, 10)]))
            self.backend.db.session.add(activity)
            self.backend.db.session.commit()

    def test_best_efforts_filter_local_year_sport_and_all_time(self):
        self.add_effort_activity('older', '2025-06-01', 400)
        self.add_effort_activity('boundary', '2025-12-31T23:30:00', 300)
        self.add_effort_activity('newer', '2026-06-01', 200)
        self.add_effort_activity('run', '2026-06-01', 900, 'run')
        result = self.client.get('/api/best-efforts?sport=ride&year=2026&timezone=Europe/Berlin').json
        self.assertEqual(result['efforts'][0]['activity']['id'], 'boundary')
        self.assertEqual(result['efforts'][0]['value'], 300)
        self.assertIsNone(result['efforts'][-1]['value'])
        self.assertEqual(result['years'], [2026, 2025])
        result = self.client.get('/api/best-efforts?sport=ride&year=all').json
        self.assertEqual(result['efforts'][0]['activity']['id'], 'older')
        result = self.client.get('/api/best-efforts?sport=run&year=2026').json
        self.assertEqual(result['efforts'][0]['value'], 40)
        self.assertEqual(result['efforts'][0]['activity']['id'], 'run')

    def test_best_effort_cache_updates_after_upload_sport_change_and_deletion(self):
        self.add_effort_activity('first', '2026-06-01', 200)
        self.client.get('/api/best-efforts?year=2026')
        with patch.object(self.backend, 'activity_efforts', side_effect=AssertionError('Must use cache')):
            self.assertEqual(self.client.get('/api/best-efforts?year=all').json['efforts'][0]['value'], 200)
        self.add_effort_activity('second', '2026-06-02', 300)
        self.assertEqual(self.client.get('/api/best-efforts?year=2026').json['efforts'][0]['value'], 300)
        self.client.put('/api/activities/second', json={'sport': 'run'})
        self.assertEqual(self.client.get('/api/best-efforts?year=2026').json['efforts'][0]['value'], 200)
        self.assertEqual(self.client.get('/api/best-efforts?year=2026&sport=run').json['efforts'][0]['value'], 40)
        self.client.delete('/api/activities/first')
        self.assertIsNone(self.client.get('/api/best-efforts?year=2026').json['efforts'][0]['value'])
        with self.backend.app.app_context():
            self.assertIsNone(self.backend.db.session.get(self.backend.BestEffortCache, 'first'))

    def test_best_effort_missing_data_and_invalid_filters(self):
        self.client.post('/api/activities/manual', json={'title': 'Only summary', 'sport': 'ride', 'date': '2026-06-01', 'duration': 120, 'power': 999})
        result = self.client.get('/api/best-efforts?year=2026').json
        self.assertTrue(all(effort['value'] is None for effort in result['efforts']))
        for query in ['sport=swim', 'year=bad', 'year=99999', 'timezone=Not/AZone']:
            self.assertEqual(self.client.get('/api/best-efforts?' + query).status_code, 400)


if __name__ == '__main__':
    unittest.main()
