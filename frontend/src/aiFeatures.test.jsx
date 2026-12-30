import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

// The switch "AI-Features" in the running app: what goes, what stays, and what comes back.
jest.mock('./Dashboard', () => () => null);
jest.mock('./BestEfforts', () => () => null);
jest.mock('./AICoach', () => ({ ...jest.requireActual('./AICoach'), __esModule: true, default: () => <div className="fake-coach" /> }));

const day = { date: '2026-10-21', checkIn: null, previousCheckIn: null, injuries: [], whoop: null, weekPlanned: true, dailyCheckIn: true, sessions: [],
  readiness: { level: 'green', reasons: [], notes: [], affectedSports: [], checkedIn: false }, period: { week: '2026-W43', goal: {}, block: null, season: null, weeksToGoal: null } };
const today = () => { const now = new Date(); return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-'); };
let container, root, originalFetch, user, paths, workouts;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.localStorage.clear(); window.location.hash = '';
  user = { id: 'u', name: 'Alex', aiEnabled: true }; paths = [];
  workouts = [{ id: 'w1', name: 'Schwelle', sport: 'ride', date: today(), locked: true, notes: '', steps: [] }];
  container = document.createElement('div'); document.body.appendChild(container);
  root = createRoot(container); originalFetch = global.fetch;
  global.fetch = jest.fn(async (url, options = {}) => {
    const path = url.replace('http://localhost:5000', '').split('?')[0];
    paths.push(path);
    const json = payload => ({ ok: true, json: async () => payload });
    if (path === '/api/user') { if (options.method === 'PUT') user = { ...user, ...JSON.parse(options.body) }; return json(user); }
    if (path === '/api/activities') return json([]);
    if (path === '/api/whoop') return json({ connected: false });
    if (path === '/api/workouts') return json(workouts);
    if (path === '/api/coach/today') return json(day);
    if (path === '/api/coach/events') return json({ events: [] });
    if (path === '/api/athlete-profile') return json({ goal: {} });
    return { ok: false, json: async () => ({}) };
  });
});
afterEach(() => { act(() => root.unmount()); container.remove(); global.fetch = originalFetch; delete global.IS_REACT_ACT_ENVIRONMENT; });
const render = () => act(async () => root.render(<App />));
const button = text => [...container.querySelectorAll('button')].find(b => b.textContent.trim() === text);
const nav = () => [...container.querySelectorAll('[aria-label="Hauptnavigation"] li')].map(li => li.querySelector('span').textContent);
const toggle = async () => {
  await act(async () => container.querySelector('.user-menu-trigger').click());
  await act(async () => container.querySelector('[role="switch"]').click());
};
const aiText = /Coach|Check-in|Claude|\bKI\b/;

test('with AI features off the app never mentions or asks the coach', async () => {
  user.aiEnabled = false;
  await render();
  expect(nav()).toEqual(['Heute', 'Körper', 'Kalender', 'Saison', 'Entwicklung', 'Journal', 'Routen']);
  expect(container.textContent).not.toMatch(aiText);
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(paths).not.toContain('/api/coach/today');
  // Coming back to the tab asks nothing, either.
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(paths).not.toContain('/api/coach/today');
  // Planning by hand and the race goal stay.
  expect(button('Workout öffnen')).toBeDefined();
  await act(async () => button('Wettkampfziel eintragen').click());
  expect(container.querySelector('.os-theme .events-dialog')).not.toBeNull();
  expect(container.querySelector('[role="dialog"] h2').textContent).toBe('Wettkämpfe und Ziele');
});

test('the switch closes the coach at once and brings it back without opening a dialog', async () => {
  await render();
  await act(async () => button('Später').click());
  await act(async () => button('Coach').click());
  expect(container.querySelector('.fake-coach')).not.toBeNull();
  await toggle();
  expect(user.aiEnabled).toBe(false);
  expect(container.querySelector('.fake-coach')).toBeNull();
  expect(container.querySelector('.pfad').textContent).toBe('Heute');
  expect(nav()).not.toContain('Coach');
  await act(async () => container.querySelector('[role="switch"]').click());
  expect(user.aiEnabled).toBe(true);
  expect(nav()).toContain('Coach');
  expect(container.querySelector('[aria-label="Morgen-Check-in"]')).toBeNull();
  expect(container.querySelector('.today-strip.open')).not.toBeNull();
});

test('sessions kept by the coach can be moved once AI features are off', async () => {
  await render();
  await act(async () => button('Später').click());
  await act(async () => button('Kalender').click());
  expect(container.querySelector('.calendar-planned-workout').getAttribute('draggable')).toBe('false');
  await toggle();
  expect(container.querySelector('.calendar-planned-workout').getAttribute('draggable')).toBe('true');
  expect(container.querySelector('.calendar-planned-workout').title).toBe('Zum Verschieben auf einen anderen Tag ziehen');
});

test('the last known choice applies before the profile has loaded', async () => {
  window.localStorage.setItem('trainhub.ai', 'off');
  const respond = global.fetch;
  global.fetch = jest.fn((url, options) => (url.endsWith('/api/user') ? new Promise(() => {}) : respond(url, options)));
  await render();
  expect(nav()).not.toContain('Coach');
  expect(paths).not.toContain('/api/coach/today');
  expect(paths).not.toContain('/api/coach/plan/weeks');
});

test('the coach survives reloads only while AI features are enabled', async () => {
  await render();
  await act(async () => button('Später').click());
  await act(async () => button('Coach').click());
  act(() => root.unmount()); root = createRoot(container);
  await render();
  expect(container.querySelector('.fake-coach')).not.toBeNull();
  act(() => root.unmount()); root = createRoot(container);
  user.aiEnabled = false;
  await render();
  expect(container.querySelector('.fake-coach')).toBeNull();
  expect(container.querySelector('.pfad strong').textContent).toBe('Heute');
});
