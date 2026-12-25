"""Password and TOTP for the Claude connector. Enrollment runs outside the public app."""
import os
import re
import threading
import time

import pyotp
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, InvalidHashError

from ai_provider import decrypt_key, encrypt_key, ProviderError

PASSWORD = PasswordHasher()
MAX_ATTEMPTS = 5
COOLDOWN = 300
# Bound memory used by Argon2 even under simultaneous requests.
_verifying = threading.BoundedSemaphore(1)
INVALID = 'Passwort oder Code ungültig. Bitte einen aktuellen, noch unbenutzten Code verwenden.'
LIMITED = 'Zu viele Versuche. Bitte nach fünf Minuten erneut versuchen.'


def register_auth(app, db, user_id):
    class McpAuthenticator(db.Model):
        __tablename__ = 'mcp_authenticator'
        user_id = db.Column(db.String(36), db.ForeignKey('user.id'), primary_key=True)
        password_hash = db.Column(db.Text, nullable=False)
        encrypted_secret = db.Column(db.Text, nullable=False)
        last_counter = db.Column(db.BigInteger, nullable=False)
        failures = db.Column(db.Integer, nullable=False, default=0)
        blocked_until = db.Column(db.BigInteger, nullable=False, default=0)

    app.extensions['mcp_authenticator'] = McpAuthenticator

    def state():
        if db.session.get(McpAuthenticator, user_id) is not None:
            return 'active'
        return 'pending' if os.environ.get('TRAINHUB_MCP_REQUIRE_2FA') == '1' else 'off'

    def verify(password, code):
        # The conditional update consumes a time step once, even across workers.
        if not _verifying.acquire(blocking=False):
            return 'Anmeldung läuft bereits. Bitte kurz warten.', 429
        try:
            row = db.session.get(McpAuthenticator, user_id)
            if row is None:
                return 'Zwei-Faktor-Anmeldung zuerst über den privaten Einrichtungslink einrichten.', 403
            now = int(time.time())
            if row.blocked_until > now:
                return LIMITED, 429
            counter = None
            try:
                if 1 <= len(password) <= 256 and re.fullmatch('[0-9]{6}', code):
                    PASSWORD.verify(row.password_hash, password)
                    counter = pyotp.TOTP(decrypt_key(row.encrypted_secret)).verify_and_get_timecode(
                        code, for_time=now, valid_window=1)
            except (VerificationError, InvalidHashError, pyotp.OTPVerificationError):
                pass
            except ProviderError:
                return 'Die Zwei-Faktor-Anmeldung ist momentan nicht verfügbar.', 503
            if counter is None or counter <= row.last_counter:
                row.failures += 1
                limited = row.failures >= MAX_ATTEMPTS
                if limited:
                    row.blocked_until, row.failures = now + COOLDOWN, 0
                db.session.commit()
                return (LIMITED, 429) if limited else (INVALID, 400)
            consumed = McpAuthenticator.query.filter(
                McpAuthenticator.user_id == user_id, McpAuthenticator.encrypted_secret == row.encrypted_secret,
                McpAuthenticator.last_counter < counter, McpAuthenticator.blocked_until <= now,
            ).update({'last_counter': counter, 'failures': 0, 'blocked_until': 0}, synchronize_session=False)
            db.session.commit()
            return (None, 200) if consumed else (INVALID, 400)
        finally:
            _verifying.release()

    return state, verify


def enroll(app, db, user_id, secret, password, code, *, replace=False):
    """Called only by the local setup process, never by the main HTTP app."""
    model = app.extensions['mcp_authenticator']
    row = db.session.get(model, user_id)
    if row and not replace:
        raise ValueError('Die Zwei-Faktor-Anmeldung ist bereits eingerichtet.')
    if not 12 <= len(password) <= 256 or not password.strip():
        raise ValueError('Bitte ein Passwort mit 12 bis 256 Zeichen wählen.')
    try:
        counter = pyotp.TOTP(secret).verify_and_get_timecode(code, valid_window=1)
    except pyotp.OTPVerificationError:
        raise ValueError('Der Code passt nicht. Bitte die Uhrzeit und den Eintrag in der App prüfen.') from None
    encrypted = encrypt_key(secret)
    if not row:
        row = model(user_id=user_id)
        db.session.add(row)
    row.password_hash, row.encrypted_secret = PASSWORD.hash(password), encrypted
    row.last_counter, row.failures, row.blocked_until = counter, 0, 0
    access_model, _, grants = app.extensions['mcp_models']
    access = db.session.get(access_model, user_id)
    if access:
        access.token_hash = access.token_created_at = access.token_used_at = access.last_client = None
        access.pairing_hash = access.pairing_expires_at = None
        access.pairing_attempts = 0
    grants.query.delete()
    db.session.commit()
