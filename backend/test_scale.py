"""Simulate the Mac agent against an isolated Plēnum database. No radio or real token."""
import hashlib
import json
import importlib.util
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

from cryptography.fernet import Fernet

DEVICE = '6EACEDD6-2096-4B17-9D96-1E6B25CAE214'
TOKEN = 'local-test-agent'


class ScaleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        root = Path(temp.name)
        env = patch.dict(os.environ, DATABASE_URL='sqlite:///' + (root / 'scale.db').as_posix(),
                         UPLOAD_FOLDER=temp.name, TRAINHUB_AI_ENCRYPTION_KEY=Fernet.generate_key().decode())
        env.start()
        cls.addClassCleanup(env.stop)
        spec = importlib.util.spec_from_file_location('scale_test', Path(__file__).with_name('app.py'))
        cls.backend = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.backend)
        cls.backend.initialize_database()
        cls.backend.app.config.update(TESTING=True, SCALE_KEY_FILE=root / 'sanitas.sha256')
        cls.client = cls.backend.app.test_client()
        cls.client.get('/api/user')
        cls.key = root / 'sanitas.sha256'
        cls.key.write_text(hashlib.sha256(TOKEN.encode()).hexdigest())

    @classmethod
    def tearDownClass(cls):
        with cls.backend.app.app_context():
            cls.backend.db.session.remove()
            cls.backend.db.engine.dispose()

    def setUp(self):
        self.client.delete('/api/scale')
        with self.backend.app.app_context():
            db = self.backend.db
            db.session.execute(db.text('DELETE FROM scale_measurement'))
            db.session.commit()
        self.client.put('/api/user', json={'weight': 75})
        self.at = int(time.time()) + 1
        self.link = None

    def send(self, *records, state='ready', devices=None, radio=None):
        response = self.client.post('/api/scale/bridge', headers={'Authorization': 'Bearer ' + TOKEN},
                                    json=dict(link=self.link, state=state, devices=devices or [], records=records, radio=radio))
        self.assertEqual(response.status_code, 200)
        return response.json

    def status(self):
        return self.client.get('/api/scale').json

    def connect(self, update=True, slot=2):
        self.client.post('/api/scale/search', json={})
        self.assertTrue(self.send(state='scanning', devices=[DEVICE])['search'])
        self.assertEqual(self.status()['devices'], [DEVICE])
        response = self.client.post('/api/scale', json=dict(device=DEVICE, slot=slot, updateProfile=update))
        self.assertTrue(response.json['needsPin'])
        self.link = self.send(state='idle')['link']
        self.assertIsNone(self.send(state='pin')['pin'])
        self.assertEqual(self.client.put('/api/scale', json={'pin': '0016'}).status_code, 200)
        self.assertEqual(self.send(state='pin')['pin'], '0016')

    def test_agent_auth_and_browser_origin(self):
        url = '/api/scale/bridge'
        for headers in ({}, {'Authorization': 'Bearer wrong'},
                        {'Authorization': 'Bearer ' + TOKEN, 'Origin': 'http://localhost:3000'}):
            self.assertEqual(self.client.post(url, json=dict(state='idle'), headers=headers).status_code, 401)
        self.assertEqual(self.client.get('/api/scale', headers={'Origin': 'https://other.invalid'}).status_code, 403)
        self.assertEqual(self.client.get('/api/scale').headers['Cache-Control'], 'no-store')
        self.assertFalse(self.send(state='idle')['search'])
        self.assertEqual(self.client.post('/api/scale', json=dict(device=DEVICE, slot=1)).status_code, 409)

    def test_radio_status_distinguishes_scan_from_contact_and_stays_with_link(self):
        self.connect()
        self.send(state='scanning', radio={'scans': 3, 'seenAt': True, 'pin': '0016', 'payload': [1, 2, 3]})
        self.assertEqual(self.status()['radio'], {'scans': 3})
        self.send(state='scanning', radio={'scans': 5, 'seenAt': 1704067200, 'connectedAt': 1704067201,
                                          'issue': 'slot', 'receivedAt': 10**30})
        self.assertEqual(self.status()['radio'], {'scans': 5, 'seenAt': '2024-01-01T00:00:00Z',
                                                 'connectedAt': '2024-01-01T00:00:01Z', 'issue': 'slot'})
        self.assertEqual(self.status()['measurements'], [])
        self.client.delete('/api/scale')
        self.assertIsNone(self.status()['radio'])
        old_link = self.link
        self.connect()
        self.link = old_link
        self.send(state='scanning', radio={'scans': 9})
        self.assertIsNone(self.status()['radio'])

    def test_denial_forgets_code_and_public_routes_never_return_it(self):
        self.connect()
        self.assertNotIn('pin', self.status())
        with self.backend.app.app_context():
            db = self.backend.db
            cipher = db.session.execute(db.text('SELECT pin FROM scale_link')).scalar()
            self.assertEqual(Fernet(os.environ['TRAINHUB_AI_ENCRYPTION_KEY']).decrypt(cipher), b'sbf72-0016')
        self.assertIsNone(self.send(state='denied')['pin'])
        self.assertTrue(self.status()['needsPin'])
        self.assertEqual(self.client.put('/api/scale', json={'pin': '123456'}).status_code, 400)
        self.send(dict(at=self.at, weight=73.2, slot=2))
        self.assertFalse(self.status()['measurements'])

    def test_composition_weight_history_dedup_and_manual_profile(self):
        self.connect()
        weight = dict(at=self.at, slot=2, weight=72.6, bmi=23.8)
        self.send(dict(at=self.at, slot=2, fat=14.5, waterKg=41.5, muscle=42, bmr=1710))
        self.assertEqual(self.status()['measurements'], [])
        self.send(weight, weight, dict(weight, at=self.at - 1, weight=74.1))
        self.assertTrue(self.status()['verified'])
        latest, previous = self.status()['measurements']
        self.assertEqual([latest['weight'], latest['fat'], latest['bmi'], latest['muscle'], latest['water'], latest['bmr']],
                         [72.6, 14.5, 23.8, 42, 57.2, 1710])
        self.assertIsNone(previous['fat'])
        self.assertEqual(self.client.get('/api/user').json['weight'], 72.6)
        self.client.put('/api/user', json=dict(weight=76))
        self.send(weight, dict(weight, at=self.at - 3600))
        self.assertEqual(self.client.get('/api/user').json['weight'], 76)

    def test_wrong_slot_invalid_values_old_link_and_disconnect(self):
        self.connect(update=False)
        row = dict(at=self.at, slot=2, weight=73)
        self.send(dict(row, slot=1), dict(row, slot=True), dict(row, weight=True), dict(row, weight=180.1),
                  dict(row, at=self.at + 600), dict(row, fat=float('nan')), None)
        self.assertEqual(self.status()['measurements'], [])
        self.send(row)
        self.send(dict(at=self.at, slot=2, fat=12))
        self.assertEqual(self.status()['measurements'][0]['fat'], 12)
        self.assertEqual(self.client.get('/api/user').json['weight'], 75)
        old = self.link
        self.client.delete('/api/scale')
        self.assertIsNone(self.status()['device'])
        self.connect()
        self.assertNotEqual(old, self.link)
        self.link = old
        self.send(dict(row, at=self.at + 10, weight=90))
        self.assertEqual(len(self.status()['measurements']), 1)
        self.assertEqual(self.client.get('/api/user').json['weight'], 75)


    def test_home_weight_series_includes_all_weigh_ins_for_local_day_grouping(self):
        path = '/api/scale/weight'
        self.assertEqual(self.client.get(path).json, {'measurements': [], 'linked': False})
        self.assertEqual(self.client.get(path, headers={'Origin': 'https://other.invalid'}).status_code, 403)
        self.connect()
        rows = [dict(at=self.at - day * 86400, slot=2, weight=73 + day / 10, fat=14) for day in range(40)]
        self.send(*rows, dict(rows[0], at=self.at - 60), dict(rows[0], at=self.at - 95 * 86400))
        self.assertEqual(len(self.status()['measurements']), 30)
        graph = self.client.get(path).json
        self.assertTrue(graph['linked'])
        self.assertEqual(len(graph['measurements']), 41)
        self.assertEqual(set(graph['measurements'][0]), {'at', 'weight'})
        self.assertEqual(graph['measurements'][0]['weight'], 76.9)
        self.assertEqual(graph['measurements'][-1]['weight'], 73)
        self.client.delete('/api/scale')
        self.assertEqual(self.client.get(path).json['measurements'], graph['measurements'])

    @unittest.skipUnless(sys.platform == 'darwin', 'CoreBluetooth requires macOS')
    def test_swift_packets_reach_training_profile_once(self):
        bridge = Path(__file__).resolve().parents[1] / 'sanitas-bridge'
        readings = json.loads(subprocess.check_output(['bash', str(bridge / 'test-mac.sh'), '--fixture']))
        self.connect(slot=3)
        self.send(*readings)
        self.send(*readings)
        rows = self.status()['measurements']
        self.assertEqual(len(rows), 1)
        self.assertEqual((rows[0]['weight'], rows[0]['water'], rows[0]['bmi']), (73.5, 57.8, 23.7))
        # Stored measurements made before pairing can fill history only.
        self.assertEqual(self.client.get('/api/user').json['weight'], 75)
