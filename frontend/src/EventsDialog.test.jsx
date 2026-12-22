import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import EventsDialog from './EventsDialog';

let host, root, originalFetch, events, goal, calls, onClose, onChanged;
const response = (payload, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => payload });
const race = { id: 'e1', title: 'Rennsteiglauf', sport: 'run', subtype: 'trail', startDate: '2027-05-15', endDate: '2027-05-15', allDay: true, time: null,
  location: null, priority: 'B', handling: 'miniTaper', distanceKm: 73, targetSeconds: null, elevationM: 1800, description: '' };
beforeEach(() => {
  jest.useFakeTimers(); jest.setSystemTime(new Date('2027-01-10T09:00:00'));
  global.IS_REACT_ACT_ENVIRONMENT = true;
  events = [race]; goal = { type: 'fitness', name: '', date: null }; calls = []; onClose = jest.fn(); onChanged = jest.fn();
  originalFetch = global.fetch;
  global.fetch = jest.fn(async (url, { method = 'GET', body } = {}) => {
    const data = body && JSON.parse(body);
    if (method !== 'GET') calls.push([method, url, data]);
    if (url === '/api/athlete-profile') { if (data) goal = data.goal; return response({ goal }); }
    if (method === 'POST') events = [...events, { ...data, id: 'new', endDate: data.endDate || data.startDate }];
    if (method === 'DELETE') events = events.filter(event => !url.endsWith(event.id));
    return response({ events });
  });
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); global.fetch = originalFetch; delete global.IS_REACT_ACT_ENVIRONMENT; jest.useRealTimers(); });
const button = text => [...host.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(text));
const click = text => act(async () => button(text).click());
const type = (label, value) => act(async () => Simulate.change([...host.querySelectorAll('label')].find(l => l.textContent.startsWith(label)).querySelector('input'), { target: { value } }));
const render = () => act(async () => root.render(<EventsDialog onClose={onClose} onChanged={onChanged} />));

test('an A race becomes the goal of the start page, without a word about the coach', async () => {
  await render();
  expect(host.textContent).toContain('Rennsteiglauf');
  await click('+ Wettkampf hinzufügen');
  expect(host.textContent).not.toMatch(/Coach|Taper/);
  await click('B · Wichtig');
  expect(host.textContent).not.toMatch(/Coach|Taper/);
  await click('A · Hauptziel');
  await type('Titel', 'Ötztaler Radmarathon');
  await type('Datum', '2027-08-29');
  await click('Event speichern');
  expect(calls).toEqual([['POST', '/api/coach/events', expect.objectContaining({ title: 'Ötztaler Radmarathon', startDate: '2027-08-29', priority: 'A' })],
    ['PUT', '/api/athlete-profile', { goal: { type: 'event', name: 'Ötztaler Radmarathon', date: '2027-08-29' } }]]);
  expect(onChanged).toHaveBeenCalledTimes(1);
  expect(host.querySelectorAll('.onboarding-events li')).toHaveLength(2);
});

test('deleting the last A race clears the goal', async () => {
  events = [{ ...race, priority: 'A' }]; goal = { type: 'event', name: 'Rennsteiglauf', date: '2027-05-15' };
  await render();
  await click('Löschen');
  expect(calls.map(([method]) => method)).toEqual(['DELETE', 'PUT']);
  expect(goal).toEqual({ type: 'fitness', name: '', date: null });
});

test('an open form is not lost by a click beside the dialog or Escape', async () => {
  await render();
  const escape = () => act(async () => host.querySelector('[role="dialog"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await click('Bearbeiten');
  await escape();
  await act(async () => host.querySelector('.batch-backdrop').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
  expect(onClose).not.toHaveBeenCalled();
  await click('Abbrechen');
  await escape();
  expect(onClose).toHaveBeenCalledTimes(1);
});
