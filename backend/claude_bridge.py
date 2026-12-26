"""AI requests answered by Claude over MCP instead of a provider API with a key.

MCP clients call the server, never the other way round, so the coach puts its request here and waits. Claude, connected
to /mcp (mcp_server.py), takes it with `next_coach_request` and answers it with `answer_coach_request`. An answer that
breaks the JSON schema goes back to Claude with the reasons and the request stays open; the training rules are checked
afterwards by the coach like for every provider. Requests live in memory with the thread that waits for them.
"""
import json
import secrets
import threading
import time
from datetime import datetime, timezone

from jsonschema import Draft202012Validator
from jsonschema.exceptions import best_match

# How long a request waits for Claude: the athlete may first have to open Claude. Taking it or a rejected answer starts
# the time again.
WAIT_SECONDS = 30 * 60
MAX_ERRORS = 6
MAX_ERROR_LENGTH = 300

# What the athlete tells Claude (copied from the app) and the MCP prompt "coach".
COACH_PROMPT = ('Beantworte die offenen Anfragen des Coachs in Training Plēnum: Hol sie mit next_coach_request ab, '
                'beantworte jede mit answer_coach_request und mach weiter, bis keine mehr offen ist.')
TITLES = {'frame': 'Phasen des Plans festlegen', 'week': 'Eine Woche ausarbeiten', 'advance': 'Die nächste Woche ausarbeiten',
          'review': 'Training und Zielstand auswerten', 'check': 'Die kommende Woche überprüfen',
          'adapt': 'Den Plan an geänderte Einstellungen anpassen', 'chat': 'Eine Nachricht im Coach-Chat beantworten',
          'patch': 'Eine Woche anpassen', 'block': 'Einen Trainingsblock vorschlagen', 'season': 'Einen Saisonplan vorschlagen',
          'volume': 'Wochenstunden empfehlen'}


class BridgeError(Exception):
    """An answer that cannot be taken; Claude sees the message and can correct itself."""


class Unanswered(Exception):
    """No answer in time; `taken` tells whether Claude had fetched the request."""

    def __init__(self, taken):
        super().__init__()
        self.taken = taken


class Cancelled(Exception):
    """The request was withdrawn, e.g. because the athlete stopped the job."""


class _Request:
    def __init__(self, owner, kind, instructions, context, schema):
        self.id = secrets.token_hex(6)
        self.owner, self.kind = owner, kind
        self.instructions, self.context, self.schema = instructions, context, schema
        self.created_at = datetime.now(timezone.utc)
        self.active_at = time.monotonic()
        self.taken = self.cancelled = self.answered = False
        self.answer = None


def schema_problems(value, schema):
    """What is wrong with an answer, short enough to send back."""
    try:
        json.dumps(value, allow_nan=False)
    except (ValueError, TypeError, RecursionError):
        return ['Die Antwort enthält ungültige Zahlen oder ist zu tief verschachtelt.']
    problems = []
    for error in sorted(Draft202012Validator(schema).iter_errors(value), key=lambda e: [str(p) for p in e.absolute_path])[:MAX_ERRORS]:
        error = best_match([error])  # For anyOf the reason inside the closest alternative.
        where = '/'.join(str(part) for part in error.absolute_path) or 'answer'
        message = error.message if len(error.message) <= MAX_ERROR_LENGTH else error.message[:MAX_ERROR_LENGTH] + ' …'
        problems.append(f'{where}: {message}')
    return problems


class ClaudeBridge:
    def __init__(self):
        self._changed = threading.Condition()
        self._requests = {}

    # ─── Coach side ───

    def ask(self, owner, kind, instructions, context, schema, stopped=lambda: False):
        """Wait for Claude's schema-checked answer. Raises Unanswered or Cancelled. stopped tells whether the owner was
        stopped before its request got here, when cancel() could not find it yet."""
        request = _Request(owner, kind, instructions, context, schema)
        with self._changed:
            if stopped():
                raise Cancelled()
            self._requests[request.id] = request
            self._changed.notify_all()
            try:
                while not request.answered:
                    if request.cancelled:
                        raise Cancelled()
                    remaining = request.active_at + WAIT_SECONDS - time.monotonic()
                    if remaining <= 0:
                        raise Unanswered(request.taken)
                    self._changed.wait(remaining)
                return request.answer
            finally:
                self._requests.pop(request.id, None)

    def cancel(self, owner=None):
        """Withdraw the requests of a job or chat message, without an owner all of them."""
        with self._changed:
            for request in self._requests.values():
                if owner is None or request.owner == owner:
                    request.cancelled = True
            self._changed.notify_all()

    def state(self, owner):
        """What the app shows while a job waits: None while there is no open request."""
        with self._changed:
            request = next((r for r in self._requests.values() if r.owner == owner and self._open(r)), None)
            return request and {'status': 'working' if request.taken else 'waiting', 'prompt': COACH_PROMPT,
                                'since': request.created_at.isoformat(timespec='seconds')}

    # ─── Claude's side ───

    @staticmethod
    def _open(request):
        return not (request.answered or request.cancelled)

    def next(self, wait_seconds=0, owner=None):
        """The oldest open request, or None after wait_seconds. A request already taken is handed out again when there is
        no other: the chat that took it may have been closed."""
        deadline = time.monotonic() + wait_seconds
        with self._changed:
            while True:
                waiting = sorted((r for r in self._requests.values() if self._open(r) and (owner is None or r.owner == owner)),
                                 key=lambda r: r.taken)
                if waiting:
                    request = waiting[0]
                    if not request.taken:
                        request.taken, request.active_at = True, time.monotonic()
                    return {'id': request.id, 'kind': request.kind, 'title': TITLES.get(request.kind, request.kind),
                            'instructions': request.instructions, 'context': request.context, 'answerSchema': request.schema}
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return None
                self._changed.wait(remaining)

    def answer(self, identity, value):
        with self._changed:
            request = self._requests.get(identity)
            if request is None or not self._open(request):
                raise BridgeError('Diese Anfrage ist nicht mehr offen: schon beantwortet, gestoppt oder abgelaufen. '
                                  'Die nächste holst du mit next_coach_request.')
            schema = request.schema
        problems = schema_problems(value, schema)
        with self._changed:
            if not self._open(request) or identity not in self._requests:
                raise BridgeError('Diese Anfrage wurde inzwischen beantwortet oder gestoppt.')
            request.taken, request.active_at = True, time.monotonic()
            if problems:
                raise BridgeError('Die Antwort entspricht nicht answerSchema. Bitte korrigieren und für dieselbe requestId '
                                  'vollständig neu senden:\n- ' + '\n- '.join(problems))
            request.answer, request.answered = value, True
            self._changed.notify_all()


BRIDGE = ClaudeBridge()
