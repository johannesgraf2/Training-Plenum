import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import ActivityList from './ActivityList';

let host, root, originalFetch;
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-22T12:00:00'));
  global.IS_REACT_ACT_ENVIRONMENT = true;
  originalFetch = global.fetch;
  global.fetch = jest.fn(async url => ({ ok: true, json: async () => Object.fromEntries(new URL(url, 'http://x').searchParams.get('ids').split(',').map(id => [id, { route: 'M0,0 100,100', curve: { key: 'power', values: [100, 200] }, load: 50, np: 210 }])) }));
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); global.fetch = originalFetch; delete global.IS_REACT_ACT_ENVIRONMENT; jest.useRealTimers(); });

const item = (id, date, values) => ({ id, date, title: `Einheit ${id}`, sport: 'ride', duration: 60, distance: 30, power: 180, hrAvg: 140, elevation: 100, ...values });
const activities = [
  item('a', '2026-12-20T17:00:00'), item('b', '2026-12-14T07:00:00', { sport: 'run', distance: 12, notes: 'Mit Gegenwind\nzweite Zeile' }), item('c', '2026-12-13T09:00:00'),
  ...Array.from({ length: 12 }, (_, week) => item(`w${week}`, new Date(2026, 11, 6 - week * 7, 10).toISOString())),
];
const show = props => act(async () => root.render(<ActivityList apiBase="" activities={activities} user={{ ftp: 268 }} onOpenActivity={() => {}} {...props} />));
const button = text => [...host.querySelectorAll('button')].find(element => element.textContent === text);
const titles = () => [...host.querySelectorAll('.list-title strong')].map(element => element.textContent);

test('weeks run from Monday to Sunday with their totals, and rows open the activity', async () => {
  const onOpenActivity = jest.fn();
  await show({ onOpenActivity });
  const weeks = [...host.querySelectorAll('.list-week-head')].map(element => element.textContent);
  expect(weeks[0]).toBe('KW 51 14. bis 20. Dezember2:00 h · 42,0 km · Belastung 100');
  expect(weeks[1]).toContain('KW 50 7. bis 13. Dezember');
  expect(host.textContent).toContain('15 Einheiten in 2026');
  expect(host.querySelector('.list-row').textContent).toContain('210 W');
  expect(host.textContent).toContain('Mit Gegenwind');
  expect(host.textContent).not.toContain('zweite Zeile');
  act(() => host.querySelectorAll('.list-row')[1].click());
  expect(onOpenActivity).toHaveBeenCalledWith(activities[1]);
});

test('only the shown weeks are loaded, older ones on request', async () => {
  await show();
  expect(host.querySelectorAll('.list-week')).toHaveLength(8);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(global.fetch.mock.calls[0][0]).not.toContain('w11');
  await act(async () => button('Ältere Wochen anzeigen').click());
  expect(host.querySelectorAll('.list-week')).toHaveLength(14);
  expect(global.fetch).toHaveBeenCalledTimes(2);
  expect(global.fetch.mock.calls[1][0]).toContain('w11');
  // A new FTP changes load and zones.
  await show({ user: { ftp: 280 } });
  expect(global.fetch).toHaveBeenCalledTimes(3);
});

test('sport and search narrow the list and can be reset', async () => {
  await show();
  await act(async () => button('Laufen').click());
  expect(titles()).toEqual(['Einheit b']);
  const input = host.querySelector('input');
  await act(async () => { input.value = 'gegenwind'; Simulate.change(input); });
  expect(titles()).toEqual(['Einheit b']);
  expect(host.textContent).toContain('1 Einheit gefunden');
  await act(async () => button('Radfahren').click());
  expect(host.textContent).toContain('Keine Aktivität passt dazu.');
  await act(async () => button('Filter zurücksetzen').click());
  expect(titles().length).toBeGreaterThan(5);
});

test('the phone shows the search field on request and stored values survive failed previews', async () => {
  global.fetch = jest.fn(async () => { throw new Error('offline'); });
  await show({ phone: true });
  expect(host.querySelector('input')).toBeNull();
  expect(host.querySelector('.list-row').textContent).toBe('Einheit aSo · 1:00 h · 30,0 km180 W');
  expect(global.fetch).toHaveBeenCalledTimes(1);
  await show({ phone: true, searching: true });
  expect(document.activeElement).toBe(host.querySelector('input'));
});
