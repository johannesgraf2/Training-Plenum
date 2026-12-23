import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import App from './App';

// The page "Routen" in the running app. The map itself has its own test; here it only hands over what the athlete does on it.
jest.mock('./Dashboard', () => () => null);
jest.mock('./BestEfforts', () => () => null);
let mockMap;
jest.mock('./PlannerMap', () => props => { mockMap = props; return <div className="fake-map" />; });

const A = { lat: 52.5, lng: 13.4 }, B = { lat: 52.52, lng: 13.42 }, C = { lat: 52.54, lng: 13.4 };
let container, root, originalFetch, saved, calls, trouble;
const wayOf = ([lat, lng], to) => ({ points: [[lat, lng, 40], [...to, 90]], distance: 12000, seconds: 1800 });
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.location.hash = ''; localStorage.clear(); saved = {}; calls = []; trouble = {}; mockMap = null;
  container = document.createElement('div'); document.body.appendChild(container);
  root = createRoot(container); originalFetch = global.fetch;
  global.fetch = jest.fn(async (url, { method = 'GET', body } = {}) => {
    const path = url.replace('http://localhost:5000', ''), sent = body && JSON.parse(body), call = `${method} ${path}`;
    const json = (payload, status = 200) => ({ ok: status < 400, status, json: async () => payload });
    if (path.startsWith('/api/routes')) calls.push(call);
    if (trouble[call]) return json({ error: trouble[call] }, 502);
    if (path === '/api/activities') return json([{ id: 'a1', title: 'Fahrt', sport: 'ride', date: '2026-10-11T08:00:00Z', duration: 60, distance: 20 }]);
    if (path === '/api/workouts') return json([]);
    if (path === '/api/whoop') return json({ connected: false });
    const summary = id => { const { points, legs, ...row } = saved[id]; return row; };
    if (call === 'GET /api/routes') return json(Object.keys(saved).map(summary));
    if (path === '/api/routes/start') return json({ position: [52.5, 13.4], speed: { ride: 28, run: null }, sharedServer: true });
    if (path === '/api/routes/calculate') return json({ legs: sent.points.slice(1).map((to, index) => (to[0] > 60 ? { error: 'Kein Weg dorthin.' } : wayOf(sent.points[index], to))) });
    const id = path.split('/')[3] || `r${Object.keys(saved).length + 1}`;
    if (method === 'DELETE') { delete saved[id]; return { ok: true, status: 204, json: async () => { throw new Error('leer'); } }; }
    if (method === 'GET' && path.startsWith('/api/routes/')) return json(saved[id]);
    if (call === 'POST /api/routes' || (method === 'PUT' && saved[id])) {
      const total = key => sent.legs.reduce((sum, leg) => sum + leg[key], 0);
      saved[id] = { ...sent, id, distance: total('distance'), seconds: total('seconds'), path: 'M0,0 9,9', updatedAt: '2026-12-23T10:00:00Z' };
      return json(summary(id), method === 'POST' ? 201 : 200);
    }
    return { ok: false, json: async () => ({}) };
  });
});
afterEach(() => { act(() => root.unmount()); container.remove(); localStorage.clear(); global.fetch = originalFetch; delete window.matchMedia; delete global.IS_REACT_ACT_ENVIRONMENT; });

const render = () => act(async () => root.render(<App />));
const click = element => act(async () => element.click());
const button = text => [...container.querySelectorAll('button')].filter(b => b.textContent.trim() === text).pop();
const nav = text => [...container.querySelectorAll('[aria-label="Hauptnavigation"] button')].find(b => b.textContent.trim() === text);
const dialog = () => container.querySelector('[role="dialog"]');
const field = () => container.querySelector('.planner-save input');
const figures = () => [...container.querySelectorAll('.planner-figures dd')].map(dd => dd.textContent);
const note = () => container.querySelector('.planner-notes').textContent;
const title = () => container.querySelector('.pfad strong').textContent;
const onMap = (action, ...values) => act(async () => mockMap[action](...values));
const press = (key, options) => act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })); });
const labels = () => mockMap.pins.map(pin => pin.label);
const asked = () => calls.filter(call => call === 'POST /api/routes/calculate').length;
const plan = async (...places) => {
  await render(); await click(nav('Routen')); await click(button('Route planen'));
  for (const place of places) await onMap('onAdd', place);
};

test('planning a route: points, figures, the line on another road, and back again', async () => {
  await plan();
  expect(title()).toBe('Neue Route');
  expect(mockMap.start).toEqual([52.5, 13.4]);
  expect(note()).toBe('Klick auf die Karte, um den Start zu setzen.');
  await onMap('onAdd', A);
  expect(note()).toContain('Klick auf das nächste Ziel');
  expect(figures()).toEqual(['—', '—', '—', '—']);
  await onMap('onAdd', B);
  // 1800 s of the server at 23 km/h are 1479 s at the usual 28 km/h.
  expect(figures()).toEqual(['12,0 km', '≈ 0:25 h', expect.stringMatching(/^\d+ m$/), '0 m']);
  expect(container.textContent).toContain('Zeit geschätzt mit 28,0 km/h im Flachen, deinem üblichen Tempo.');
  expect(note()).toContain('Zieh die Linie auf eine andere Straße');
  await onMap('onInsert', mockMap.legs[0].from.id, C);
  expect(labels()).toEqual(['Start', 'Punkt 1', 'Ziel']);
  expect(mockMap.legs[0].to).toMatchObject(C);
  expect(figures()[0]).toBe('24,0 km');
  // Whoever has done it once needs no further hint, now and next time.
  expect(note()).toBe('');
  const before = asked();
  await press('z', { metaKey: true });
  expect(labels()).toEqual(['Start', 'Ziel']);
  await press('Z', { ctrlKey: true, shiftKey: true });
  expect(labels()).toEqual(['Start', 'Punkt 1', 'Ziel']);
  await click(button('Umkehren')); await press('y', { ctrlKey: true }); await click(container.querySelector('[aria-label="Rückgängig"]'));
  expect(mockMap.legs[0].from).toMatchObject(A);
  expect(asked()).toBe(before + 1); // only the way back is new
  await click(button('Zurück zum Start'));
  expect(labels()).toEqual(['Punkt 1', 'Punkt 2', 'Start und Ziel']);
  expect(button('Zurück zum Start').disabled).toBe(true);
  await click(button('Alles löschen'));
  expect(mockMap.pins).toEqual([]);
  expect(figures()).toEqual(['—', '—', '—', '—']);
});

test('a picked point can be deleted, by button or key, and visited again', async () => {
  await plan(A, B, C);
  await onMap('onSelect', mockMap.pins[1].id);
  const bar = () => container.querySelector('.planner-selection');
  expect(bar().textContent).toBe('Punkt 1Hierher zurückLöschen');
  await click(button('Hierher zurück'));
  expect(mockMap.legs[2].to).toMatchObject(B);
  expect(bar()).toBeNull();
  await onMap('onSelect', mockMap.pins[1].id);
  await press('Escape');
  expect(bar()).toBeNull();
  await onMap('onSelect', mockMap.pins[1].id);
  await press('Delete');
  expect(mockMap.legs.map(leg => leg.to.lat)).toEqual([C.lat, B.lat]);
  // In a text field the keys belong to the text.
  await onMap('onSelect', mockMap.pins[1].id);
  act(() => { field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })); });
  expect(mockMap.pins).toHaveLength(3);
});

test('an unsaved route waits while another page is open, and is asked about before it is given up', async () => {
  await plan(A, B);
  await click(nav('Kalender'));
  expect(title()).toBe('Kalender');
  expect(container.querySelector('.planner').closest('[hidden]')).not.toBeNull();
  await press('z', { ctrlKey: true });
  await click(nav('Routen'));
  expect(title()).toBe('Neue Route');
  expect(labels()).toEqual(['Start', 'Ziel']);
  await click(nav('Routen'));
  expect(dialog().textContent).toContain('Änderungen speichern?');
  await click(button('Weiter planen'));
  expect(dialog()).toBeNull();
  expect(labels()).toHaveLength(2);
  await click([...container.querySelectorAll('.pfad button')][0]);
  await click(button('Verwerfen'));
  expect(title()).toBe('Routen');
  expect(container.textContent).toContain('Plane deine erste Route');
  expect(calls.filter(call => call === 'POST /api/routes')).toHaveLength(0);
  // A single point is not worth a question.
  await click(button('Route planen')); await onMap('onAdd', A); await click(nav('Routen'));
  expect(dialog()).toBeNull();
  expect(title()).toBe('Routen');
});

test('saving, opening, changing and deleting', async () => {
  await plan(A, B);
  expect(field().placeholder).toBe('Rennrad 12,0 km');
  act(() => Simulate.change(field(), { target: { value: ' Hausrunde ' } }));
  await act(async () => Simulate.submit(container.querySelector('.planner-save')));
  expect(saved.r1).toMatchObject({ name: 'Hausrunde', profile: 'road', points: [[52.5, 13.4], [52.52, 13.42]], ascent: expect.any(Number), descent: 0 });
  expect(title()).toBe('Hausrunde');
  expect(button('Gespeichert').disabled).toBe(true);
  await click(nav('Routen'));
  const row = container.querySelector('.list-row');
  expect(row.textContent).toContain('Hausrunde');
  expect(row.textContent).toContain('12,0 km');
  expect(row.textContent).toContain('≈ 0:25 h');
  const before = asked();
  await click(row);
  expect(title()).toBe('Hausrunde');
  expect(labels()).toEqual(['Start', 'Ziel']);
  expect(figures()[0]).toBe('12,0 km');
  expect(asked()).toBe(before); // the ways come with the route
  await click(nav('Routen'));
  expect(dialog()).toBeNull();
  await click(container.querySelector('.list-row'));
  await onMap('onAdd', C); await click(nav('Routen')); await click(button('Speichern'));
  expect(saved.r1.points).toHaveLength(3);
  expect(Object.keys(saved)).toEqual(['r1']);
  expect(container.querySelector('.list-row').textContent).toContain('24,0 km');
  await click(container.querySelector('.list-row'));
  await click(button('Route löschen')); await click(button('Endgültig löschen'));
  expect(saved).toEqual({});
  expect(container.textContent).toContain('Plane deine erste Route');
});

test('a name nobody has typed follows the route, a typed one stays', async () => {
  await plan(A, B);
  await click(button('Route speichern'));
  expect(saved.r1.name).toBe('Rennrad 12,0 km');
  expect(field().value).toBe('');
  expect(button('Gespeichert').disabled).toBe(true);
  await click(nav('Routen')); await click(container.querySelector('.list-row'));
  expect(title()).toBe('Rennrad 12,0 km');
  expect(field().value).toBe('');
  await onMap('onAdd', C); await click(button('Laufen'));
  expect(field().placeholder).toBe('Laufen 24,0 km');
  await click(button('Route speichern'));
  expect(saved.r1).toMatchObject({ name: 'Laufen 24,0 km', profile: 'run' });
  expect(title()).toBe('Laufen 24,0 km');
  act(() => Simulate.change(field(), { target: { value: 'Seerunde' } }));
  await click(button('Route speichern')); await onMap('onMove', mockMap.pins[2].id, A); await click(button('Route speichern'));
  expect(saved.r1.name).toBe('Seerunde');
});

test('a place without a way and a failing server are told, and nothing drawn gets lost', async () => {
  await plan(A, B, { lat: 61, lng: 13.4 });
  expect(note()).toBe('Kein Weg dorthin.');
  expect(button('Route speichern').disabled).toBe(true);
  await click(nav('Routen'));
  expect(dialog().textContent).toContain('noch nicht vollständig berechnet');
  expect(button('Speichern')).toBeUndefined();
  await click(button('Weiter planen'));
  await onMap('onMove', mockMap.pins[2].id, C);
  expect(note()).not.toContain('Kein Weg');
  trouble['POST /api/routes/calculate'] = 'Der Routendienst ist gerade nicht erreichbar.';
  await onMap('onAdd', { lat: 52.6, lng: 13.4 });
  expect(note()).toContain('Der Routendienst ist gerade nicht erreichbar.');
  expect(mockMap.pins).toHaveLength(4);
  trouble = {};
  await click(button('Erneut versuchen'));
  expect(figures()[0]).toBe('36,0 km');
  trouble['POST /api/routes'] = 'Speicher voll.';
  await click(button('Route speichern'));
  expect(container.querySelector('.planner-error').textContent).toBe('Die Route konnte nicht gespeichert werden. Speicher voll.');
  expect(mockMap.pins).toHaveLength(4);
});

test('the list can be loaded again, and a route that is gone leads back to it', async () => {
  trouble['GET /api/routes'] = 'Datenbank gesperrt.';
  await render(); await click(nav('Routen'));
  expect(container.textContent).toContain('Die Routen konnten nicht geladen werden. Datenbank gesperrt.');
  saved.r7 = { id: 'r7', name: 'Waldlauf', profile: 'run', distance: 10000, seconds: 7200, ascent: null, descent: null, path: null, updatedAt: '2026-12-23T10:00:00Z', points: [], legs: [] };
  trouble = { 'GET /api/routes/r7': 'Diese Route wurde nicht gefunden.' };
  await click(button('Erneut laden'));
  expect(container.querySelector('.list-row').textContent).toContain('Waldlauf');
  await click(container.querySelector('.list-row'));
  expect(container.querySelector('.planner-loading').textContent).toContain('Diese Route wurde nicht gefunden.');
  saved = {};
  await click(button('Zurück zur Liste'));
  expect(title()).toBe('Routen');
  expect(container.querySelector('.list-row')).toBeNull();
  // Planned on another device while a different page was open here.
  saved.r8 = { id: 'r8', name: 'Vom Handy', profile: 'road', distance: 10000, seconds: 1800, ascent: 5, descent: 5, path: null, updatedAt: '2026-12-23T10:00:00Z', points: [], legs: [] };
  await click(nav('Kalender')); await click(nav('Routen'));
  expect(container.querySelector('.list-row').textContent).toContain('Vom Handy');
});

test('on the phone the hints speak of fingers', async () => {
  window.matchMedia = query => ({ matches: query !== '(prefers-color-scheme: dark)', addEventListener() {}, removeEventListener() {} });
  await render(); await click(nav('Routen')); await click(container.querySelector('[aria-label="Route planen"]'));
  expect(note()).toBe('Tipp auf die Karte, um den Start zu setzen.');
  await onMap('onAdd', A); await onMap('onAdd', B);
  expect(note()).toBe('Halte die Linie gedrückt und zieh sie auf eine andere Straße.');
  expect(mockMap.phone).toBe(true);
});
