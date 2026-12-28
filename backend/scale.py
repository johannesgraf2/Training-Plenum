"""Local SBF 72 import. Only the Mac agent can submit measurements or receive a consent code."""
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
from pathlib import Path
import re
from threading import RLock
import time
import uuid

from flask import jsonify, request

from ai_provider import decrypt_key, encrypt_key

STATES = {'idle', 'scanning', 'off', 'permission', 'connecting', 'pin', 'denied', 'ready', 'error', 'invalid'}
METRICS = {'weight': (20, 180), 'bmi': (1, 150), 'fat': (0.1, 100), 'muscle': (0.1, 100),
           'waterKg': (0.01, 180), 'bmr': (1, 15000)}


def iso(value):
    return value.isoformat() + 'Z' if value else None


def radio_status(raw):
    """Keep only the receiver's connection milestones, never arbitrary Bluetooth data."""
    if not isinstance(raw, dict) or type(raw.get('scans')) is not int or raw['scans'] < 0:
        return None
    result = {'scans': raw['scans']}
    for key in ('seenAt', 'connectedAt', 'receivedAt', 'otherAt'):
        timestamp = raw.get(key)
        if type(timestamp) is int and 1577836800 <= timestamp <= time.time() + 300:
            result[key] = iso(datetime.fromtimestamp(timestamp, timezone.utc).replace(tzinfo=None))
    if raw.get('issue') in ('connect', 'setup', 'request', 'slot', 'invalid'):
        result['issue'] = raw['issue']
    return result


def valid_record(record, slot, now):
    if not isinstance(record, dict) or type(record.get('slot')) is not int or record['slot'] != slot:
        return False
    if type(record.get('at')) is not int or not 1577836800 <= record['at'] <= now + 300:
        return False
    return any(key in record for key in METRICS) and all(
        type(record[key]) in (int, float) and low <= record[key] <= high
        for key, (low, high) in METRICS.items() if key in record)


def register_scale(app, db, User, user_id):
    class ScaleLink(db.Model):
        user_id = db.Column(db.String(36), db.ForeignKey('user.id'), primary_key=True)
        device = db.Column(db.String(36), nullable=False)
        slot = db.Column(db.Integer, nullable=False)
        link = db.Column(db.String(36), nullable=False, default=lambda: str(uuid.uuid4()))
        pin = db.Column(db.Text)
        verified = db.Column(db.Boolean, nullable=False, default=False)
        update_profile = db.Column(db.Boolean, nullable=False)
        profile_since = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    class ScaleMeasurement(db.Model):
        user_id = db.Column(db.String(36), db.ForeignKey('user.id'), primary_key=True)
        measured = db.Column(db.DateTime, primary_key=True)
        device = db.Column(db.String(36), primary_key=True)
        slot = db.Column(db.Integer, primary_key=True)
        weight = db.Column(db.Float)
        bmi = db.Column(db.Float)
        fat = db.Column(db.Float)
        muscle = db.Column(db.Float)
        waterKg = db.Column(db.Float)
        bmr = db.Column(db.Float)

        def public(self):
            water = self.waterKg / self.weight * 100 if self.waterKg and self.waterKg <= self.weight else None
            return dict(at=iso(self.measured), weight=self.weight, bmi=self.bmi, fat=self.fat,
                        muscle=self.muscle, water=round(water, 1) if water else None, bmr=self.bmr)

    # Heartbeats are ephemeral. An idle Mac must not write to the training database every few seconds.
    lock = RLock()
    agent = dict(seen=0, state='idle', devices=[], search_until=0, radio=None)
    app.config['SCALE_KEY_FILE'] = Path(app.root_path) / 'data' / 'sanitas.sha256'

    def online():
        return agent['seen'] > time.monotonic() - 35 and agent['seen'] > 0

    def searching():
        return time.monotonic() < agent['search_until']

    def measurements():
        return ScaleMeasurement.query.filter_by(user_id=user_id).filter(ScaleMeasurement.weight.isnot(None))

    @app.get('/api/scale/weight')
    def weight_history():
        # Keep the home graph independent of the 30-entry limit of the detailed device dialog.
        # The browser groups by its local calendar day, including 23/25-hour days.
        series = measurements().with_entities(ScaleMeasurement.measured, ScaleMeasurement.weight)
        latest = series.order_by(ScaleMeasurement.measured.desc()).first()
        if latest is None:
            return jsonify(measurements=[], linked=db.session.get(ScaleLink, user_id) is not None)
        rows = series.filter(ScaleMeasurement.measured >= latest.measured - timedelta(days=91)) \
            .order_by(ScaleMeasurement.measured)
        return jsonify(measurements=[dict(at=iso(at), weight=weight) for at, weight in rows],
                       linked=db.session.get(ScaleLink, user_id) is not None)

    def status(link):
        rows = measurements().order_by(ScaleMeasurement.measured.desc()).limit(30)
        return jsonify(installed=app.config['SCALE_KEY_FILE'].is_file(), online=online(), state=agent['state'],
                       radio=agent['radio'] if link else None,
                       devices=agent['devices'] if searching() else [], searching=searching(),
                       device=link.device if link else None, slot=link.slot if link else None,
                       verified=bool(link and link.verified), needsPin=bool(link and not link.pin),
                       updateProfile=bool(link and link.update_profile), measurements=[row.public() for row in rows])

    @app.post('/api/scale/search')
    def start_search():
        with lock:
            if db.session.get(ScaleLink, user_id):
                return jsonify(error='Bitte zuerst die aktuelle Waage trennen.'), 409
            agent.update(search_until=time.monotonic() + 120, devices=[])
            return status(None)

    @app.route('/api/scale', methods=['GET', 'POST', 'PUT', 'DELETE'])
    def scale():
        with lock:
            link = db.session.get(ScaleLink, user_id)
            if request.method == 'GET':
                return status(link)
            if request.method == 'DELETE':
                if link:
                    db.session.delete(link)
                db.session.commit()
                agent.update(search_until=0, state='idle', devices=[], radio=None)
                return status(None)
            body = request.get_json(silent=True)
            if not isinstance(body, dict):
                return jsonify(error='Ungültige Einstellungen.'), 400
            if 'updateProfile' in body and type(body['updateProfile']) is not bool:
                return jsonify(error='Die Profilübernahme muss ein- oder ausgeschaltet sein.'), 400
            if request.method == 'POST':
                if link or not online() or not searching() or body.get('device') not in agent['devices']:
                    return jsonify(error='Waage erneut suchen und auswählen.'), 409
                if type(body.get('slot')) is not int or not 1 <= body['slot'] <= 8:
                    return jsonify(error='Speicherplatz 1 bis 8 auswählen.'), 400
                link = ScaleLink(user_id=user_id, device=body['device'], slot=body['slot'],
                                 update_profile=body.get('updateProfile', False))
                db.session.add(link)
                agent.update(search_until=0, state='idle', devices=[], radio=None)
            elif not link:
                return jsonify(error='Bitte zuerst eine Waage auswählen.'), 409
            elif 'pin' in body:
                if link.pin or not isinstance(body['pin'], str) or not re.fullmatch('[0-9]{4}', body['pin']):
                    return jsonify(error='Bitte den vierstelligen Code von der Waage eingeben.'), 400
                link.pin = encrypt_key('sbf72-' + body['pin'])
                agent['state'] = 'connecting'
            elif 'updateProfile' in body and link.update_profile != body['updateProfile']:
                link.update_profile = body['updateProfile']
                link.profile_since = datetime.utcnow()
            db.session.commit()
            return status(link)

    def ingest(link, records):
        # Weight and body composition arrive on separate characteristics, in either order.
        # The scale timestamps both in the same second. Never join by proximity or by arrival order.
        now = time.time()
        invalid = False
        for record in records:
            if not valid_record(record, link.slot, now):
                invalid = True
                continue
            measured = datetime.fromtimestamp(record['at'], timezone.utc).replace(tzinfo=None)
            identity = (user_id, measured, link.device, link.slot)
            row = db.session.get(ScaleMeasurement, identity)
            if row is None:
                row = ScaleMeasurement(user_id=user_id, measured=measured, device=link.device, slot=link.slot)
                db.session.add(row)
            if 'weight' in record and row.weight is None and link.update_profile and measured >= link.profile_since:
                db.session.get(User, user_id).weight = round(record['weight'], 1)
                link.profile_since = measured + timedelta(seconds=1)
            for key in METRICS:
                if key in record and getattr(row, key) is None:
                    setattr(row, key, record[key])
        return invalid

    @app.post('/api/scale/bridge')
    def bridge():
        auth = request.headers.get('Authorization', '')
        try:
            expected = app.config['SCALE_KEY_FILE'].read_text('ascii').strip()
        except (OSError, UnicodeError):
            expected = ''
        if (request.headers.get('Origin') or not auth.startswith('Bearer ') or
                not hmac.compare_digest(hashlib.sha256(auth[7:].encode()).hexdigest().encode(), expected.encode())):
            return jsonify(error='Mac-Dienst nicht autorisiert.'), 401
        body = request.get_json(silent=True)
        if not isinstance(body, dict) or not isinstance(body.get('state'), str) or body['state'] not in STATES:
            return jsonify(error='Ungültiger Status.'), 400
        devices, records = body.get('devices', []), body.get('records', [])
        if (not isinstance(records, list) or len(records) > 100 or not isinstance(devices, list) or len(devices) > 8
                or any(not isinstance(d, str) or not re.fullmatch('[0-9A-Fa-f-]{36}', d) for d in devices)):
            return jsonify(error='Ungültige Übertragung.'), 400
        with lock:
            link = db.session.get(ScaleLink, user_id)
            agent['seen'] = time.monotonic()
            if not link:
                agent.update(devices=devices if searching() else [], state=body['state'])
                return jsonify(search=searching())
            if body.get('link') == link.link:
                agent.update(state=body['state'], radio=radio_status(body.get('radio')))
                if link.pin and body['state'] == 'denied':
                    # Never retry a rejected code automatically.
                    link.pin = None
                    link.verified = False
                if link.pin and (body['state'] == 'ready' or records):
                    link.verified = True
                    if ingest(link, records):
                        agent['state'] = 'invalid'
                db.session.commit()
            return jsonify(search=False, device=link.device, link=link.link, slot=link.slot,
                           pin=decrypt_key(link.pin).removeprefix('sbf72-') if link.pin else None)
