import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import ActivityDetail from './ActivityDetail';

jest.mock('./RouteMap', () => ({ full, fitRequest }) => <div data-testid="map" data-full={String(full)} data-fit={fitRequest} />);

let host, root;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); delete global.IS_REACT_ACT_ENVIRONMENT; });

const run = { id: 'run', title: 'Parkrunde', sport: 'run', date: '2026-11-24T10:14:00', distance: 4.1, hrAvg: 132, elevation: 0, calories: 232, speedAvg: 11.9,
  fitDetails: { timerSeconds: 1238 }, originalFileUrl: '/api/activities/run/file', timeSeries: [{ time: 0, lat: 47.6, lng: 7.6, hr: 120 }] };
const show = (activity, props) => act(() => root.render(<ActivityDetail phone apiBase="" activity={activity} {...props} />));
const labelled = label => host.querySelector(`[aria-label="${label}"]`);
const click = element => act(() => element.click());
const metrics = () => Object.fromEntries([...host.querySelectorAll('.phone-figures > div, .phone-figures-small > div')].map(item => [item.querySelector('dt').textContent, item.querySelector('dd').textContent]));

test('the map comes first, then the stats: pace for runs, zero kept, missing values left out', () => {
  show(run);
  expect(host.querySelector('.activity-phone').contains(labelled('Karte vergrößern'))).toBe(true);
  expect(host.querySelector('[data-testid="map"]').compareDocumentPosition(host.querySelector('.phone-figures')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(metrics()).toEqual({ Distanz: '4,10 km', Zeit: '20:38', 'Ø Tempo': '5:02 /km', 'Ø Puls': '132 bpm', Anstieg: '0 m', Energie: '232 kcal' });
});

test('rides show speed, swims pace per 100 m, and long times keep their hours', () => {
  show({ ...run, sport: 'ride', distance: 32.8, fitDetails: { timerSeconds: 4154 } });
  expect(metrics()).toMatchObject({ 'Ø Tempo': '28,4 km/h', Zeit: '1:09:14' });
  show({ ...run, sport: 'swim', distance: 2, fitDetails: { timerSeconds: 2400 } });
  expect(metrics()['Ø Tempo']).toBe('2:00 /100 m');
  show({ ...run, distance: 0, speedAvg: null });
  expect(Object.keys(metrics()).some(label => /Tempo/.test(label))).toBe(false);
});

test('the handle pulls the sheet down and up, by tap or swipe', () => {
  show(run);
  const full = () => host.querySelector('[data-testid="map"]').dataset.full;
  const handle = host.querySelector('.phone-sheet-handle');
  const swipe = (from, to) => act(() => { Simulate.touchStart(handle, { touches: [{ clientY: from }] }); Simulate.touchEnd(handle, { changedTouches: [{ clientY: to }] }); });
  click(handle);
  expect(full()).toBe('true');
  swipe(500, 300);
  expect(full()).toBe('false');
  swipe(300, 310);  // too short for a swipe
  expect(full()).toBe('false');
  swipe(300, 500);
  expect(full()).toBe('true');
  click(labelled('Gesamte Strecke zeigen'));
  expect(host.querySelector('[data-testid="map"]').dataset.fit).toBe('1');
});

test('one curve at a time, laps as rows and zones as a bar', () => {
  const lap = (timerSeconds, power) => ({ timerSeconds, power, hrAvg: 150 });
  show({ ...run, sport: 'ride', analysis: { ftp: 268, maxHr: 189, powerZones: [100, 0, 0, 200, 0, 0, 0], hrZones: null },
    timeSeries: [0, 1, 2].map(time => ({ time, hr: 120, power: 200, speed: 30 })), fitDetails: { timerSeconds: 2, laps: [lap(600, 130), lap(480, 269), lap(240, 120), lap(480, 265), lap(600, 130)] } });
  expect(host.textContent).toContain('2 × 8 min bei 267 W');
  expect([...host.querySelectorAll('.phone-laps > div')].map(row => row.textContent)).toEqual(['1269 W150 bpm', '2265 W150 bpm']);
  expect(host.querySelectorAll('.phone-plot svg')).toHaveLength(1);
  act(() => [...host.querySelectorAll('.phone-tabs button')].find(item => item.textContent === 'Puls').click());
  expect(host.querySelector('.phone-plot svg').getAttribute('aria-label')).toBe('Puls im Verlauf');
  expect(host.querySelectorAll('.phone-zone-bar i')).toHaveLength(2);
});

test('without GPS there is only the sheet', () => {
  show({ ...run, timeSeries: [{ time: 0, hr: 120 }] });
  expect(host.querySelector('[data-testid="map"]')).toBeNull();
  expect(host.querySelector('.phone-sheet-handle')).toBeNull();
  expect(labelled('Gesamte Strecke zeigen')).toBeNull();
  expect(host.querySelector('h1').textContent).toBe('Parkrunde');
});

test('back, download and deletion are reachable; cancelling returns to the menu button', async () => {
  const onBack = jest.fn(), onDelete = jest.fn(async () => {});
  show(run, { onBack, onDelete });
  click(labelled('Zurück'));
  expect(onBack).toHaveBeenCalledTimes(1);
  const more = labelled('Weitere Aktionen');
  click(more);
  expect(host.querySelector('.activity-menu-panel a').getAttribute('href')).toBe('/api/activities/run/file');
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
  expect(host.querySelector('.activity-menu-panel')).toBeNull();
  const button = text => [...host.querySelectorAll('button')].find(item => item.textContent === text);
  click(more); click(button('Aktivität löschen'));
  expect(onDelete).not.toHaveBeenCalled();
  click(button('Abbrechen'));
  expect(document.activeElement).toBe(more);
  click(more); click(button('Aktivität löschen'));
  await act(async () => button('Endgültig löschen').click());
  expect(onDelete).toHaveBeenCalledWith('run');
});
