import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cryptography.fernet import Fernet

from ai_provider import ProviderError, decrypt_key, encrypt_key, ensure_server_key, validate_response, parse_json

SCHEMA = {'type': 'object', 'properties': {'hours': {'type': 'number', 'minimum': 0, 'maximum': 20}},
          'required': ['hours'], 'additionalProperties': False}


class KeyStorageTests(unittest.TestCase):
    def test_ciphertext_roundtrip_randomized_and_requires_the_original_server_key(self):
        key = 'secret-api-key-not-for-browser'
        server_key = Fernet.generate_key().decode()
        with patch.dict(os.environ, {'TRAINHUB_AI_ENCRYPTION_KEY': server_key}):
            ciphertext = encrypt_key(key)
            self.assertNotIn(key, ciphertext)
            self.assertNotEqual(ciphertext, encrypt_key(key))
            self.assertEqual(decrypt_key(ciphertext), key)
        with patch.dict(os.environ, {'TRAINHUB_AI_ENCRYPTION_KEY': Fernet.generate_key().decode()}):
            with self.assertRaises(ProviderError) as error:
                decrypt_key(ciphertext)
            self.assertNotIn(key, str(error.exception))

    def test_missing_or_invalid_encryption_config_fails_closed(self):
        for value in ('', 'bad-config', 'ä'):
            with patch.dict(os.environ, {'TRAINHUB_AI_ENCRYPTION_KEY': value}):
                with self.assertRaises(ProviderError):
                    encrypt_key('secret-api-key')
                with self.assertRaises(ProviderError):
                    decrypt_key('saved-ciphertext')

    def test_invalid_api_keys_cannot_inject_headers(self):
        with patch.dict(os.environ, {'TRAINHUB_AI_ENCRYPTION_KEY': Fernet.generate_key().decode()}):
            for value in ('', 'short', 'key\r\nInjected: x', None, 'secret api key', 'secretäkey'):
                with self.assertRaises(ProviderError):
                    encrypt_key(value)


class ClaudeSchemaTests(unittest.TestCase):
    def test_schema_validation_rejects_unknown_missing_invalid_and_nonfinite_fields(self):
        for body in ('{"hours": 30}', '{"hours": "8"}', '{"hours": true}', '{}',
                     '{"hours": 8, "raw": []}', '{"hours": NaN}', '{"hours": Infinity}',
                     '{"hours": 1e999}', '{"hours": 8, "hours": 9}', 'not-json'):
            with self.assertRaises((ValueError, ProviderError)):
                validate_response(parse_json(body), SCHEMA)
        with self.assertRaises(ProviderError):
            validate_response({'hours': float('nan')}, SCHEMA)

class ServerKeyTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.path = Path(self.folder.name) / 'run' / 'ai-encryption-key.txt'
        self.environment = patch.dict(os.environ, {'TRAINHUB_AI_ENCRYPTION_KEY_FILE': str(self.path)})
        self.environment.start()
        os.environ.pop('TRAINHUB_AI_ENCRYPTION_KEY', None)

    def tearDown(self):
        self.environment.stop()
        self.folder.cleanup()

    def test_key_file_is_created_once_and_reused(self):
        self.assertEqual(ensure_server_key(), 'created')
        created = self.path.read_text(encoding='ascii').strip()
        Fernet(created.encode())
        self.assertEqual(os.environ['TRAINHUB_AI_ENCRYPTION_KEY'], created)
        os.environ.pop('TRAINHUB_AI_ENCRYPTION_KEY')
        self.assertEqual(ensure_server_key(), 'file')
        self.assertEqual(os.environ['TRAINHUB_AI_ENCRYPTION_KEY'], created)
        self.assertEqual(self.path.read_text(encoding='ascii').strip(), created)
        self.assertEqual(decrypt_key(encrypt_key('sk-test-local-key-1234')), 'sk-test-local-key-1234')

    def test_environment_wins_and_invalid_files_are_never_replaced(self):
        os.environ['TRAINHUB_AI_ENCRYPTION_KEY'] = Fernet.generate_key().decode()
        self.assertEqual(ensure_server_key(), 'environment')
        self.assertFalse(self.path.exists())
        os.environ.pop('TRAINHUB_AI_ENCRYPTION_KEY')
        self.path.parent.mkdir(parents=True)
        self.path.write_text('kein-schluessel', encoding='ascii')
        self.assertEqual(ensure_server_key(), 'invalid')
        self.assertNotIn('TRAINHUB_AI_ENCRYPTION_KEY', os.environ)
        self.assertEqual(self.path.read_text(encoding='ascii'), 'kein-schluessel')


if __name__ == '__main__':
    unittest.main()
