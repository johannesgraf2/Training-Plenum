"""OAuth and uploads against a fake Strava transport, with a temporary local database."""
import importlib.util
import io
import json
import os
import sqlite3
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

from cryptography.fernet import Fernet
import requests

import strava
from test_fit_import import fit_fixture


def reply(data, status=200):
    return Mock(status_code=status, ok=status < 400, json=lambda: data)


class StravaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        cls.path = Path(temp.name) / 'strava.db'
        env = patch.dict(os.environ, DATABASE_URL='sqlite:///' + cls.path.as_posix(), UPLOAD_FOLDER=temp.name,
                         TRAINHUB_AI_ENCRYPTION_KEY=Fernet.generate_key().decode(), STRAVA_CLIENT_ID='123',
                         STRAVA_CLIENT_SECRET='client-secret', STRAVA_REDIRECT_URI='http://localhost:5000/api/strava/callback')
        env.start()
        cls.addClassCleanup(env.stop)
        spec = importlib.util.spec_from_file_location('strava_test_application', Path(__file__).with_name('app.py'))
        cls.backend = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = cls.backend
        spec.loader.exec_module(cls.backend)
        cls.backend.initialize_database()
        cls.backend.app.config['TESTING'] = True

    @classmethod
    def tearDownClass(cls):
        with cls.backend.app.app_context():
            cls.backend.db.session.remove()
            cls.backend.db.engine.dispose()

    def setUp(self):
        with sqlite3.connect(self.path) as con:
            for table in ('strava_account', 'strava_upload', 'activity', 'analytics_cache'):
                con.execute(f'DELETE FROM {table}')
        self.client = self.backend.app.test_client()
        transport = patch.object(strava.requests, 'request')
        self.http = transport.start()
        self.addCleanup(transport.stop)
        self.tokens = dict(access_token='access-private', refresh_token='refresh-private',
                           athlete={'id': 42}, expires_at=int(time.time()) + 3600)
        self.raw = fit_fixture()
        self.activity = self.client.post('/api/upload', data={'file': (io.BytesIO(self.raw), 'test.fit')}).json
        self.url = '/api/strava/activities/' + self.activity['id']

    def authorize(self):
        response = self.client.get('/api/strava/connect')
        self.assertNotIn('client-secret', response.location)
        query = parse_qs(urlsplit(response.location).query)
        self.assertEqual(set(query['scope'][0].split(',')), strava.SCOPES)
        return {'state': query['state'][0], 'code': 'code', 'scope': query['scope'][0]}

    def login(self):
        self.http.return_value = reply(self.tokens)
        args = self.authorize()
        self.assertEqual(self.client.get(strava.CALLBACK, query_string=args).status_code, 200)
        self.assertEqual(self.client.get(strava.CALLBACK, query_string=args).status_code, 400)
        self.http.reset_mock()

    def test_oauth_state_scope_origin_and_configuration(self):
        args = self.authorize()
        for change, code in [({'state': 'wrong'}, 400), ({'scope': 'activity:write'}, 403), ({'error': 'access_denied'}, 400)]:
            self.assertEqual(self.client.get(strava.CALLBACK, query_string={**args, **change}).status_code, code)
        self.assertEqual(self.client.post(self.url, json={}, headers={'Origin': 'http://example.org'}).status_code, 403)
        self.assertEqual(self.client.post(self.url, json={}).status_code, 401)
        with patch.dict(os.environ, STRAVA_CLIENT_SECRET=''):
            self.assertIsNone(self.client.get('/api/strava').json['connectUrl'])
            self.assertEqual(self.client.get('/api/strava/connect').status_code, 503)
        self.http.assert_not_called()

    def test_encrypted_refresh_and_revoke(self):
        self.tokens['expires_at'] = 1
        self.login()
        self.assertTrue(self.client.get('/api/strava').json['connected'])
        with sqlite3.connect(self.path) as con:
            stored = con.execute('SELECT tokens FROM strava_account').fetchone()[0]
        self.assertNotIn('access-private', stored)
        self.assertNotIn('refresh-private', stored)
        self.http.side_effect = [reply(dict(self.tokens, access_token='new', refresh_token='rotated',
                                            expires_at=int(time.time()) + 500)), reply({})]
        self.assertFalse(self.client.delete('/api/strava').json['connected'])
        refresh, revoke = self.http.call_args_list
        self.assertEqual(refresh.kwargs['data']['refresh_token'], 'refresh-private')
        self.assertEqual(revoke.args[1], strava.BASE + '/oauth/deauthorize')
        self.assertEqual(revoke.kwargs['data'], {'access_token': 'new'})
        self.assertFalse(self.client.get('/api/strava').json['connected'])

    def test_upload_checks_original_and_corrected_start_and_polls_without_sending_twice(self):
        self.login()
        original = self.activity['date']
        with self.backend.app.app_context():
            activity = self.backend.db.session.get(self.backend.Activity, self.activity['id'])
            activity.fit_details = json.dumps({**self.activity['fitDetails'], 'originalStartTime': '2024-12-01T21:22:23Z'})
            self.backend.db.session.commit()
        self.http.side_effect = [reply([]), reply([]), reply({'id_str': '71'}), reply({'activity_id': 123})]
        with patch.dict(self.backend.app.extensions, activity_export=lambda a: (b'corrected', '.fit')):
            self.assertEqual(self.client.post(self.url, json={}).status_code, 202)
            self.assertEqual(self.client.get(self.url).json['activityId'], '123')
            self.assertTrue(self.client.post(self.url, json={}).json['alreadyUploaded'])
        first, second, upload, poll = self.http.call_args_list
        self.assertLess(first.kwargs['params']['before'], second.kwargs['params']['after'])
        self.assertEqual(second.kwargs['params']['after'] + 121, int(strava.datetime.fromisoformat(original).timestamp()))
        self.assertEqual(upload.kwargs['files']['file'][1], b'corrected')
        self.assertEqual(poll.args[1], strava.BASE + '/api/v3/uploads/71')

    def test_garmin_duplicate_and_request_failure_stop_upload(self):
        self.login()
        self.http.side_effect = [reply([{'id': 99}]), reply({}, 429), requests.Timeout(), reply({}, 401)]
        for status in (409, 429, 502, 401):
            response = self.client.post(self.url, json={})
            self.assertEqual(response.status_code, status)
            if status == 409:
                self.assertEqual(response.json['activityId'], '99')
        self.assertTrue(all(call.args[0] == 'GET' for call in self.http.call_args_list))

    def test_uncertain_upload_requires_manual_check_and_duplicate_is_reported(self):
        self.login()
        self.http.side_effect = [reply([]), requests.Timeout(), reply([]), reply({'error': 'duplicate of activity 321'})]
        self.assertTrue(self.client.post(self.url, json={}).json['retry'])
        self.assertEqual(self.client.post(self.url, json={'retry': True}).status_code, 409)
        self.assertEqual(self.http.call_count, 2)
        with sqlite3.connect(self.path) as con:
            con.execute('UPDATE strava_upload SET started=0')
        self.assertEqual(self.client.post(self.url, json={}).status_code, 409)
        response = self.client.post(self.url, json={'retry': True})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json['activityId'], '321')
        self.assertIn('Duplikat', response.json['error'])
        self.assertEqual(self.http.call_args.kwargs['files']['file'][1], self.raw)
