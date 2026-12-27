"""One-way, explicit recording uploads for the self-hosted single-user app."""
import json
import os
import re
import secrets
import threading
import time
from datetime import datetime, timezone
from urllib.parse import urlencode, urlsplit

import requests
from cryptography.fernet import InvalidToken
from flask import jsonify, redirect, request
from sqlalchemy.exc import IntegrityError
from werkzeug.utils import safe_join

from ai_provider import _cipher
from fit_import import read_fit_bytes
from whoop_sync import local_zone

BASE = 'https://www.strava.com'
API = '/api/v3'
SCOPES = {'activity:read_all', 'activity:write'}
CALLBACK = '/api/strava/callback'
LOGIN = 'Bitte Strava neu verbinden.'
DUPLICATE = 'Bei Strava ist bereits eine Aktivität mit dieser Startzeit vorhanden. Bitte dort prüfen.'
UNAVAILABLE = 'Strava ist gerade nicht erreichbar. Bitte später erneut versuchen.'


class StravaError(Exception):
    def __init__(self, message, status=502, activity_id=None):
        super().__init__(message)
        self.status = status
        self.activity_id = activity_id
        self.retry = False


def config():
    client_id = os.getenv('STRAVA_CLIENT_ID', '').strip()
    secret = os.getenv('STRAVA_CLIENT_SECRET', '').strip()
    uri = os.getenv('STRAVA_REDIRECT_URI', 'http://localhost:5000' + CALLBACK).strip()
    try:
        parts = urlsplit(uri)
    except ValueError:
        raise StravaError('Bitte die Strava-Callback-Adresse am Server prüfen.', 503) from None
    if (client_id.isdigit() and secret and parts.hostname and not parts.username and uri.endswith(CALLBACK)
            and parts.path == CALLBACK and (parts.scheme == 'https' or
                                           (parts.scheme == 'http' and parts.hostname in ('localhost', '127.0.0.1')))):
        return {'client_id': client_id, 'client_secret': secret}, uri
    raise StravaError('Bitte zuerst die Strava-App am Server einrichten. Hinweise stehen in der README.', 503)


def call(method, path, token=None, **options):
    headers = {'Authorization': f'Bearer {token}'} if token else {}
    try:
        response = requests.request(method, BASE + path, headers=headers, allow_redirects=False,
                                    timeout=(5, 25), **options)
        if response.status_code in (401, 403):
            raise StravaError(LOGIN, 401)
        if response.status_code == 429:
            raise StravaError('Stravas Anfragelimit ist erreicht. Bitte später erneut versuchen.', 429)
        if response.status_code >= 500 or 300 <= response.status_code < 400:
            raise StravaError(UNAVAILABLE)
        if path == '/oauth/deauthorize' and response.ok:
            return {}
        data = response.json()
    except (requests.RequestException, ValueError):
        raise StravaError(UNAVAILABLE) from None
    if not response.ok:
        if 'duplicate' in str(data).lower():
            raise StravaError('Strava erkennt die Aufzeichnung als Duplikat.', 409)
        if path == '/oauth/token':
            raise StravaError('Strava hat die Anmeldung abgelehnt. Bitte App-Daten prüfen und neu verbinden.', 401)
        raise StravaError('Strava hat die Anfrage abgelehnt. Bitte Berechtigungen und Datei prüfen.', 422)
    if not isinstance(data, list if path == API + '/athlete/activities' else dict):
        raise StravaError('Unerwartete Antwort von Strava.')
    return data


def token_data(**grant):
    credentials, _ = config()
    data = call('POST', '/oauth/token', data={**credentials, **grant})
    has_tokens = all(isinstance(data.get(key), str) and data[key] for key in ('access_token', 'refresh_token'))
    if not has_tokens or not isinstance(data.get('expires_at'), int):
        raise StravaError('Strava hat keinen gültigen Zugang geliefert.')
    return data


def encrypted(data):
    payload = {key: data[key] for key in ('access_token', 'refresh_token', 'expires_at')}
    return _cipher().encrypt(json.dumps(payload).encode()).decode('ascii')


def check_existing(token, activity):
    """Check both dates even if Garmin pushed the original before the local edit."""
    details = json.loads(activity.fit_details or '{}')
    current = activity.date.replace(tzinfo=timezone.utc if details else local_zone())
    starts = {int(current.timestamp())}
    if details.get('originalStartTime'):
        starts.add(int(datetime.fromisoformat(details['originalStartTime'].replace('Z', '+00:00')).timestamp()))
    for start in sorted(starts):
        found = call('GET', API + '/athlete/activities', token,
                     params={'after': start - 121, 'before': start + 121, 'per_page': 1})
        if found:
            raise StravaError(DUPLICATE, 409, found[0].get('id') if isinstance(found[0], dict) else None)


def recording(app, activity):
    if not activity.source_file or activity.source_type not in ('.fit', '.fit.gz', '.gpx', '.tcx'):
        raise StravaError('Für Strava wird eine FIT-, GPX- oder TCX-Aufzeichnung benötigt.', 422)
    try:
        # Use the same export as the download when the date editor is installed.
        export = app.extensions.get('activity_export')
        if export:
            return export(activity)
        if json.loads(activity.fit_details or '{}').get('originalStartTime'):
            raise StravaError('Für diese korrigierte Aktivität fehlt der Zeitstempel-Export.', 422)
        path = safe_join(app.config['UPLOAD_FOLDER'], activity.source_file)
        if path:
            return read_fit_bytes(path), activity.source_type.removesuffix('.gz')
    except (OSError, ValueError, OverflowError, SyntaxError):
        pass
    raise StravaError('Aufzeichnung fehlt oder konnte nicht exportiert werden.', 422)


def register_strava(app, db, Activity, user_id):
    class StravaAccount(db.Model):
        user_id = db.Column(db.String(36), primary_key=True)
        athlete_id = db.Column(db.String(32), nullable=False)
        tokens = db.Column(db.Text, nullable=False)

    class StravaUpload(db.Model):
        athlete_id = db.Column(db.String(32), primary_key=True)
        activity_id = db.Column(db.String(36), primary_key=True)
        started = db.Column(db.Float, nullable=False, default=time.time)
        upload_id = db.Column(db.String(32))
        result_id = db.Column(db.String(32))

    # The desktop and Docker servers both serve concurrent requests in threads.
    # Serialize refresh-token rotation and disconnect with uploads.
    lock = threading.Lock()

    @app.errorhandler(StravaError)
    def failed(error):
        db.session.rollback()
        result = {'error': str(error)}
        if error.retry:
            result['retry'] = True
        if str(error.activity_id).isdigit():
            result['activityId'] = str(error.activity_id)
        return jsonify(result), error.status

    def account_token():
        account = db.session.get(StravaAccount, user_id)
        if not account:
            raise StravaError('Bitte zuerst Strava verbinden.', 401)
        try:
            data = json.loads(_cipher().decrypt(account.tokens.encode()))
        except InvalidToken:
            raise StravaError(LOGIN, 401) from None
        if data['expires_at'] <= time.time() + 60:
            data = token_data(grant_type='refresh_token', refresh_token=data['refresh_token'])
            account.tokens = encrypted(data)
            db.session.commit()
        return account, data['access_token']

    @app.get('/api/strava')
    def strava_status():
        account = db.session.get(StravaAccount, user_id)
        try:
            _, uri = config()
        except StravaError:
            uri = None
        return jsonify(connected=bool(account), athleteId=account.athlete_id if account else None,
                       connectUrl=uri.removesuffix(CALLBACK) + '/api/strava/connect' if uri else None)

    @app.get('/api/strava/connect')
    def strava_connect():
        credentials, uri = config()
        state = secrets.token_urlsafe(32)
        params = dict(client_id=credentials['client_id'], redirect_uri=uri, response_type='code',
                      approval_prompt='force', scope=','.join(sorted(SCOPES)), state=state)
        response = redirect(BASE + '/oauth/authorize?' + urlencode(params))
        response.set_cookie('strava_state', _cipher().encrypt(state.encode()).decode('ascii'),
                            max_age=600, secure=uri.startswith('https:'), httponly=True, samesite='Lax', path=CALLBACK)
        return response

    @app.get(CALLBACK)
    def strava_callback():
        try:
            state = _cipher().decrypt(request.cookies.get('strava_state', '').encode(), ttl=600)
        except InvalidToken:
            state = b''
        if not state or not secrets.compare_digest(state, request.args.get('state', '').encode()):
            return 'Die Strava-Anmeldung ist abgelaufen. Bitte erneut starten.', 400
        if request.args.get('error') or not request.args.get('code'):
            return 'Die Verbindung mit Strava wurde abgebrochen.', 400
        if not SCOPES.issubset(request.args.get('scope', '').split(',')):
            return 'Für die Duplikatprüfung und den Upload bitte beide Aktivitätsrechte erteilen.', 403
        with lock:
            data = token_data(grant_type='authorization_code', code=request.args['code'])
            athlete = data.get('athlete') or {}
            if not isinstance(athlete, dict) or not str(athlete.get('id')).isdigit():
                raise StravaError('Strava hat kein Konto bestätigt.')
            db.session.merge(StravaAccount(user_id=user_id, athlete_id=str(athlete['id']), tokens=encrypted(data)))
            db.session.commit()
        response = app.make_response('Strava ist verbunden. Du kannst diesen Tab schließen und zu Training Plēnum zurückkehren.')
        response.delete_cookie('strava_state', path=CALLBACK)
        response.headers['Referrer-Policy'] = 'no-referrer'
        return response

    @app.delete('/api/strava')
    def disconnect_strava():
        with lock:
            account = db.session.get(StravaAccount, user_id)
            if account:
                try:
                    account, token = account_token()
                    call('POST', '/oauth/deauthorize', data={'access_token': token})
                except StravaError as error:
                    if error.status != 401:
                        raise
                db.session.delete(account)
                db.session.commit()
        return jsonify(connected=False)

    def upload_result(row, data):
        if data.get('error'):
            message = str(data['error'])
            db.session.delete(row)
            db.session.commit()
            if 'duplicate' in message.lower():
                match = re.search(r'activity (\d+)', message)
                raise StravaError('Strava erkennt die Datei als Duplikat.', 409, match[1] if match else None)
            raise StravaError('Strava konnte die Aufzeichnung nicht verarbeiten. Bitte die Datei prüfen.', 422)
        if str(data.get('activity_id')).isdigit():
            row.result_id = str(data['activity_id'])
        if str(data.get('id_str') or data.get('id')).isdigit():
            row.upload_id = str(data.get('id_str') or data['id'])
        if not row.upload_id and not row.result_id:
            error = StravaError('Uploadstatus unbekannt. Bitte zuerst die Aktivitäten bei Strava prüfen.')
            error.retry = True
            raise error
        db.session.commit()
        if row.result_id:
            return jsonify(activityId=row.result_id)
        return jsonify(pending=True), 202

    @app.route('/api/strava/activities/<activity_id>', methods=['POST', 'GET'])
    def strava_upload(activity_id):
        with lock:
            account, token = account_token()
            activity = Activity.query.filter_by(user_id=user_id, id=activity_id).first_or_404()
            row = db.session.get(StravaUpload, (account.athlete_id, activity.id))
            if row:
                if row.result_id:
                    return jsonify(activityId=row.result_id, alreadyUploaded=True)
                if row.upload_id:
                    return upload_result(row, call('GET', API + '/uploads/' + row.upload_id, token))
                # An interrupted POST may already have reached Strava. Never automatically replay it.
                body = request.get_json(silent=True)
                retry = request.method == 'POST' and isinstance(body, dict) and body.get('retry') is True
                if not retry or time.time() - row.started < 120:
                    error = StravaError('Empfang unbestätigt. Bitte auf Strava prüfen. Erneutes Senden ist nach zwei Minuten möglich.', 409)
                    error.retry = True
                    raise error
            if request.method == 'GET':
                return jsonify(pending=False)
            if 'activity_export' in app.extensions and activity.to_dict(include_ts=True).get('canRepairClockJump'):
                raise StravaError('Bitte zuerst den Uhrsprung unter „Startzeit ändern“ prüfen.', 422)
            content, extension = recording(app, activity)
            check_existing(token, activity)
            title, identity = activity.title, activity.id
            if row:
                row.started = time.time()
            else:
                row = StravaUpload(athlete_id=account.athlete_id, activity_id=identity)
                db.session.add(row)
            try:
                db.session.commit()
            except IntegrityError:
                raise StravaError('Ein Upload für diese Aktivität läuft bereits.', 409) from None
            try:
                data = call('POST', API + '/uploads', token,
                            data={'data_type': extension[1:], 'name': title, 'external_id': identity},
                            files={'file': ('training' + extension, content, 'application/octet-stream')})
            except StravaError as error:
                if error.status < 500:
                    db.session.delete(row)
                    db.session.commit()
                    raise
                uncertain = StravaError('Empfang unbestätigt. Bitte auf Strava prüfen und mindestens zwei Minuten warten.')
                uncertain.retry = True
                raise uncertain from None
            return upload_result(row, data)
