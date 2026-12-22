"""The queue between the coach and Claude: handing out, answering, withdrawing and running out of time."""
import threading
import unittest
from unittest.mock import patch

from claude_bridge import BridgeError, Cancelled, ClaudeBridge, Unanswered, schema_problems

SCHEMA = {'type': 'object', 'additionalProperties': False, 'required': ['hours'], 'properties': {'hours': {'type': 'number'}}}


class ClaudeBridgeTests(unittest.TestCase):
    def setUp(self):
        self.bridge = ClaudeBridge()
        self.results = {}

    def ask(self, owner):
        def run():
            try:
                self.results[owner] = self.bridge.ask(owner, 'week', 'Plane.', {'owner': owner}, SCHEMA)
            except (Unanswered, Cancelled) as error:
                self.results[owner] = error
        thread = threading.Thread(target=run, daemon=True)
        thread.start()
        while self.bridge.state(owner) is None and thread.is_alive():
            pass
        return thread

    def test_a_request_is_handed_out_checked_and_answered_once(self):
        thread = self.ask('job')
        self.assertEqual(self.bridge.state('job')['status'], 'waiting')
        found = self.bridge.next()
        self.assertEqual((found['kind'], found['context'], found['answerSchema']), ('week', {'owner': 'job'}, SCHEMA))
        self.assertEqual(self.bridge.state('job')['status'], 'working')
        with self.assertRaisesRegex(BridgeError, 'hours'):
            self.bridge.answer(found['id'], {'hours': 'viel'})
        self.assertTrue(thread.is_alive())  # Stays open for a corrected answer.
        self.bridge.answer(found['id'], {'hours': 5})
        thread.join(5)
        self.assertEqual(self.results['job'], {'hours': 5})
        self.assertIsNone(self.bridge.state('job'))
        with self.assertRaises(BridgeError):
            self.bridge.answer(found['id'], {'hours': 6})

    def test_new_requests_come_before_taken_ones_which_are_handed_out_again(self):
        self.ask('first')
        first = self.bridge.next()
        self.assertEqual(self.bridge.next()['id'], first['id'])  # The chat that took it may be gone.
        self.ask('second')
        self.assertEqual(self.bridge.next()['context'], {'owner': 'second'})
        self.bridge.cancel()

    def test_waiting_for_a_request_ends_when_one_arrives(self):
        self.assertIsNone(self.bridge.next(.01))
        found = []
        waiter = threading.Thread(target=lambda: found.append(self.bridge.next(5)), daemon=True)
        waiter.start()
        self.ask('job')
        waiter.join(5)
        self.assertEqual(found[0]['context'], {'owner': 'job'})
        self.bridge.cancel()

    def test_cancelling_ends_only_the_requests_of_the_owner(self):
        first, second = self.ask('first'), self.ask('second')
        self.bridge.cancel('first')
        first.join(5)
        self.assertIsInstance(self.results['first'], Cancelled)
        self.assertTrue(second.is_alive())
        self.bridge.cancel()
        second.join(5)
        with self.assertRaises(Cancelled):  # Stopped before its request got here.
            self.bridge.ask('late', 'week', '', {}, SCHEMA, stopped=lambda: True)

    def test_an_unanswered_request_ends_and_tells_whether_it_was_taken(self):
        with patch('claude_bridge.WAIT_SECONDS', .02), self.assertRaises(Unanswered) as caught:
            self.bridge.ask('job', 'week', '', {}, SCHEMA)
        self.assertFalse(caught.exception.taken)
        self.assertIsNone(self.bridge.next())

    def test_schema_problems_are_short_and_name_the_place(self):
        self.assertEqual(schema_problems({'hours': 1}, SCHEMA), [])
        self.assertEqual(schema_problems({'hours': float('nan')}, SCHEMA), ['Die Antwort enthält ungültige Zahlen oder ist zu tief verschachtelt.'])
        self.assertTrue(schema_problems({'hours': 'x' * 5000}, SCHEMA)[0].startswith('hours: '))
        self.assertLess(len(schema_problems({'hours': 'x' * 5000}, SCHEMA)[0]), 400)


if __name__ == '__main__':
    unittest.main()
