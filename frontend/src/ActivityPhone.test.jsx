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
const metrics = () => Object.fromEntries([...host.querySelectorAll('.phone-metrics > div')].map(item => [item.querySelector('dt').textContent, item.querySelector('dd').textContent]));

test('the map comes first, then the stats: pace for runs, zero kept, missing values left out', () => {
  show(run);
  expect(host.querySelector('.activity-phone').contains(labelled('Karte vergrößern'))).toBe(true);
  expect(host.querySelector('[data-testid="map"]').compareDocumentPosition(host.querySelector('.phone-metrics')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(metrics()).toEqual({ Distanz: '4,1 km', 'Ø Tempo': '5:02 /km', 'Aktive Zeit': '20:38', Anstieg: '0 m', Energie: '232 kcal', 'Ø Herzfrequenz': '132 bpm' });
});

test('rides show speed, swims pace per 100 m, and long times keep their hours', () => {
  show({ ...run, sport: 'ride', speedAvg: 28.4, fitDetails: { timerSeconds: 4154 } });
  expect(metrics()).toMatchObject({ 'Ø Geschwindigkeit': '28,4 km/h', 'Aktive Zeit': '1:09:14' });
  show({ ...run, sport: 'swim', distance: 2, fitDetails: { timerSeconds: 2400 } });
  expect(metrics()['Ø Tempo']).toBe('2:00 /100 m');
  show({ ...run, distance: 0, speedAvg: null });
  expect(Object.keys(metrics()).some(label => /Tempo|Geschwindigkeit/.test(label))).toBe(false);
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
  expect(host.querySelector('.phone-bar-panel a').getAttribute('href')).toBe('/api/activities/run/file');
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
  expect(host.querySelector('.phone-bar-panel')).toBeNull();
  const button = text => [...host.querySelectorAll('button')].find(item => item.textContent === text);
  click(more); click(button('Aktivität löschen'));
  expect(onDelete).not.toHaveBeenCalled();
  click(button('Abbrechen'));
  expect(document.activeElement).toBe(more);
  click(more); click(button('Aktivität löschen'));
  await act(async () => button('Endgültig löschen').click());
  expect(onDelete).toHaveBeenCalledWith('run');
});
