"""Local secrets for Garmin and MCP authentication, and schema validation for Claude."""
import json
import os
from pathlib import Path
from cryptography.fernet import Fernet, InvalidToken
from jsonschema import Draft202012Validator
from jsonschema.exceptions import SchemaError, ValidationError

from claude_bridge import BRIDGE, WAIT_SECONDS, Cancelled, Unanswered

KEY_ENV = 'TRAINHUB_AI_ENCRYPTION_KEY'
KEY_FILE_ENV = 'TRAINHUB_AI_ENCRYPTION_KEY_FILE'
DEFAULT_KEY_FILE = Path(__file__).resolve().parent.parent / '.run' / 'ai-encryption-key.txt'


class ProviderError(ValueError):
    """An error message safe to return to the athlete."""


def _validate_key(key):
    if not isinstance(key, str) or not 8 <= len(key) <= 1024 or not all(33 <= ord(c) <= 126 for c in key):
        raise ProviderError('Bitte einen gültigen Schlüssel eingeben.')
    return key


def _cipher():
    configured = os.environ.get('TRAINHUB_AI_ENCRYPTION_KEY', '')
    if not configured:
        raise ProviderError('Verschlüsselung ist nicht eingerichtet: TRAINHUB_AI_ENCRYPTION_KEY fehlt.')
    try:
        return Fernet(configured.encode('ascii'))
    except (ValueError, UnicodeError, TypeError):
        raise ProviderError('TRAINHUB_AI_ENCRYPTION_KEY ist ungültig; bitte die Server-Konfiguration prüfen.') from None


def key_file():
    return Path(os.environ.get(KEY_FILE_ENV) or DEFAULT_KEY_FILE)


def ensure_server_key():
    """Provide the Fernet server key for this process; returns where it came from.

    'environment' and 'file' reuse an existing key, 'created' wrote a new key file,
    'invalid' found an unusable file (left untouched) and 'unavailable' could not
    read or write it. Without a key, secret storage stays disabled.
    """
    if os.environ.get(KEY_ENV):
        return 'environment'
    path = key_file()
    source = 'file'
    try:
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            try:
                # Exclusive creation: a second starting process never replaces an existing key.
                handle = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            except FileExistsError:
                pass
            else:
                with os.fdopen(handle, 'w', encoding='ascii') as output:
                    output.write(Fernet.generate_key().decode('ascii') + '\n')
                source = 'created'
        key = path.read_text(encoding='ascii').strip()
        Fernet(key.encode('ascii'))
    except (ValueError, UnicodeError, TypeError):
        return 'invalid'
    except OSError:
        return 'unavailable'
    os.environ[KEY_ENV] = key
    return source


def encrypt_key(key):
    return _cipher().encrypt(_validate_key(key).encode('ascii')).decode('ascii')


def decrypt_key(ciphertext):
    cipher = _cipher()
    try:
        return _validate_key(cipher.decrypt(ciphertext.encode('ascii')).decode('ascii'))
    except (InvalidToken, UnicodeError, ValueError, TypeError, AttributeError):
        raise ProviderError('Das gespeicherte Geheimnis kann nicht entschlüsselt werden. Bitte erneut hinterlegen.') from None


def _reject_constant(value):
    raise ValueError('Non-finite JSON number')


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate JSON property')
        result[key] = value
    return result


def parse_json(text):
    """JSON without duplicate properties and non-finite numbers."""
    return json.loads(text, parse_constant=_reject_constant, object_pairs_hook=_unique_object)


def validate_response(value, schema):
    """Validate even when a provider claims it already enforced a strict schema."""
    try:
        # jsonschema treats NaN as a number. Reject non-finite values explicitly.
        json.dumps(value, allow_nan=False)
        Draft202012Validator.check_schema(schema)
        Draft202012Validator(schema).validate(value)
    except (ValueError, TypeError, RecursionError, SchemaError, ValidationError):
        raise ProviderError('Die AI-Antwort entspricht nicht dem erwarteten JSON-Schema.') from None
    return value


class ClaudeProvider:
    """The MCP client collects work from the local queue."""

    def generate(self, instructions, context, schema, *, owner, kind, stopped):
        try:
            return validate_response(BRIDGE.ask(owner, kind, instructions, context, schema, stopped), schema)
        except Unanswered as error:
            minutes = WAIT_SECONDS // 60
            raise ProviderError(f'Claude hat die Anfrage abgeholt, aber {minutes} Minuten lang nicht beantwortet. Bitte erneut versuchen.'
                                if error.taken else
                                f'Claude hat die Anfrage {minutes} Minuten lang nicht abgeholt. Bitte erneut versuchen und in Claude '
                                'die offenen Coach-Anfragen bearbeiten lassen.') from None
        except Cancelled:
            raise ProviderError('Die Anfrage an Claude wurde zurückgezogen.') from None


def get_provider():
    return ClaudeProvider()
