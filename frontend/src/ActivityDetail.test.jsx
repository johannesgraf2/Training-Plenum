import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import ActivityDetail from './ActivityDetail';

jest.mock('./RouteMap', () => ({ selectedRecord }) => <div data-testid="map" data-time={selectedRecord?.time} />);

let host, root;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); delete global.IS_REACT_ACT_ENVIRONMENT; });

const lap = (timerSeconds, power, hrAvg) => ({ timerSeconds, elapsedSeconds: timerSeconds, power, hrAvg, hrMax: hrAvg + 8, distanceKm: timerSeconds / 120 });
const ride = {
  id: 'ride', title: 'Schwellenintervalle', sport: 'ride', date: '2026-12-15T17:42:00', distance: 38, power: 188, hrAvg: 145, hrMax: 176, cadence: 88, elevation: 0, calories: 870,
  analysis: { np: 219.4, load: 86, loadSource: 'power', ftp: 268, maxHr: 189, powerZones: [2440, 248, 44, 1596, 280, 0, 0], hrZones: [88, 2172, 516, 1076, 756] },
  fitDetails: { timerSeconds: 3000, elapsedSeconds: 3410, laps: [lap(900, 130, 120), lap(480, 269, 165), lap(240, 127, 137), lap(480, 260, 166), lap(900, 135, 129)] },
  timeSeries: Array.from({ length: 301 }, (_, index) => ({ time: index * 10 + (index > 150 ? 410 : 0), power: 200, hr: 140, speed: 30, cadence: 88, elevation: 230 })),
};
const show = (activity, props) => act(() => root.render(<ActivityDetail apiBase="" activity={activity} {...props} />));
const texts = selector => [...host.querySelectorAll(selector)].map(element => element.textContent);
const pairs = selector => Object.fromEntries([...host.querySelectorAll(`${selector} > div`)].map(item => [item.querySelector('dt').textContent, item.querySelector('dd').textContent]));
const button = text => [...host.querySelectorAll('button')].find(item => item.textContent === text || item.getAttribute('aria-label') === text);

test('the page names key figures, intervals, laps and zones', () => {
  show(ride);
  expect(pairs('.figures-big')).toEqual({ Zeit: '50:006:50 min Pause', Distanz: '38,0 kmØ 45,6 km/h', 'Norm. Leistung': '219 W82 % der FTP', Belastung: '86 TSSaus Leistung' });
  // Zero is a recorded value.
  expect(pairs('.figures-small')).toMatchObject({ Anstieg: '0 m', 'Ø Puls': '145 bpm' });
  expect(host.textContent).toContain('2 × 8 min bei 265 W');
  expect(host.textContent).toContain('99 % deiner FTP, dazwischen 4 min locker');
  expect(texts('.activity-laps tbody th')).toEqual(['Aufwärmen', 'Intervall 1', 'Pause', 'Intervall 2', 'Ausfahren']);
  expect(texts('.zone-set h3')).toEqual(['Leistung', 'Puls']);
  // Zones above VO2max appear only when they were reached.
  expect(texts('.zone-row b')).toEqual(['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z1', 'Z2', 'Z3', 'Z4', 'Z5']);
  expect(host.textContent).toContain('Berechnet mit FTP 268 W und HFmax 189 bpm.');
});

test('no hint tells how to use the charts', () => {
  show(ride);
  expect(host.textContent).not.toMatch(/bewege|Maus/i);
});

test('curves can be switched and the pointer or arrow keys pick a moment for the map', () => {
  show(ride);
  expect(texts('.timeline-value > span')).toEqual(['Leistung', 'Puls', 'Tempo', 'Höhe']);
  act(() => button('Kadenz').click());
  act(() => button('Höhe').click());
  expect(texts('.timeline-value > span')).toEqual(['Leistung', 'Puls', 'Tempo', 'Kadenz']);
  const slider = host.querySelector('[role="slider"]');
  // The axis ends with the active time, not with the clock.
  expect(slider.getAttribute('aria-valuemax')).toBe('3000');
  slider.getBoundingClientRect = () => ({ left: 100, width: 600 });
  act(() => slider.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 400 })));
  expect(Number(slider.getAttribute('aria-valuenow'))).toBeCloseTo(1500, -2);
  expect(host.querySelector('.timeline-top strong').textContent).toMatch(/^0:2[45]:/);
  act(() => Simulate.keyDown(slider, { key: 'End' }));
  expect(host.querySelector('[data-testid="map"]').dataset.time).toBe('3410');
  act(() => Simulate.keyDown(slider, { key: 'Home' }));
  expect(Number(host.querySelector('[data-testid="map"]').dataset.time)).toBeLessThanOrEqual(10);
});

test('without sensors only what was recorded is shown', () => {
  show({ id: 'k', title: 'Kraft', sport: 'training', date: '2026-12-14T19:00:00', duration: 45, distance: 0, power: null, hrAvg: null, timeSeries: [], fitDetails: {}, analysis: { np: null, load: null, loadSource: null } });
  expect(pairs('.figures-big')).toEqual({ Zeit: '45:00' });
  expect(host.querySelector('.timeline')).toBeNull();
  expect(host.querySelector('table')).toBeNull();
  expect(host.textContent).toContain('keine einzelnen Messpunkte');
});

test('missing FTP or HFmax is named where the zones would be', () => {
  show({ ...ride, analysis: { ...ride.analysis, ftp: null, maxHr: null, powerZones: null, hrZones: null } });
  expect(host.querySelector('.activity-zones').textContent).toContain('fehlt noch deine FTP und HFmax');
});

test('long lap lists open on request', () => {
  show({ ...ride, sport: 'run', fitDetails: { laps: Array.from({ length: 42 }, () => lap(300, null, 150)) } });
  expect(host.querySelectorAll('.activity-laps tbody tr')).toHaveLength(20);
  act(() => button('Alle 42 Runden anzeigen').click());
  expect(host.querySelectorAll('.activity-laps tbody tr')).toHaveLength(42);
});

test('previous and next lead through the list and stop at its ends', () => {
  const onPrevious = jest.fn();
  show(ride, { onPrevious, onNext: null });
  act(() => button('Vorherige Aktivität').click());
  expect(onPrevious).toHaveBeenCalledTimes(1);
  expect(button('Nächste Aktivität').disabled).toBe(true);
});
