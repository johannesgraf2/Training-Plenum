import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

jest.mock('./Dashboard', () => () => null);
jest.mock('./BestEfforts', () => () => null);

const activities = [1, 2, 3, 4].map(n => ({ id: `a${n}`, title: `Fahrt ${n}`, sport: 'ride', date: `2026-10-1${n}T08:00:00Z`, duration: n === 1 ? 119.8 : 60, distance: 20 }));
let container, root, originalFetch;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.location.hash = ''; localStorage.clear();
  container = document.createElement('div'); document.body.appendChild(container);
  root = createRoot(container); originalFetch = global.fetch;
  global.fetch = jest.fn(async url => {
    const path = url.replace('http://localhost:5000', '');
    if (path === '/api/activities') return { ok: true, json: async () => activities };
    if (path === '/api/workouts' || path === '/api/routes') return { ok: true, json: async () => [] };
    if (path === '/api/routes/start') return { ok: true, json: async () => ({}) };
    if (path === '/api/whoop') return { ok: true, json: async () => ({ connected: false }) };
    throw new Error(`Unexpected request ${path}`);
  });
});
afterEach(() => {
  act(() => root.unmount()); container.remove(); localStorage.clear(); global.fetch = originalFetch;
  delete global.IS_REACT_ACT_ENVIRONMENT;
});
const sidebar = () => container.querySelector('.leiste');
const nav = text => [...sidebar().querySelectorAll('button')].find(b => b.querySelector('span')?.textContent === text);
const labelled = name => container.querySelector(`button[aria-label="${name}"]`);
const click = element => act(() => element.click());

test('the sidebar marks the open area and lists the three latest activities', async () => {
  await act(async () => root.render(<App />));
  expect(nav('Heute').getAttribute('aria-current')).toBe('page');
  click(nav('Kalender'));
  expect(nav('Kalender').getAttribute('aria-current')).toBe('page');
  expect(nav('Heute').getAttribute('aria-current')).toBeNull();
  expect(container.querySelector('.pfad strong').textContent).toBe('Kalender');
  expect([...sidebar().querySelectorAll('.leiste-zuletzt strong')].map(e => e.textContent)).toEqual(['Fahrt 1', 'Fahrt 2', 'Fahrt 3']);
  expect(sidebar().querySelector('.leiste-zuletzt small').textContent).toContain('2:00 h'); // not 1:60 h
  click(nav('Zuletzt'));
  expect(sidebar().querySelector('.leiste-zuletzt')).toBeNull();
});

test.each(['Routen', 'Journal', 'Kalender', 'Entwicklung'])('a reload restores %s in the same history entry', async area => {
  await act(async () => root.render(<App />));
  await act(async () => nav(area).click());
  act(() => root.unmount()); root = createRoot(container);
  await act(async () => root.render(<App />));
  expect(nav(area).getAttribute('aria-current')).toBe('page');
  expect(container.querySelector('.pfad strong').textContent).toBe(area);
  if (area === 'Routen') expect(container.querySelector('.routes-empty')).not.toBeNull();
  if (area === 'Journal') expect(container.querySelector('.activity-list-page')).not.toBeNull();
});

test('a fresh app entry still opens home after visiting another section', async () => {
  await act(async () => root.render(<App />));
  click(nav('Kalender'));
  act(() => root.unmount()); root = createRoot(container);
  window.history.pushState(null, '', '/');
  await act(async () => root.render(<App />));
  expect(nav('Heute').getAttribute('aria-current')).toBe('page');
});

test('the setup prompt does not redirect a restored section', async () => {
  await act(async () => root.render(<App />));
  await act(async () => nav('Journal').click());
  act(() => root.unmount()); root = createRoot(container);
  const respond = global.fetch;
  global.fetch = jest.fn(async url => url.includes('/api/coach/today')
    ? { ok: true, json: async () => ({ onboarded: false }) }
    : respond(url));
  await act(async () => root.render(<App />));
  expect(nav('Journal').getAttribute('aria-current')).toBe('page');
});

test('an unknown saved section falls back to home without losing other history state', async () => {
  window.history.replaceState({ plenumPage: 'unknown', other: 42 }, '');
  await act(async () => root.render(<App />));
  expect(nav('Heute').getAttribute('aria-current')).toBe('page');
  click(nav('Kalender'));
  expect(window.history.state.other).toBe(42);
});

test('a collapsed classic sidebar stays collapsed after a reload', async () => {
  localStorage.setItem('trainhub-layout', 'classic');
  await act(async () => root.render(<App />));
  click(labelled('Seitenleiste einklappen'));
  expect(sidebar().className).toContain('schmal');
  act(() => root.unmount()); root = createRoot(container);
  await act(async () => root.render(<App />));
  expect(sidebar().className).toContain('schmal');
  click(labelled('Seitenleiste ausklappen'));
  expect(sidebar().className).not.toContain('schmal');
});

test('only phones show a reload button immediately before the plus button', async () => {
  const media = { matches: false, addEventListener: (_, listener) => { media.change = listener; } };
  window.matchMedia = query => query === '(max-width: 700px)' ? media : { matches: false };
  const location = Object.getOwnPropertyDescriptor(window, 'location');
  const reload = jest.fn();
  try {
    await act(async () => root.render(<App />));
    expect(labelled('Seite neu laden')).toBeNull();
    act(() => { media.matches = true; media.change(); });
    const refresh = labelled('Seite neu laden');
    expect(refresh.nextElementSibling.textContent).toBe('Workout planen');
    Object.defineProperty(window, 'location', { configurable: true, value: { reload } });
    click(refresh);
    expect(reload).toHaveBeenCalledTimes(1);
  } finally {
    Object.defineProperty(window, 'location', location);
    delete window.matchMedia;
  }
});

test('on a phone the menu button opens the sidebar; Escape and a choice close it', async () => {
  await act(async () => root.render(<App />));
  click(labelled('Menü öffnen'));
  expect(sidebar().className).toContain('offen');
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
  expect(sidebar().className).not.toContain('offen');
  click(labelled('Menü öffnen'));
  click(nav('Kalender'));
  expect(sidebar().className).not.toContain('offen');
});
