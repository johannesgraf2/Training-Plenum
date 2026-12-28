import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import AICoach, { goalLabel, isoWeek, weekStart } from './AICoach';
import { changeAndWait } from './testControls';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const MERGED = ['goal', 'availability', 'preferences', 'metrics', 'thresholds', 'background', 'onboarding'];
const blankProfile = () => ({ source: 'athlete', goal: { type: 'fitness', sports: ['ride'], name: '', date: null, target: null }, sports: ['ride'],
  metrics: { ride: 'power', run: 'pace' }, thresholds: { ride: { source: 'athlete' } }, limitations: { notes: '' }, currentState: { notes: '' },
  availability: { preferredWeeklyHours: 8, indoorWeeklyHours: null, absoluteMaxWeeklyHours: 12, defaultAvailability: Object.fromEntries(DAYS.map(d => [d, 90])),
    windows: [{ id: 'w1', day: 'tue', kind: 'available', allDay: false, from: '18:00', to: '19:30', sports: { ride: { indoor: true, outdoor: true } }, group: null }],
    exceptions: [], maxWeeklyHours: null, restDay: null, longDay: null },
  preferences: { gymAvailability: false, dailyCheckIn: true }, background: { type: 'ride', weeklyHours: 7, intervals: {}, source: 'calculated' },
  onboarding: { completed: ['sports', 'sources', 'thresholds', 'provider', 'background', 'goal', 'planSports', 'period', 'availability', 'ready', 'created'] }, events: [] });
const todayView = { date: '2026-09-23', checkIn: null, previousCheckIn: null, injuries: [], whoop: null, weekPlanned: true, dailyCheckIn: true,
  readiness: { source: 'calculated', level: 'green', reasons: [], notes: [], affectedSports: [], checkedIn: false },
  sessions: [{ id: 'session-1', source: 'coach', name: 'Grundlage', sport: 'ride', durationMin: 60, hard: false, locked: false }],
  period: { week: '2026-W39', goal: { type: 'fitness', sports: ['ride'], name: '', date: null }, weeksToGoal: null, plannedHours: 8, season: null, planWeek: { number: 3, total: 19 },
    block: { id: 'block-1', blockType: 'aufbau', typeName: 'Aufbau', secondaryName: null, weekNumber: 2, totalWeeks: 3, phase: 'build', deload: false, targetHours: 9, focus: 'Schwelle', startDate: '2026-09-14', endDate: '2026-10-04' } },
  outlook: [], hints: [] };
const activePlan = { revision: 4, blocks: [], weeks: {}, frame: { status: 'active', startDate: '2026-09-07', endDate: '2027-01-17' },
  settings: { startDate: '2026-09-07', endDate: '2027-01-17', replanMode: 'afterReview' } };
const overview = adapt => ({ frame: activePlan.frame, settings: activePlan.settings, today: '2026-09-23', phases: [], events: [], nextManualWeek: null, adapt,
  weeks: [{ week: '2026-W39', number: 3, startDate: '2026-09-21', state: 'current', phaseName: 'Grundlage', targetHours: 8, deload: false, events: [], completedHours: 2,
    plan: { week: '2026-W39', targetHours: 8, calculatedHours: 8, focus: 'Grundlage', sessions: [], fixedSessions: [] } }] });
let container, root, originalFetch, requests, responses, server, changed;

const button = text => [...container.querySelectorAll('button')].find(b => b.textContent === text || b.getAttribute('aria-label') === text);
const inputFor = label => [...container.querySelectorAll('label')].find(l => l.firstElementChild?.textContent === label)?.querySelector('input, textarea, [role="combobox"]');
const click = async element => { await act(async () => element.click()); };
const change = changeAndWait;
const submit = async form => { await act(async () => Simulate.submit(form)); };
const tick = async (ms = 0) => { await act(async () => { jest.advanceTimersByTime(ms); }); };
const writes = path => requests.filter(r => r.path === path && r.method !== 'GET');
const tabs = () => [...container.querySelectorAll('.coach-tabs button')].map(b => b.textContent);
const current = () => container.querySelector('.coach-tabs [aria-current="page"]').textContent;
const render = async (props = {}) => { await act(async () => root.render(<AICoach apiBase="http://coach.test" initialTab="settings" onWorkoutsChanged={changed} {...props} />)); };
const ok = data => async () => ({ ok: true, json: async () => data });

beforeEach(() => {
  jest.useFakeTimers(); jest.setSystemTime(new Date('2026-09-23T12:00:00Z'));
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  requests = []; responses = {}; changed = jest.fn();
  server = { profile: blankProfile(), user: { ftp: 250, maxHr: 185, age: 40, weight: 72 }, plan: activePlan, events: [], settings: activePlan.settings, adapt: null,
    overview: { period: todayView.period, date: todayView.date, reviewWeek: '2026-W38', nextReviewDate: '2026-09-27', proposals: [], job: null },
    provider: { configured: true, claude: { connected: true, allowCoach: true } } };
  originalFetch = global.fetch;
  global.fetch = jest.fn(async (url, options = {}) => {
    const path = new URL(url).pathname;
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : undefined;
    requests.push({ path, method, body, url });
    const key = `${method} ${path}`;
    if (responses[key]) return responses[key](body);
    let data;
    if (path === '/api/athlete-profile') {
      if (method === 'PUT') Object.entries(body).forEach(([k, v]) => { server.profile[k] = MERGED.includes(k) ? { ...server.profile[k], ...v } : v; });
      data = server.profile;
    } else if (path === '/api/user') data = method === 'PUT' ? (server.user = { ...server.user, ...body }) : server.user;
    else if (path === '/api/coach/connection') data = server.provider;
    else if (path === '/api/coach/overview') data = { ...server.overview };
    else if (path === '/api/coach/plan') data = server.plan;
    else if (path === '/api/coach/plan/weeks') data = server.plan.frame?.status === 'active' ? overview(server.adapt) : { frame: null, settings: null, phases: [], events: [], weeks: [] };
    else if (path === '/api/coach/plan/settings') data = { settings: method === 'PUT' ? (server.settings = { ...body, createdAt: 'now' }) : server.settings };
    else if (path === '/api/coach/plan/adapt' && body.later) {
      server.adapt = { changes: body.changes, since: '2026-09-23' }; data = { adapt: server.adapt, job: null };
    }
    else if (path === '/api/coach/plan/reset') { server.plan = { ...server.plan, frame: { ...server.plan.frame, status: 'ended' }, revision: 5 }; data = { ...server.plan, deletedWorkouts: 2 }; }
    else if (path === '/api/coach/today') data = todayView;
    else if (path === '/api/coach/check-ins') data = { checkIns: [], injuries: [] };
    else if (path === '/api/coach/events' && method === 'POST') { const event = { id: `event-${server.events.length + 1}`, ...body, endDate: body.endDate || body.startDate }; server.events = [...server.events, event]; data = { events: server.events, event }; }
    else if (path === '/api/coach/events') data = { events: server.events };
    else if (path === '/api/coach/thresholds') data = { ride: { ftp: server.user.ftp, source: 'athlete' }, run: { paceSecPerKm: null, source: null, basis: null, calculated: null }, maxHr: server.user.maxHr };
    else if (path === '/api/athlete-snapshot') data = { observed: {}, dataQuality: { ftpConfigured: true, maxHrConfigured: true, cyclingPowerCoverageLast42Days: 0.8 } };
    else if (path === '/api/coach/onboarding') data = { hasData: true, recentSports: ['ride'], intervals: {} };
    else throw new Error(`Unexpected ${key}`);
    return { ok: true, json: async () => data };
  });
});
afterEach(() => {
  act(() => root.unmount()); container.remove(); global.fetch = originalFetch;
  delete global.IS_REACT_ACT_ENVIRONMENT; jest.useRealTimers();
});

test('ISO week dates remain correct at year boundaries', () => {
  expect(isoWeek('2027-01-01')).toBe('2026-W53');
  expect(weekStart('2026-W53')).toBe('2026-12-28');
  expect(isoWeek('2025-12-29')).toBe('2026-W01');
  expect(weekStart('2026-W01')).toBe('2025-12-29');
  // 2027 starts on a Friday: every Thursday is a multiple of seven days into the year.
  expect(isoWeek('2027-01-31')).toBe('2027-W04');
  expect(isoWeek('2027-09-05')).toBe('2027-W35');
  expect(goalLabel('cycling_event')).toBe('Radsport-Event');
});

test('the four areas show strategy and progress, without opening a chat or starting a job', async () => {
  Object.assign(server.overview, { dueWeek: '2026-W42', event: { title: 'Hügellauf', priority: 'A', startDate: '2026-10-10', days: 17 },
    latest: { week: '2026-W38', summary: 'Stabile Leistung', strategy: { goalAssessment: 'Auf Kurs', direction: 'halten', nextWeek: 'Umfang halten' } } });
  await render({ initialTab: 'today' });
  expect(tabs()).toEqual(['Übersicht', 'Trainingsplan', 'Wochenreview', 'Gedächtnis']);
  expect(current()).toBe('Übersicht');
  for (const text of ['Aufbau', 'Schwelle', 'Planwoche 3 von 19', 'Hügellauf', 'Noch 17 Tage', 'Stabile Leistung', '27.09.2026', 'Vorschlag']) {
    expect(container.textContent).toContain(text);
  }
  expect(container.textContent).not.toMatch(/Coach fragen|Morgen-Check-in|Claude verbunden/);
  await click(button('Mit Claude weiterplanen'));
  expect(container.querySelector('.claude-prompt q').textContent).toContain('advance_training_plan');
  expect(requests.every(r => r.method === 'GET')).toBe(true);
  await render({ initialTab: 'week', tabVersion: 1 });
  expect(current()).toBe('Trainingsplan');
  await render({ initialTab: 'profile', tabVersion: 2 });
  expect(container.querySelector('.settings-nav [aria-current="page"]').textContent).toBe('Athletenprofil');
  await render({ initialTab: 'settings', initialSection: 'events', tabVersion: 3 });
  expect(container.querySelector('.settings-nav [aria-current="page"]').textContent).toBe('Events & Ziele');
  expect(container.querySelector('.settings-nav').textContent).not.toContain('Claude');
});

test('race progress separates elapsed time, recorded training and the measured gap to the target', async () => {
  server.overview.event = { priority: 'A', title: '10 km', startDate: '2026-10-10', days: 17,
    distanceKm: 10, targetSeconds: 3000, volume: { planned: 600, recorded: 480, start: '2026-09-01', end: '2026-09-22' },
    timeline: { start: '2026-09-06', elapsed: 17, total: 34 }, km: { recent: { value: 12, date: '2026-09-14' } },
    time: { recent: { seconds: 3120, gapSeconds: 120, km: 10, date: '2026-09-14' } } };
  server.overview.latest = { week: '2026-W38', summary: 'Stabil.', strategy: { direction: 'halten' },
    raceAssessment: { status: 'im Soll', gap: 'Schwelle stabil.', nextTest: 'Kontrolllauf' } };
  await render({ initialTab: 'overview' });
  const result = () => container.querySelector('.race-progress').textContent;
  expect(result()).toContain('50 %');
  expect(result()).toContain('80 %');
  expect(result()).toContain('02:00 über Zielzeit');
  expect(result()).toContain('Kontrolllauf');
  expect(result()).toContain('im Soll');
  server.overview.latest.stale = true;
  await click(button('Aktualisieren'));
  expect(result()).not.toContain('Kontrolllauf');
});

test('a ride with no target shows measured power and links straight to the matching event', async () => {
  const race = { id: 'ride1', title: 'Ausfahrt', sport: 'ride', priority: 'A', startDate: '2026-10-10', endDate: '2026-10-10' };
  server.events = [race];
  server.overview.event = { ...race, days: 17, power: [{ minutes: 20, recent: { value: 260, date: '2026-09-10' },
    previous: { value: 241, date: '2026-08-01' } }] };
  await render({ initialTab: 'overview' });
  expect(container.textContent).toContain('260 W');
  expect(container.textContent).toContain('zuvor 241 W');
  await click(button('Zielwerte ergänzen'));
  expect(inputFor('Titel').value).toBe('Ausfahrt');
  expect(inputFor('Distanz (km)').value).toBe('');
  expect(writes('/api/coach/events')).toHaveLength(0);
});

test('proposals survive navigation, require confirmation and refresh the calendar', async () => {
  const before = overview().weeks[0].plan;
  server.overview.proposals = [{ proposalId: 'p-1', summary: 'Umfang reduzieren', status: 'pending', weeks: [
    { week: before.week, before, after: { ...before, calculatedHours: 6 }, lines: ['Dienstag kürzer'] }] }];
  responses['POST /api/coach/proposals/p-1/confirm'] = () => { server.overview.proposals = []; return ok({})(); };
  await render({ initialTab: 'overview' });
  expect(container.textContent).toContain('Dienstag kürzer');
  await click(button('Trainingsplan'));
  expect(container.querySelector('.chat-compare').textContent).toContain('Vorher / Nachher');
  expect(changed).not.toHaveBeenCalled();
  await click(button('Übernehmen'));
  expect(writes('/api/coach/proposals/p-1/confirm')[0].body).toEqual({ confirm: true });
  expect(changed).toHaveBeenCalledTimes(1);
  expect(container.querySelector('.chat-change')).toBeNull();
});

test('the selected phase opens a targeted Claude handoff and a phase proposal is reviewed in Plēnum', async () => {
  const phase = { id: 'phase1', name: 'Grundlage', blockType: 'grundlage', weeks: 4, startDate: '2026-09-21', endDate: '2026-10-18' };
  const after = { ...phase, name: 'Schwelle', blockType: 'schwelle', purpose: 'Mehr Schwellenzeit.', secondaryName: 'Laufen' };
  responses['GET /api/coach/plan/weeks'] = ok({ ...overview(), phases: [{ ...phase, typeName: phase.name }] });
  await render({ initialTab: 'plan' });
  await click(container.querySelector('.plan-phases button'));
  await click(button('Phase mit Claude ändern'));
  const prompt = container.querySelector('.claude-prompt q').textContent;
  expect(prompt).toContain('get_training_phases');
  expect(prompt).toContain('phase1');
  expect(prompt).toContain('propose_phase_change');
  expect(requests.every(r => r.method === 'GET')).toBe(true);
  server.overview.proposals = [{ proposalId: 'p2', kind: 'phases', status: 'pending', summary: 'Früher zur Schwelle.',
    before: { phases: [phase], taperWeeks: null }, after: { phases: [after], taperWeeks: null }, staleWeeks: ['2026-W39'],
    loadChanges: [{ week: '2026-W39', before: { hours: 6, deload: false }, after: { hours: 5, deload: true, focus: 'Erholung nach dem Rennen' } }] }];
  await act(async () => window.dispatchEvent(new Event('focus')));
  expect(container.querySelector('.coach-handoff')).toBeNull();
  expect(container.querySelector('[aria-label="Bisherige Phasen"]').textContent).toContain('Grundlage');
  expect(container.querySelector('[aria-label="Vorgeschlagene Phasen"]').textContent).toContain('Mehr Schwellenzeit.');
  expect(container.querySelector('.phase-proposal').textContent).toContain('6 h Belastung → 5 h Entlastung');
  expect(container.querySelector('.phase-proposal p').textContent).toContain('2026-W39');
  expect(container.querySelector('.phase-proposal').textContent).toContain('Nebenschwerpunkt · Laufen');
  expect(container.querySelector('.phase-proposal').textContent).toContain('Erholung nach dem Rennen');
  responses['POST /api/coach/proposals/p2/confirm'] = () => { server.overview.proposals = []; return ok({})(); };
  await click(button('Phasen übernehmen'));
  expect(writes('/api/coach/proposals/p2/confirm')[0].body).toEqual({ confirm: true });
  expect(container.querySelector('.phase-proposal')).toBeNull();
  expect(writes('/api/coach/plan/adapt')).toHaveLength(0);
});

test('returning after approval in Claude refreshes phases and ends polling even if the proposal is already gone', async () => {
  const phase = { id: 'phase1', typeName: 'Grundlage', blockType: 'grundlage', weeks: 4, startDate: '2026-09-21', endDate: '2026-10-18' };
  responses['GET /api/coach/plan/weeks'] = ok({ ...overview(), phases: [phase] });
  await render({ initialTab: 'plan' });
  await click(container.querySelector('.plan-phases button'));
  await click(button('Phase mit Claude ändern'));
  await act(async () => Simulate.click(container.querySelector('.claude-prompt a')));
  server.plan = { ...server.plan, revision: server.plan.revision + 1 };
  responses['GET /api/coach/plan/weeks'] = ok({ ...overview(), phases: [{ ...phase, typeName: 'Schwelle', blockType: 'schwelle' }] });
  await act(async () => window.dispatchEvent(new Event('focus')));
  expect(container.querySelector('.coach-handoff')).toBeNull();
  expect(container.querySelector('.plan-phase-detail').textContent).toContain('Schwelle');
  const count = requests.length;
  await tick(11000);
  expect(requests).toHaveLength(count);
});

test('focus finds external proposals, stale changes can only be discarded', async () => {
  await render({ initialTab: 'overview' });
  server.overview.proposals = [{ proposalId: 'old', summary: 'Alte Änderung', status: 'pending', weeks: [{ week: '2026-W39' }], stale: true }];
  responses['POST /api/coach/proposals/old/discard'] = () => { server.overview.proposals = []; return ok({})(); };
  await act(async () => window.dispatchEvent(new Event('focus')));
  expect(button('Übernehmen').disabled).toBe(true);
  await click(button('Verwerfen'));
  expect(writes('/api/coach/proposals/old/discard')).toHaveLength(1);
  expect(container.querySelector('.chat-change')).toBeNull();
});

test('a plan-relevant change asks to adapt the plan; handoff only records the affected areas', async () => {
  await render({ initialSection: 'availability' });
  expect(container.querySelector('[aria-label="Plan anpassen"]')).toBeNull();
  await click(button('+ Ausnahme eintragen'));
  await change(inputFor('Von'), '2026-10-05');
  await change(inputFor('Bis'), '2026-10-09');
  await change(inputFor('Notiz (optional)'), 'Dienstreise');
  await click(button('Ausnahme speichern'));
  expect(writes('/api/athlete-profile').pop().body.availability.exceptions).toEqual([
    expect.objectContaining({ from: '2026-10-05', to: '2026-10-09', kind: 'unavailable', maxMinutes: null, note: 'Dienstreise' })]);
  expect(container.textContent).toContain('05.10.–09.10.2026 · keine Zeit · Dienstreise');
  const card = () => container.querySelector('[aria-label="Plan anpassen"]');
  expect(card().textContent).toContain('Du hast deine Verfügbarkeiten geändert.');
  // A new event also lays out the phases again.
  await click(button('Events & Ziele'));
  await click(button('+ Event hinzufügen'));
  await change(inputFor('Titel'), 'Rennen');
  await change(inputFor('Datum'), '2026-12-12');
  await click(button('Event speichern'));
  expect(server.profile.goal).toEqual(expect.objectContaining({ type: 'event', name: 'Rennen', date: '2026-12-12' }));
  expect(card().textContent).toContain('deine Verfügbarkeiten und deine Events geändert. Ich prüfe die ausgearbeiteten Wochen und lege die Phasen danach neu fest.');
  await click(button('Mit Claude anpassen'));
  expect(writes('/api/coach/plan/adapt')[0].body).toEqual({ changes: ['availability', 'events'], later: true });
  expect(current()).toBe('Trainingsplan');
  expect(container.querySelector('.claude-prompt q').textContent).toContain('adapt_training_plan');
  expect(container.querySelector('.claude-prompt q').textContent).not.toContain('Dienstreise');
});

test('an external job is shown once, and can be stopped', async () => {
  server.overview.job = { id: 'adv-1', kind: 'advance', status: 'running', steps: [{ label: 'Woche 4 planen', status: 'running' }] };
  responses['POST /api/coach/plan/jobs/adv-1/stop'] = () => { server.overview.job = null; return ok({})(); };
  await render({ initialTab: 'plan' });
  expect(container.querySelectorAll('.coach-job')).toHaveLength(1);
  expect(container.textContent).toContain('Woche 4 planen');
  await click(button('Stoppen'));
  expect(writes('/api/coach/plan/jobs/adv-1/stop')).toHaveLength(1);
  expect(container.querySelector('.coach-job')).toBeNull();
  const count = requests.length;
  await tick(10000);
  expect(requests).toHaveLength(count);
});

test('progress polling ends with a fresh calendar and an actionable error instead of historical failures', async () => {
  const job = { id: 'a1', kind: 'advance', status: 'failed', error: 'Historischer Fehler' };
  server.overview.job = job;
  await render({ initialTab: 'overview' });
  expect(container.textContent).not.toContain('Historischer Fehler');
  server.overview.job = { ...job, id: 'a2', status: 'running' };
  await click(button('Aktualisieren'));
  responses['GET /api/coach/plan/advance/a2'] = () => {
    server.overview.job = { ...job, id: 'a2', error: 'Woche konnte nicht gespeichert werden' };
    return ok({ job: server.overview.job })();
  };
  await tick(3500);
  expect(container.textContent).toContain('Woche konnte nicht gespeichert werden');
  expect(changed).toHaveBeenCalled();
  expect(container.querySelector('.coach-job')).toBeNull();
});

test('later keeps a hint in the plan that starts the adaptation from there', async () => {
  await render({ initialSection: 'thresholds' });
  await change(inputFor('FTP in Watt'), '265');
  await click(button('Leistungsdaten speichern'));
  expect(server.user.ftp).toBe(265);
  await click(button('Später'));
  expect(writes('/api/coach/plan/adapt')[0].body).toEqual({ changes: ['thresholds'], later: true });
  expect(container.querySelector('[aria-label="Plan anpassen"]')).toBeNull();
  await click(button('Trainingsplan'));
  expect(container.querySelector('.plan-adapt').textContent).toContain('Deine Einstellungen haben sich geändert.');
  await click(button('Plan anpassen'));
  expect(writes('/api/coach/plan/adapt')).toHaveLength(1);
  expect(container.querySelector('.claude-prompt q').textContent).toContain('thresholds');
});

test('Coach-Verhalten reflects a popup opt-out and can re-enable it without rewriting plan settings', async () => {
  const onDailyCheckInChange = jest.fn();
  const props = { initialSection: 'behavior', onDailyCheckInChange };
  await render({ ...props, today: todayView });
  const checkbox = () => container.querySelector('.settings-section input[type="checkbox"]');
  expect(checkbox().checked).toBe(true);
  server.profile.preferences.dailyCheckIn = false;
  await render({ ...props, today: { ...todayView, dailyCheckIn: false } });
  expect(checkbox().checked).toBe(false);
  await click(checkbox());
  await click(button('Coach-Verhalten speichern'));
  expect(writes('/api/athlete-profile').map(r => r.body)).toEqual([{ preferences: { dailyCheckIn: true } }]);
  expect(writes('/api/coach/plan/settings')).toHaveLength(0);
  expect(onDailyCheckInChange).toHaveBeenCalledWith(true);
});

test('without a plan, changes are saved without asking and the plan section creates one', async () => {
  server.plan = { revision: 0, blocks: [], weeks: {} };
  server.settings = null;
  server.profile.onboarding = { completed: [] };
  await render({ initialSection: 'training' });
  await click(button('Laufen'));
  await click(button('Sportarten speichern'));
  expect(server.profile.goal.sports).toEqual(['ride', 'run']);
  expect(container.querySelector('[aria-label="Plan anpassen"]')).toBeNull();
  await click(button('Coach-Verhalten'));
  expect(container.textContent).toContain('Das legst du fest, sobald dein Plan steht.');
  await click(button('Trainingsplan'));
  expect(current()).toBe('Trainingsplan');
  await click(button('Profil & Planoptionen'));
  await click(container.querySelector('.settings-nav button:last-child'));
  await click(button('Plan erstellen'));
  expect(container.querySelector('[role="dialog"][aria-label="Plan bauen"]')).not.toBeNull();
});

test('a new plan ends the running one and the onboarding starts again at the period', async () => {
  const busyChanges = jest.fn();
  await render({ initialSection: 'plan', onBusyChange: busyChanges });
  await click(button('Plan neu erstellen'));
  expect(container.querySelector('[aria-label="Plan neu erstellen"]').textContent).toContain('Vergangene Wochen und eigene Workouts bleiben');
  await click(button('Beenden und neu erstellen'));
  expect(writes('/api/coach/plan/reset')).toHaveLength(1);
  expect(busyChanges).toHaveBeenCalledWith('Neuer Plan wird vorbereitet …');
  expect(busyChanges).toHaveBeenLastCalledWith('');
  expect(server.profile.onboarding.completed).toEqual(['sports', 'sources', 'thresholds', 'provider', 'background', 'goal', 'planSports', 'availability']);
  expect(changed).toHaveBeenCalled();
  expect(container.querySelector('[role="dialog"][aria-label="Plan bauen"]').textContent).toContain('Zeitraum');
});

test('ending the plan from the settings keeps the past and the overview invites to build the next one', async () => {
  await render({ initialSection: 'plan' });
  await click(button('Plan beenden'));
  await click([...container.querySelectorAll('[aria-label="Plan beenden"] button')].find(b => b.textContent === 'Plan beenden'));
  expect(container.querySelector('[role="status"]').textContent).toContain('Plan beendet.');
  await click(button('Übersicht'));
  expect(container.querySelector('[aria-label="Plan bauen"]').textContent).toContain('Lass uns deinen Plan bauen');
  expect(button('Coach fragen')).toBeUndefined();
  // The next onboarding starts at the period; everything else stays filled in.
  expect(server.profile.onboarding.completed).not.toContain('period');
  await click(button('Weitermachen'));
  expect(container.querySelector('[role="dialog"][aria-label="Plan bauen"]').textContent).toContain('Zeitraum');
});

test('leaving the settings without an answer keeps the question for the plan', async () => {
  await render({ initialSection: 'training' });
  await click(button('Laufen'));
  await click(button('Sportarten speichern'));
  expect(container.querySelector('[aria-label="Plan anpassen"]')).not.toBeNull();
  await click(button('Trainingsplan'));
  expect(container.querySelector('.plan-adapt')).not.toBeNull();
  await click(button('Profil & Planoptionen'));
  expect(container.querySelector('[aria-label="Plan anpassen"]').textContent).toContain('die Sportarten im Plan geändert');
  await click(button('Trainingsplan'));
  await click(button('Plan anpassen'));
  expect(writes('/api/coach/plan/adapt')[0].body).toEqual({ changes: ['sports'], later: true });
  await click(button('Profil & Planoptionen'));
  expect(container.querySelector('[aria-label="Plan anpassen"]')).toBeNull();
});

test('a check-in opens the plan handoff without putting personal data into a URL', async () => {
  await render({ initialTab: 'overview', adjustVersion: 1 });
  const href = container.querySelector('.claude-prompt a').href;
  expect(href).toContain('get_today');
  expect(href).toContain('propose_plan_change');
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

test('connection settings live outside the coach', async () => {
  server.provider.configured = false;
  const onOpenRemote = jest.fn();
  await render({ initialTab: 'overview', adjustVersion: 1, onOpenRemote });
  await click(button('Claude verbinden'));
  expect(onOpenRemote).toHaveBeenCalled();
  expect(container.querySelector('.claude-prompt')).toBeNull();
});

test('failed plan creation can be resumed from Claude', async () => {
  server.overview.job = { id: 'j1', status: 'failed', kind: 'create', error: 'Unterbrochen' };
  await render({ initialTab: 'overview' });
  expect(container.querySelector('[role="alert"]').textContent).toContain('Unterbrochen');
  await click(button('Planung fortsetzen'));
  expect(container.querySelector('.claude-prompt q').textContent).toContain('create_training_plan');
  expect(writes('/api/coach/plan/create')).toHaveLength(0);
});

test.each([true, false])('moving a workout uses the calendar only with write access (%s)', async allowWrite => {
  const workout = { id: 'w1', name: 'Radrunde', date: '2026-09-24', sport: 'ride', steps: [] };
  const session = { id: workout.id, day: 'thu', template: 'bike_z2', rendered: { ...workout, durationMin: 60, workout } };
  const weeks = overview();
  weeks.weeks[0].plan.sessions = [session];
  responses['GET /api/coach/plan/weeks'] = ok(weeks);
  server.provider.claude.allowWrite = allowWrite;
  await render({ initialTab: 'plan', workouts: [workout] });
  await click(container.querySelector('.plan-session'));
  await change(container.querySelector('[aria-label="Neuer Tag"]'), 'wed');
  await click(button('Verschieben'));
  const prompt = container.querySelector('.claude-prompt q').textContent;
  expect(prompt).toContain('w1');
  if (!allowWrite) {
    expect(prompt).toContain('propose_plan_change');
    expect(prompt).not.toContain('athleteRequested');
    return;
  }
  expect(prompt).toContain('2026-09-23');
  expect(prompt).toContain('update_planned_workout');
  expect(prompt).not.toContain('athleteRequested');
  expect(prompt).not.toContain('propose_plan_change');
  await act(async () => Simulate.click(container.querySelector('.claude-prompt a')));
  const moved = { ...session, day: 'wed', rendered: { ...session.rendered, date: '2026-09-23' } };
  server.plan = { ...server.plan, weeks: { '2026-W39': { sessions: [moved] } } };
  await tick(11000);
  expect(container.querySelector('.coach-handoff')).toBeNull();
  expect(changed).toHaveBeenCalledTimes(1);
});

test('a workout changed in the editor or calendar shows up in the plan', async () => {
  const before = [{ id: 'w1', name: 'VO2-Intervalle Rad 5×4 min', date: '2026-09-22', sport: 'ride', steps: [] }];
  await render({ initialTab: 'plan', workouts: before });
  const loads = () => requests.filter(r => r.path === '/api/coach/plan/weeks').length;
  const first = loads();
  await render({ initialTab: 'plan', workouts: [{ ...before[0], name: 'VO2-Mikrointervalle Rad 2×10×30/15' }] });
  expect(loads()).toBe(first + 1);
});

test('one weekly assignment tracks Claude, previews changes and new sessions, and waits for approval', async () => {
  const week = '2026-W38';
  server.plan = { ...activePlan, weeks: { [week]: { sessions: [] } } };
  server.overview.reviewOpen = true;
  await render({ initialTab: 'overview' });
  await click(button('Woche mit Claude planen'));
  const prompt = container.querySelector('.coach-handoff q').textContent;
  expect(prompt).toContain('plan_training_week (confirm=true, week="2026-W38")');
  expect(prompt).toContain('Bestätige nichts');
  expect(prompt).not.toContain('advance_training_plan');
  await act(async () => Simulate.click(container.querySelector('.claude-prompt a')));
  const steps = [{ id: 'review', label: 'Training und Zielstand auswerten', status: 'done' },
    { id: 'check', label: '2026-W39 überprüfen', status: 'running' }];
  const job = { kind: 'weekly', id: 'wi-1', status: 'running', steps, claude: { status: 'waiting' } };
  server.overview.job = job;
  await tick(10000);
  expect(container.querySelector('.coach-handoff')).toBeNull();
  expect(container.querySelector('.weekly-progress').textContent).toContain('Wartet auf Claude');
  expect(container.querySelector('.weekly-progress q').textContent).toContain('wi-1');
  expect(button('Stoppen')).toBeTruthy();
  const summary = { reviewWeek: week, checkedWeek: '2026-W39', changedWeeks: [], newWeeks: ['2026-W41'],
    status: 'pending', reason: 'Gleicher Umfang passt.', proposalId: 'w1' };
  server.overview.reviewOpen = false;
  server.overview.weeklyPlan = summary;
  server.overview.job = { ...job, status: 'done' };
  server.overview.proposals = [{ proposalId: 'w1', summary: 'Wochenplanung', status: 'pending', newGroupIds: ['g1'],
    weeks: [{ week: '2026-W41', before: null, after: { focus: 'Grundlage', calculatedHours: 3, sessions: [
      { id: 's1', day: 'tue', rendered: { name: 'Rolle', durationMin: 60 } }],
      fixedSessions: [{ id: 'g1', day: 'wed', durationMin: 120 }] } }] }];
  responses['GET /api/coach/plan/weekly/wi-1'] = ok({ job: server.overview.job });
  await tick(3500);
  expect(container.querySelector('.weekly-planning').textContent).toContain('Gleicher Umfang passt.');
  expect(container.querySelector('.coach-proposals').textContent).toContain('KW 41 · Neu · 3 h');
  expect(container.querySelector('.coach-proposals').textContent).toContain('Gruppentraining · neu');
  expect(button('Woche mit Claude planen')).toBeUndefined();
  expect(requests.every(r => r.method === 'GET')).toBe(true);
  responses['POST /api/coach/proposals/w1/confirm'] = () => {
    server.overview.proposals = [];
    server.overview.weeklyPlan = { ...summary, status: 'confirmed' };
    return ok({})();
  };
  await click(button('Übernehmen'));
  expect(writes('/api/coach/proposals/w1/confirm')[0].body).toEqual({ confirm: true });
  expect(container.querySelector('.weekly-planning').textContent).toContain('Übernommen');
});

test('the weekly action respects the manual horizon and offers recovery after interruption', async () => {
  server.plan = { ...activePlan, settings: { ...activePlan.settings, replanMode: 'manual' }, weeks: { '2026-W38': {} } };
  server.overview.job = { id: 'wi-1', kind: 'weekly', status: 'failed', error: 'Zeit abgelaufen' };
  await render({ initialTab: 'overview' });
  expect(container.querySelector('.weekly-planning').textContent).toContain('manuellen Modus');
  await click(button('Wochenplanung fortsetzen'));
  expect(container.querySelector('.coach-handoff q').textContent).toContain('plan_training_week');
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

test('weekly review shows interval evidence, saves corrections and edits the local Markdown with its revision', async () => {
  const session = { id: 'key1', name: 'Schwelle 3×8', keyType: 'Schwelle', status: 'matched', feedback: {},
    date: '2026-09-16', originalDate: '2026-09-16', minutes: 46, actualMinutes: 45, activityId: 'act', sport: 'ride',
    execution: { method: 'laps', planned: 3, inTarget: 1, assessed: 2, intervals: [
      { number: 1, duration: { type: 'time', value: 480 }, actualSeconds: 477, target: { type: 'power', low: 250, high: 265 },
        actual: 254, result: 'in', hrAvg: 164, inZonePct: 84, coveragePct: 98 }] } };
  const week = { week: '2026-W38', start: '2026-09-14', end: '2026-09-20', today: '2026-09-23', revision: 'r1',
    recordedMinutes: 45, plannedMinutes: 46, originalMinutes: 60, counts: { matched: 1 },
    sessions: [session], history: [], activities: [{ id: 'act', sport: 'ride', date: session.date, minutes: 45, assigned: true }],
    prompt: 'Wochenreview für 2026-W38' };
  responses['GET /api/coach/weekly-review'] = ok(week);
  responses['PUT /api/coach/session-feedback'] = ok({ saved: true });
  await render({ initialTab: 'review' });
  expect(container.querySelector('.review-execution').textContent).toContain('1 von 2 bewertbaren Intervallen im Ziel');
  expect(container.querySelector('.review-scroll').textContent).toContain('250–265 W');
  expect(container.querySelector('.review-scroll').textContent).toContain('84 %');
  expect(container.querySelector('.review-start .claude-prompt a').href).toContain('2026-W38');
  expect(container.querySelector('.review-task').textContent).toContain('Sonntag um 20 Uhr');
  expect(container.querySelector('.review-task').textContent).toContain('Bestätige nichts');
  const recurring = container.querySelector('.review-task q').textContent;
  expect(recurring).toContain('plan_training_week (confirm=true)');
  expect(recurring).toContain('Europe/Berlin');
  expect(recurring).not.toContain(week.week);
  await change(container.querySelector('.review-edit select'), 'missed');
  await submit(container.querySelector('.review-edit form'));
  expect(writes('/api/coach/session-feedback')[0].body).toMatchObject({ week: '2026-W38', workoutId: 'key1', status: 'missed', activityId: null });
  responses['GET /api/coach/weekly-review'] = ok({ ...week, stale: true, report: { summary: 'Solide Woche', keySessions: [
    { workoutId: 'key1', assessment: 'Drittes Intervall offen.' }], strategy: { direction: 'halten', nextWeek: 'Umfang halten.', nextBlock: 'Fokus Schwelle', followUp: 'Zielzeit vergleichen.' } } });
  await click(button('Aktualisieren'));
  expect(container.textContent).toContain('Drittes Intervall offen.');
  expect(container.textContent).toContain('Fokus Schwelle');
  expect(container.textContent).toContain('Zielzeit vergleichen.');
  expect(container.textContent).toContain('Daten geändert');
  responses['GET /api/coach/memory'] = ok({ revision: 'r2', markdown: '# Gedächtnis' });
  responses['PUT /api/coach/memory'] = ok({ revision: 'r3', markdown: '# Meine Notizen' });
  await click(button('Gedächtnis'));
  await click(button('+ Stärke'));
  expect(container.querySelector('.review-memory textarea').value).toContain('[Stärke]');
  await change(container.querySelector('.review-memory textarea'), '# Meine Notizen');
  await click(button('Übersicht'));
  await click(button('Gedächtnis'));
  expect(container.querySelector('.review-memory textarea').value).toBe('# Meine Notizen');
  await click(button('Gedächtnis speichern'));
  expect(writes('/api/coach/memory')[0].body).toEqual({ revision: 'r2', markdown: '# Meine Notizen' });
  expect(container.textContent).toContain('Lokal gespeichert');
});
