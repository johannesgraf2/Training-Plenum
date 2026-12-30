import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import App from '../App';
import { newWorkout } from '../workoutModel';
import { weekRecovery } from '../Recovery';
import { changeAndWait, changeField } from '../testControls';
import { Replay } from './Recording';
import { AppShell } from './Layout';
import { SourceList } from '../CoachOnboarding.jsx';

jest.mock('../RouteMap', () => () => null);

let host, root, original, days, status, activities, profile, selection, workouts, goal, lastSyncAt, noopVersion;
const today = '2026-12-30';
const yesterday = '2026-12-29';
const day = { date: today, source: 'noop', noopRecovery: 90, readiness: 63, band: 'yellow', hrv: 62, rhr: 55, sleep: { minutes: 507 }, strain: { strain: 5.5 } };
const workout = { ...newWorkout(today), id: 'w1', name: 'Sweetspot' };
const ride = { id: 'a1', title: 'Runde am See', sport: 'ride', date: yesterday + 'T09:00:00', duration: 50, power: 205, hrAvg: 140, distance: 23 };
const samples = [{ time: 0, distance: 0, lat: 48, lng: 9 }, { time: 10, lat: 48.001, lng: 9.001, distance: 100 }, { time: 20, distance: 200, lat: 48.002, lng: 9.002 }];
const response = data => ({ ok: true, json: async () => data });
const find = css => host.querySelector(css);
const button = (text, area = host) => [...area.querySelectorAll('button')].find(b => b.textContent.trim() === text);
const click = node => act(async () => { node.click(); });
const dock = name => click(button(name, find('.os-dock')));
const advance = ms => act(async () => { jest.advanceTimersByTime(ms); });
const mount = () => act(async () => { root.render(<App />); });
const urls = () => global.fetch.mock.calls.map(([url]) => url);

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(today + 'T12:00:00'));
  localStorage.clear();
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.appendChild(host);
  root = createRoot(host);
  original = global.fetch;
  noopVersion = 'current';
  activities = [ride];
  workouts = [workout];
  goal = { name: 'Alpenfahrt', date: '2027-01-01' };
  lastSyncAt = '2026-12-30T06:00:00Z';
  days = [{ ...day, date: yesterday, noopRecovery: 60, readiness: 40 }, day];
  profile = { id: 'athlete', aiEnabled: false };
  status = { source: 'noop', connected: true, today, snapshotAt: '2026-12-30T10:00:00Z' };
  const totals = { count: 1, seconds: 3000, distance: 23, elevation: 117, known: { seconds: 1, distance: 1, elevation: 1 } };
  global.fetch = jest.fn(async input => {
    const { pathname, searchParams } = new URL(input, 'http://localhost:5000');
    switch (pathname) {
      case '/api/user': return response(profile);
      case '/api/activities': return response(activities);
      case '/api/activities/previews': return response({ a1: { route: 'M0,15 50,30 100,85' } });
      case '/api/activities/a1': return response({ ...activities.find(a => a.id === 'a1'), timeSeries: samples });
      case '/api/garmin': return response({ connected: true, lastSyncAt });
      case '/api/workouts': return response(workouts);
      case '/api/appearance': return response({ background: 'default' });
      case '/api/coach/events': return response({ events: [] });
      case '/api/athlete-profile': return response({ goal });
      case '/api/whoop': return response({ ...status, analytics: { latest: days[days.length - 1], computedAt: status.snapshotAt } });
      case '/api/whoop/days': return response({ days });
      case '/noop/embed': return { ok: !!noopVersion, status: noopVersion ? 200 : 404, headers: { get: () => noopVersion } };
      case '/api/whoop/dashboard': {
        const date = searchParams.get('date');
        return response({ date, day: days.find(d => d.date === date), history: days.filter(d => d.date <= date), metrics: { skinTempC: 33.2 } });
      }
      case '/api/best-efforts': return response({ efforts: [] });
      case '/api/analytics': return response({ totals, settings: { ftp: 240, maxHr: 180 }, weeks: [], sportShare: [], cyclingYears: [], fitness: null });
      default: return { ok: false, status: 404, json: async () => ({}) };
    }
  });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove(); localStorage.clear(); global.fetch = original;
  jest.useRealTimers(); delete global.IS_REACT_ACT_ENVIRONMENT;
});

test('today and calendar keep the date and allow full local analysis without a live dashboard', async () => {
  noopVersion = null;
  await mount();
  expect(find('h1').textContent).toBe('Sweetspot');
  expect(find('.os-session').textContent).toContain('Gut erholt');
  expect(find('.os-dayline').textContent).toContain('Geplant');
  expect(find('.os-ring b').textContent).toBe('90%');
  expect(find('.os-facts').textContent).toContain('8:27 h');
  expect(find('.os-recovery .os-split').textContent).toContain('75 %');
  expect(find('.os-goal').textContent).toContain('Alpenfahrt');
  expect(find('.os-focus .os-goal .os-count').textContent).toBe('Noch 2 Tage');
  await click(find('.os-bars button:nth-last-child(2)'));
  expect(find('[aria-label="WHOOP-Datum"]').value).toBe(yesterday);
  expect(find('.wd-gauge').textContent).toBe('60%');
  expect(find('.wd-vitals').textContent).toContain('33,2 °C');
  changeField(find('[aria-label="Messwert im Verlauf"]'), 'hrv');
  expect(find('.wd-trend').textContent).toContain('Ø 62 ms');
  expect(find('.wd-bars').children).toHaveLength(14);
  changeField(find('[aria-label="Messwert im Verlauf"]'), 'duration');
  expect(find('.wd-trend').textContent).toContain('Ø 8:27 h');
  expect(find('.os-date-training').textContent).toBe(ride.title);
  await click(find('.os-date-training'));
  const cell = find('.calendar-day.selected');
  expect(cell.dataset.date).toBe(yesterday);
  expect(cell.querySelector('.calendar-readiness').textContent).toBe('60%');
  await click(cell.querySelector('.calendar-readiness'));
  expect(find('[aria-label="WHOOP-Datum"]').value).toBe(yesterday);
  expect(urls().some(path => path.includes('/api/coach/today'))).toBe(false);
});

test('a synced ride takes the lead even when longer than planned, without changing the plan', async () => {
  activities = [];
  await mount();
  expect(find('.os-greeting .primary').textContent).toBe('Workout öffnen');
  activities = [{ ...ride, date: today + 'T09:00:00', timerSeconds: 6782, title: 'Radfahren · 30.12.2026', distance: 47.8 }];
  lastSyncAt = '2026-12-30T11:00:00Z';
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(find('h1').textContent).toBe('Radfahren');
  expect(find('.os-dayline').textContent).toContain('Abgeschlossen');
  expect([...host.querySelectorAll('.os-session-stats dd')].map(el => el.textContent)).toEqual(['1:53 h', '47,8 km', '205 W', '140 bpm']);
  expect(find('.os-last .os-cap').textContent).toContain('Aufzeichnung');
  expect(find('.os-record-total')).toBeNull();
  expect(find('.os-more').textContent).toBe('Plan · Sweetspot');
  await click(find('.os-more button'));
  expect(find('.workout-dialog')).not.toBeNull();
  await click(find('[aria-label="Workout-Editor schließen"]'));
  await click(button('Aktivität öffnen'));
  expect(find('.activity-heading h1').textContent).toBe(activities[0].title);
  expect(global.fetch.mock.calls.every(([, options]) => !options?.method || options.method === 'GET')).toBe(true);
  await dock('Heute');
});

test('a different sport leaves the planned workout in front, with other recordings accessible', async () => {
  activities = [{ ...ride, sport: 'run', date: today + 'T10:00:00' }];
  await mount();
  expect(find('h1').textContent).toBe(workout.name);
  expect(find('.os-completed')).toBeNull();
  expect(find('.os-more button').textContent).toBe(ride.title);
  await click(find('.os-greeting .primary'));
  expect(find('.workout-dialog')).not.toBeNull();
});

test('a recording on a day without a plan uses its own title, with only the recorded measurements', async () => {
  workouts = [];
  activities = [{ ...ride, date: today + 'T09:00:00', power: null, hrAvg: null, distance: 0 }];
  await mount();
  expect(find('h1').textContent).toBe(ride.title);
  expect(find('.os-session-stats').textContent).toBe('Dauer0:50 h');
  expect(find('.os-more')).toBeNull();
  expect(button('Aktivität öffnen')).toBeDefined();
});

test.each([['2026-12-31', 'Noch 1 Tag'], [today, 'Heute'], [yesterday, 'Vor 1 Tag'], [null, 'Datum eintragen']])(
  'the goal has a clear countdown for %s and opens the season or date editor', async (date, label) => {
    goal.date = date;
    await mount();
    expect(find('.os-goal .os-count').textContent).toBe(label);
    await click(find('.os-goal button'));
    expect(find(date ? '.os-season' : '.events-dialog')).not.toBeNull();
  });

test('missing scores, real zero and readiness are not conflated, even in a mixed week', async () => {
  noopVersion = null;
  days = [{ ...day, date: yesterday, noopRecovery: 0 }, { ...day, noopRecovery: null }];
  expect(weekRecovery([yesterday, today], Object.fromEntries(days.map(d => [d.date, d]))).noopRecovery).toBe(0);
  await mount();
  expect(find('.os-ring').textContent).toBe('63Readiness');
  expect(find('.os-recovery .os-split').textContent).toContain('Ø 7 Tage · 63');
  expect(find('.os-recovery .os-split').textContent).not.toContain('%');
  expect(find('.os-bars button').disabled).toBe(true);
  await dock('Körper');
  await click(find('[aria-label="Vorheriger Tag"]'));
  expect(find('.wd-gauge').textContent).toBe('0%');
  await click(find('[aria-label="Vorheriger Tag"]'));
  expect(find('.wd-notice').textContent).toContain('keine WHOOP-Werte');
  expect(find('.wd-gauge').textContent).toBe('–');
});

test('development opens the full dashboard and connects recorded performance to the corresponding morning', async () => {
  await mount();
  await dock('Entwicklung');
  const filter = find('[aria-label="Analysezeitraum"]');
  expect(filter).not.toBeNull();
  expect(find('.analysis-summary').textContent).toContain('117 m');
  expect(find('.athlete-dashboard').textContent).toContain('Bestwerte');
  expect(find('.athlete-dashboard').textContent).toContain('Trainingsbelastung · TSS');
  await click(button('Wochenübersicht', find('.os-development')));
  expect(find('.home-kennzahlen')).not.toBeNull();
  expect(find('.recovery-tile').textContent).not.toContain('undefined');
  await click(button('Dashboard', find('.os-development')));
  expect(find('[aria-label="Analysezeitraum"]')).toBe(filter);
  await click(button('Leistungsverlauf'));
  expect(find('.os-sample').textContent).toContain('205 W');
  expect(find('.os-sample').textContent).toContain('60 %');
  await click(find('.os-sample .os-log-item'));
  expect(find('.os-body iframe').dataset.plenumDate).toBe(yesterday);
});

test('the journal shows daily recovery and recordings without a note editor and leaves old entries untouched', async () => {
  const key = `trainhub-journal-${profile.id}-${today}`;
  const saved = JSON.stringify({ note: 'Bisherige Notiz' });
  localStorage.setItem(key, saved);
  await mount();
  expect(find('.os-today').textContent).not.toContain('Tagesliste');
  expect(find('.os-week')).not.toBeNull();
  await dock('Journal');
  expect(find('.os-journal textarea')).toBeNull();
  expect(find('.os-journal').textContent).not.toContain('Notiz');
  expect(find('.os-day-log').textContent).toContain('90 % Erholung');
  expect(find('.os-day-log .os-log-item').textContent).toBe('Zum Kalender');
  await click(find('[aria-label="Vortag"]'));
  expect(find('.os-day-log').textContent).toContain('60 % Erholung');
  expect(find('.os-day-log .os-log-item').textContent).toContain(ride.title);
  await click(find('[aria-label="Folgetag"]'));
  expect(find('[aria-label="Journal-Datum"]').value).toBe(today);
  expect(localStorage.getItem(key)).toBe(saved);
  await dock('Heute');
  expect(find('.os-task')).toBeNull();
  expect(global.fetch.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
});

test('the tour stops as soon as the user navigates or presses Escape and can visit all six areas', async () => {
  await mount();
  await click(find('.os-tour'));
  await advance(4800);
  expect(find('h1').textContent).toBe('Körper');
  await dock('Saison');
  await advance(3300);
  expect(find('h1').textContent).toBe('Saison');
  await dock('Heute');
  await click(find('.os-tour'));
  act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  await advance(4900);
  expect(find('.os-tour').getAttribute('aria-pressed')).toBe('false');
  await click(find('.os-tour'));
  await advance(4800);
  for (const name of ['Kalender', 'Saison', 'Entwicklung', 'Journal', 'Heute']) {
    await advance(3000);
    expect(find('.os-dock [aria-current]').textContent).toBe(name);
  }
  await advance(1200);
  expect(find('.os-tour').getAttribute('aria-pressed')).toBe('false');
});

test('interacting with the embedded dashboard stops the tour on Körper', async () => {
  await mount();
  await click(find('.os-tour'));
  await advance(4800);
  const frame = find('.os-body iframe');
  frame.contentDocument.write('<main id="app"></main>');
  await act(async () => { Simulate.load(frame); });
  act(() => { frame.contentDocument.dispatchEvent(new Event('pointerdown')); });
  await advance(3300);
  expect(find('.os-dock [aria-current]').textContent).toBe('Körper');
  expect(find('iframe')).toBe(frame);
});

test('a disconnected athlete can still plan, use the classic view and restore it after reload', async () => {
  activities = []; days = []; status = { connected: false };
  await mount();
  expect(button('WHOOP verbinden')).toBeDefined();
  expect(find('.os-ring b').textContent).toBe('—');
  expect(find('.os-recovery .os-bars')).toBeNull();
  await click(find('.user-menu-trigger'));
  await click(button('Klassisch'));
  expect(find('.home')).not.toBeNull();
  act(() => root.unmount()); root = createRoot(host);
  await mount();
  expect(find('.os-dock')).toBeNull();
  await click(find('.user-menu-trigger'));
  await click(button('Plēnum OS'));
  expect(find('.os-dock')).not.toBeNull();
});

test('a stale snapshot stays visible without a current recovery statement or automatic plan changes', async () => {
  noopVersion = null;
  status.stale = true;
  await mount();
  expect(find('h1').textContent).toBe('Sweetspot');
  expect(find('.os-session').textContent).not.toMatch(/Gut erholt|Erholung/);
  expect(find('.os-recovery').textContent).toContain('Stand prüfen');
  await dock('Körper');
  expect(find('.wd-notice').textContent).toContain('älter als 30 Minuten');
  expect(global.fetch.mock.calls.every(([, options]) => !options?.method || options.method === 'GET')).toBe(true);
});

test('the preview needs no full recording and the player follows real GPS timestamps, including the end', async () => {
  await mount();
  await advance(35);
  expect(find('.os-trace path').getAttribute('d')).toBe('M0,15 50,30 100,85');
  expect(urls().some(url => url.endsWith('/api/activities/a1'))).toBe(false);
  selection = jest.fn();
  await act(async () => root.render(<Replay data={samples} onSelect={selection} />));
  act(() => Simulate.change(find('input[type="range"]'), { target: { value: '10' } }));
  expect(selection).toHaveBeenLastCalledWith(samples[1]);
  await click(button('Strecke abspielen'));
  await advance(22000);
  expect(selection).toHaveBeenLastCalledWith(samples[2]);
  expect(button('Pause')).toBeUndefined();
  await act(async () => root.render(<Replay data={[{ time: 0 }, { time: 1 }]} onSelect={selection} />));
  expect(find('.os-replay')).toBeNull();
});

test('a recording keeps the shell, filters and active performance measurement on return', async () => {
  await mount();
  const sky = find('.os-sky');
  await dock('Entwicklung');
  const filter = find('[aria-label="Analysezeitraum"]');
  await click(button('Leistungsverlauf'));
  await click(button('Ø Herzfrequenz'));
  await click(find('.os-sample .os-cap'));
  expect(find('.os-theme .activity-heading h1').textContent).toBe(ride.title);
  expect(find('.os-sky')).toBe(sky);
  expect(find('.os-dock [aria-current]').textContent).toBe('Entwicklung');
  expect(find('.os-day-score').textContent).toContain('60 %');
  await click(find('.os-day-score'));
  expect(find('.os-body iframe').dataset.plenumDate).toBe(yesterday);
  expect(find('.wd-backdrop')).toBeNull();
  expect(find('.os-dock [aria-current]').textContent).toBe('Körper');
  await click(find('[aria-label="Zurück zu Aktivität"]'));
  await click(find('[aria-label="Zurück zu Entwicklung"]'));
  expect(find('.activity-detail')).toBeNull();
  expect(find('.os-sample .os-count').textContent).toContain('140 bpm');
  expect(find('[aria-label="Analysezeitraum"]')).toBe(filter);
  expect(window.location.hash).toBe('');
});

test('browser history and a delayed recording request respect the area the athlete chose', async () => {
  await mount();
  await click(find('.os-record-total'));
  const link = window.location.hash;
  expect(link).toBe('#activity/a1');
  const restore = async url => act(async () => {
    window.history.replaceState(window.history.state, '', url);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await restore('/');
  expect(find('.activity-detail')).toBeNull();
  await restore(link);
  expect(find('.os-theme .activity-detail')).not.toBeNull();
  await dock('Heute');
  let resolve;
  global.fetch.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  await click(find('.os-record-total'));
  await dock('Saison');
  await act(async () => resolve(response({ ...ride, timeSeries: [] })));
  expect(find('.activity-detail')).toBeNull();
  expect(find('.os-dock [aria-current]').textContent).toBe('Saison');
  expect(window.location.hash).toBe('');
});

test('phone detail returns directly to the chosen journal date', async () => {
  const previous = window.matchMedia;
  window.matchMedia = query => ({ matches: query === '(max-width: 700px)' });
  try {
    await mount();
    await dock('Journal');
    await click(find('[aria-label="Vortag"]'));
    await click(find('.os-log-item'));
    expect(find('.os-theme .activity-phone')).not.toBeNull();
    expect(find('.os-dock')).toBeNull();
    await click(find('.os-day-score'));
    expect(find('.os-body iframe').dataset.plenumDate).toBe(yesterday);
    await click(find('[aria-label="Zurück zu Aktivität"]'));
    await click(find('[aria-label="Zurück zu Journal"]'));
    expect(find('[aria-label="Journal-Datum"]').value).toBe(yesterday);
    expect(find('.os-journal').closest('[hidden]')).toBeNull();
    expect(find('.os-log-item').textContent).toContain(ride.title);
  } finally { window.matchMedia = previous; }
});

test('WHOOP opens NOOP directly in Körper and keeps the selected day across views', async () => {
  await mount();
  await click(find('.os-whoop'));
  expect(find('.os-dock [aria-current]').textContent).toBe('Körper');
  const frame = find('.os-body iframe');
  expect(frame.getAttribute('src')).toBe('/noop/embed');
  expect(frame.dataset.plenumDate).toBe(today);
  expect(find('.wd-backdrop')).toBeNull();
  expect(button('WHOOP-Details')).toBeUndefined();
  expect(urls().some(url => url.includes('/api/whoop/dashboard'))).toBe(false);
  const pick = day => act(() => { frame.dispatchEvent(new CustomEvent('noop:day', { detail: day })); });
  pick(yesterday);
  expect(find('.os-date-training').textContent).toBe(ride.title);
  await advance(30000);
  expect(find('iframe')).toBe(frame);
  await click(find('.os-whoop'));
  expect(find('iframe')).toBe(frame);
  expect(frame.dataset.plenumDate).toBe(today);
  pick(yesterday);
  expect(find('[aria-label="WHOOP-Ansicht"]').value).toBe('noop');
  await changeAndWait(find('[aria-label="WHOOP-Ansicht"]'), 'plenum');
  expect(find('iframe')).toBeNull();
  expect(find('[aria-label="WHOOP-Datum"]').value).toBe(yesterday);
  await changeAndWait(find('[aria-label="WHOOP-Ansicht"]'), 'noop');
  expect(find('iframe').dataset.plenumDate).toBe(yesterday);
  await click(find('.os-date-training'));
  expect(find('.os-dock [aria-current]').textContent).toBe('Kalender');
  await click(find('.calendar-day.selected .calendar-readiness'));
  expect(find('.os-body iframe').dataset.plenumDate).toBe(yesterday);
});

test('a failed live frame falls back to local readings and retries the same day', async () => {
  await mount();
  await click(find('.os-bars button:nth-last-child(2)'));
  expect(find('.os-body iframe').dataset.plenumDate).toBe(yesterday);
  await act(async () => { Simulate.load(find('iframe')); });
  expect(find('.wd-notice').textContent).toContain('lokale Kopie');
  expect(find('.wd-gauge').textContent).toBe('60%');
  await advance(30000);
  expect(find('.os-body iframe').dataset.plenumDate).toBe(yesterday);
  expect(find('.wd-notice')).toBeNull();
});

test('a bridge user keeps the connection controls and makes no NOOP requests', async () => {
  status.source = 'bridge';
  await mount();
  await dock('Körper');
  expect(button('Verbindung')).toBeDefined();
  expect(urls()).not.toContain('/noop/embed');
  await click(button('Verbindung'));
  expect(find('.whoop-dialog')).not.toBeNull();
});

test('WHOOP in coach setup shows NOOP by default above the card', async () => {
  await act(async () => root.render(<AppShell os className="app">
    <div className="coach-card"><SourceList apiBase="" onChanged={jest.fn()} /></div>
  </AppShell>));
  await click(find('.onboarding-sources li:nth-child(2) button'));
  expect(find('.os-theme > .wd-backdrop .wd-switch [aria-pressed=true]').textContent).toBe('NOOP');
  expect(find('iframe').getAttribute('src')).toBe('/noop/embed');
  expect(find('iframe').dataset.plenumDialog).toBe('true');
  expect(find('iframe').dataset.plenumDate).toBe(today);
});

test('the drawer, workout editor, select lists and import dialog use the active shell', async () => {
  await mount();
  await click(find('.kopf-menue'));
  expect(find('.os-theme .leiste.offen .os-brand')).not.toBeNull();
  await click(button('Kalender', find('.leiste')));
  await click(find('[aria-label="Workout planen"]'));
  expect(find('.os-theme .workout-dialog')).not.toBeNull();
  await click(find('.workout-dialog [role=combobox]'));
  expect(find('.os-theme > [role=listbox]')).not.toBeNull();
  await click(find('[role=option][aria-selected=true]'));
  await click(find('[aria-label="Workout-Editor schließen"]'));
  expect(find('.os-dock [aria-current]').textContent).toBe('Kalender');
  await dock('Entwicklung');
  await click(find('[aria-label="Daten importieren"]'));
  expect(find('.os-theme .hub-dialog')).not.toBeNull();
});
