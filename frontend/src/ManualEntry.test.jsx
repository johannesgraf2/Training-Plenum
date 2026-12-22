import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ManualEntry from './ManualEntry';
import { localDate } from './workoutModel';
import { changeField, dateInput } from './testControls';

let container, root, originalFetch;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.appendChild(container);
  root = createRoot(container); originalFetch = global.fetch;
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ id: 'neu' }) }));
});
afterEach(() => { act(() => root.unmount()); container.remove(); global.fetch = originalFetch; delete global.IS_REACT_ACT_ENVIRONMENT; });

const german = date => date.split('-').reverse().join('.');
const shifted = days => { const d = new Date(); d.setDate(d.getDate() + days); return localDate(d); };

test('an entry by hand cannot lie in the future', async () => {
  await act(async () => root.render(<ManualEntry apiBase="http://api" onSaved={() => {}} />));
  changeField(container.querySelector('input[type="number"]'), '45');
  changeField(dateInput(container, 'Datum'), german(shifted(1)));
  await act(async () => container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect(container.textContent).toContain('Bitte ein Datum bis heute wählen.');
  expect(global.fetch).not.toHaveBeenCalled();

  changeField(dateInput(container, 'Datum'), german(localDate()));
  act(() => container.querySelector('.date-toggle').click());
  const days = [...container.querySelectorAll('.date-day')];
  const today = days.findIndex(d => d.classList.contains('today'));
  expect(days.map(d => d.disabled)).toEqual(days.map((_, i) => i > today));

  await act(async () => container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect(global.fetch).toHaveBeenCalledTimes(1);
});
