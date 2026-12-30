import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import Home from './Home';
import RaceGoal, { daysUntil, raceWeeks } from './RaceGoal';
import { powerStep } from './workoutModel';

jest.mock('./BestEfforts', () => () => null);

let container, root, originalFetch, profile, appearance, sparklines, coachPlan, coachEvents, weights;
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-01-28T09:00:00'));
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.appendChild(container);
  root = createRoot(container); originalFetch = global.fetch;
  profile = { source: 'athlete', goal: { type: 'endurance', name: '', date: null, target: null } };
  appearance = { background: 'default', backgroundImage: null, raceGoalImage: null };
  sparklines = {};
  weights = { linked: false, measurements: [] };
  coachPlan = null; coachEvents = null;
  global.fetch = jest.fn(async (url, options = {}) => {
    if (url === 'http://api/api/athlete-profile') return { ok: true, json: async () => profile };
    if (url === 'http://api/api/appearance') return { ok: true, json: async () => appearance };
    if (url === 'http://api/api/scale/weight') return { ok: true, json: async () => weights };
    if (url === 'http://api/api/appearance/race-goal/image' && options.method === 'DELETE') return { ok: true, json: async () => ({ ...appearance, raceGoalImage: null }) };
    if (url.startsWith('http://api/api/activities/sparklines?ids=')) return { ok: true, json: async () => sparklines };
    if (url.startsWith('http://api/api/coach/plan/weeks?')) return coachPlan ? { ok: true, json: async () => coachPlan } : { ok: false, json: async () => ({}) };
    if (url === 'http://api/api/coach/events') return coachEvents ? { ok: true, json: async () => ({ source: 'athlete', events: coachEvents }) } : { ok: false, json: async () => ({}) };
    throw new Error(`Unexpected request ${url}`);
  });
});
afterEach(() => {
  act(() => root.unmount()); container.remove(); global.fetch = originalFetch;
  delete global.IS_REACT_ACT_ENVIRONMENT; jest.useRealTimers();
});
const button = text => [...container.querySelectorAll('button')].find(b => b.textContent === text);

test('counts whole calendar days to the race', () => {
  expect(daysUntil('2026-03-01', '2026-01-28')).toBe(32);
  expect(daysUntil('2026-03-29', '2026-03-28')).toBe(1);
  expect(daysUntil('2026-01-28', '2026-01-28')).toBe(0);
});

test('shows the race goal from the athlete profile with a countdown and opens the profile to edit it', async () => {
  profile.goal = { type: 'cycling_event', name: 'Ötztaler Radmarathon', date: '2026-03-01', target: 'unter 10 Stunden' };
  const onEdit = jest.fn();
  await act(async () => root.render(<RaceGoal apiBase="http://api" onEdit={onEdit} />));
  expect(container.querySelector('h3').textContent).toBe('Ötztaler Radmarathon');
  expect(container.querySelector('.race-goal-count').textContent).toBe('32Tage bis zum Start · gut 4 Wochen');
  expect(container.textContent).toContain('Sonntag, 1. März 2026');
  expect(container.textContent).toContain('Radsport-Event');
  expect(container.textContent).not.toContain('unter 10 Stunden');
  act(() => button('Bearbeiten').click());
  expect(onEdit).toHaveBeenCalledTimes(1);
});

test('without a race goal it invites the athlete to add one', async () => {
  const onEdit = jest.fn();
  await act(async () => root.render(<RaceGoal apiBase="http://api" onEdit={onEdit} />));
  expect(button('Bearbeiten')).toBeUndefined();
  act(() => button('Wettkampfziel eintragen').click());
  expect(onEdit).toHaveBeenCalledTimes(1);
});

test('reports a failed profile request instead of an empty goal', async () => {
  global.fetch = jest.fn(async () => ({ ok: false, json: async () => ({ error: 'Server nicht erreichbar.' }) }));
  await act(async () => root.render(<RaceGoal apiBase="http://api" onEdit={() => {}} />));
  expect(container.querySelector('[role="alert"]').textContent).toBe('Server nicht erreichbar.');
  expect(button('Wettkampfziel eintragen')).toBeUndefined();
});

test('the start page leads with today and the week, and shows the race goal instead of heart-rate zones', async () => {
  const activities = [
    { id: 'a1', sport: 'run', title: 'Erholungslauf', date: '2026-01-26T07:00:00', duration: 46, distance: 8.2, calories: 620, hrAvg: 132 },
    { id: 'a2', sport: 'ride', title: 'Grundlage mit Sprints', date: '2026-01-27T17:00:00', duration: 125, distance: 62.4, calories: 1450, power: 196 },
    { id: 'old', sport: 'ride', title: 'Letzte Woche', date: '2026-01-20T17:00:00', duration: 60, distance: 30, calories: 700 },
  ];
  const threshold = { id: 'p1', version: 1, sport: 'ride', name: 'Schwelle 3 × 12 min', date: '2026-01-28', notes: 'Gleichmäßig an der Schwelle fahren.', steps: [powerStep('warmup', 600, 150), powerStep('interval', 720, 260), powerStep('cooldown', 480, 120)] };
  const easyRun = { id: 'p2', version: 1, sport: 'run', name: 'Lockerer Dauerlauf', date: '2026-01-29', steps: [powerStep('active', 2700, 0)].map(step => ({ ...step, target: { type: 'none' } })) };
  const onOpenWorkout = jest.fn(); const onOpenActivity = jest.fn();
  const today = { date: '2026-01-28', checkIn: null, dailyCheckIn: false, sessions: [{ id: 'p1', source: 'coach' }] };
  await act(async () => root.render(<Home apiBase="http://api" activities={activities} plannedWorkouts={[threshold, easyRun]} onOpenWorkout={onOpenWorkout} onOpenActivity={onOpenActivity}
    onEditGoal={() => {}} onReloadWorkouts={() => {}} today={today} user={{ name: 'Nora Berger' }} />));

  expect(container.querySelector('h1').textContent).toBe('Mittwoch, 28. Januar');
  // 2:51 h done, plus 30 min today and 45 min tomorrow still planned.
  expect(container.querySelector('.home-intro p').textContent).toBe('KW 5, Tag 3 von 7. Heute steht Schwelle 3 × 12 min auf dem Plan. Diese Woche hast du 2:51 h absolviert von geplanten 4:06 h.');
  expect(container.querySelector('.home-kennzahlen').textContent).toBe('Trainingszeit2:51 hvon 4:06 h geplantDistanz70,6 kmdiese WocheEinheiten2 von 4Laufen 0:46 h, Radfahren 2:05 hKalorien2.070 kcaldiese Woche');
  expect(container.querySelector('.today-plan h3').textContent).toBe('Schwelle 3 × 12 min');
  expect(container.querySelectorAll('.today-plan .today-profile-bars i')).toHaveLength(3);
  expect(container.querySelector('.today-plan-notes').textContent).toBe('Gleichmäßig an der Schwelle fahren.');
  expect(container.querySelector('.today-plan-ai').textContent).toBe('KI');
  expect(container.querySelector('.today-plan dl').textContent).toContain('Datum28. Jan. 2026');
  // The week as tiles: Monday and Tuesday done, today and tomorrow planned, the rest free.
  const tiles = [...container.querySelectorAll('.home-day-tile')];
  expect(tiles.map(tile => tile.className.replace('home-day-tile ', ''))).toEqual(['done', 'done', 'planned', 'planned', 'free', 'free', 'free']);
  expect(container.querySelector('.home-day.today .home-day-name').textContent).toBe('Heute');
  expect(tiles[3].getAttribute('aria-label')).toBe('Donnerstag: Lockerer Dauerlauf (geplant)');
  act(() => tiles[0].click());
  expect(onOpenActivity).toHaveBeenCalledWith(activities[0]);
  act(() => tiles[5].click());
  expect(onOpenWorkout).toHaveBeenCalledWith({ date: '2026-01-31' });
  expect(container.textContent).not.toContain('Herzfrequenz-Zonen');
  expect(container.querySelector('#race-goal-title').textContent).toBe('Wettkampfziel');
  expect(container.textContent).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);

  act(() => button('Workout öffnen').click());
  expect(onOpenWorkout).toHaveBeenCalledWith(threshold);
});

test('without the coach there are no plan sections', async () => {
  await act(async () => root.render(<Home apiBase="http://api" activities={[]} plannedWorkouts={[]} onOpenWorkout={() => {}} onOpenActivity={() => {}} onEditGoal={() => {}} onReloadWorkouts={() => {}} />));
  expect(container.querySelector('#home-events')).toBeNull();
  expect(container.querySelector('#home-phase')).toBeNull();
  expect(container.querySelector('#home-schedule')).toBeNull();
});

test('events count the weeks left, and the plan shows its phase, the week focus and the schedule', async () => {
  coachEvents = [
    { id: 'e1', title: 'northcape4000', sport: 'ride', subtype: 'ultra', priority: 'A', startDate: '2026-11-04', endDate: '2026-11-18', distanceKm: 4000, targetSeconds: null, elevationM: null },
    { id: 'e2', title: 'Testrennen', sport: 'run', subtype: null, priority: 'B', startDate: '2026-02-05', endDate: '2026-02-05', distanceKm: null, targetSeconds: null, elevationM: null },
    { id: 'old', title: 'Vorbei', sport: 'run', priority: 'C', startDate: '2025-12-01', endDate: '2025-12-01' },
  ];
  coachPlan = {
    frame: { endDate: '2026-11-22' }, settings: { startDate: '2026-01-19', endDate: '2026-11-22' },
    phases: [{ id: 'b1', blockType: 'grundlage', typeName: 'Base', startDate: '2026-01-19', endDate: '2026-03-15', weeks: 8, purpose: 'Aerobe Grundlage.' },
      { id: 'b2', blockType: 'aufbau', typeName: 'Build', startDate: '2026-03-16', endDate: '2026-11-22', weeks: 36 }],
    events: [coachEvents[0]],
    weeks: Array.from({ length: 44 }, (_, i) => ({ number: i + 1, state: i < 1 ? 'past' : i === 1 ? 'current' : 'future', startDate: new Date(Date.UTC(2026, 0, 19 + i * 7)).toISOString().slice(0, 10),
      phaseName: i < 8 ? 'Base' : 'Build', deload: false, targetHours: 6, focus: 'Umriss', plan: i === 1 ? { focus: 'Ruhige Bike-Ausdauer für einen kontrollierten Einstieg.', targetHours: 6.5 } : null })),
  };
  const onEditGoal = jest.fn(); const onOpenCoach = jest.fn();
  await renderHome({ onEditGoal, onOpenCoach });

  const events = [...container.querySelectorAll('.home-events li')];
  expect(events).toHaveLength(2);
  expect(events[0].textContent).toBe('BTestrennenLaufen 05.02.20268Tage übrig');
  expect(events[1].textContent).toBe('Anorthcape4000Rad 04.11.–18.11.202640Wochen übrig');
  act(() => button('Bearbeiten').click());
  expect(onEditGoal).toHaveBeenCalledTimes(1);

  expect(container.querySelectorAll('.home-phase-bar i')).toHaveLength(2);
  expect(container.querySelector('.home-phase-status').textContent).toBe('BaseWoche 2/44');
  expect(container.querySelector('.home-focus p').textContent).toBe('Ruhige Bike-Ausdauer für einen kontrollierten Einstieg.');
  expect(container.querySelector('.home-focus-facts').textContent).toBe('Belastungswoche · Wochenziel 6,5 h');

  const schedule = [...container.querySelectorAll('.home-schedule li')];
  expect(schedule.map(item => item.querySelector('strong').textContent)).toEqual(['Plan startet', 'northcape4000', 'Plan endet']);
  expect(schedule[0].className).toBe('reached');
  expect(schedule[1].textContent).toContain('Ultra');
  act(() => button('Plan im Coach').click());
  expect(onOpenCoach).toHaveBeenCalledTimes(1);
});

test('without AI features the events stay, the plan and the hint for a hard session go', async () => {
  coachEvents = [{ id: 'e1', title: 'Testrennen', sport: 'run', subtype: null, priority: 'B', startDate: '2026-02-05', endDate: '2026-02-05', distanceKm: null, targetSeconds: null, elevationM: null }];
  coachPlan = { frame: null, settings: null, phases: [], events: [], weeks: [] };
  const props = { whoopDays: { '2026-01-28': { readiness: 25, band: 'red', confidence: 'reliable' } },
    plannedWorkouts: [{ id: 'w', name: 'Intervalle', sport: 'ride', date: '2026-01-28', steps: [powerStep('interval', 300, 300)] }] };
  await renderHome(props);
  expect(container.querySelector('.recovery-hint')).not.toBeNull();
  expect(container.querySelector('#home-phase')).not.toBeNull();
  await renderHome({ ...props, ai: false });
  expect(container.querySelector('.recovery-hint')).toBeNull();
  expect(container.querySelector('#home-phase')).toBeNull();
  expect(container.querySelectorAll('.home-events li')).toHaveLength(1);
  expect(button('Workout öffnen')).toBeDefined();
});

test('without a plan the training phase invites to create one', async () => {
  coachPlan = { frame: null, settings: null, phases: [], events: [], weeks: [] };
  coachEvents = [];
  const onOpenCoach = jest.fn();
  await renderHome({ onOpenCoach });
  expect(container.querySelector('#home-schedule')).toBeNull();
  expect(container.querySelector('.home-events-empty')).not.toBeNull();
  act(() => button('Plan erstellen').click());
  expect(onOpenCoach).toHaveBeenCalledTimes(1);
});

const renderHome = (props = {}) => act(async () => root.render(<Home apiBase="http://api" activities={[]} plannedWorkouts={[]} onOpenWorkout={() => {}}
  onOpenActivity={() => {}} onEditGoal={() => {}} onReloadWorkouts={() => {}} {...props} />));

test('weight follows recovery, shows both readings of the first day and opens the scale', async () => {
  weights = { linked: true, measurements: [
    { at: '2026-01-28T07:05:47', weight: 72.1 }, { at: '2026-01-28T07:06:22', weight: 72.1 },
  ] };
  const onOpenScale = jest.fn();
  await renderHome({ whoopDays: { '2026-01-28': { source: 'noop' } }, onOpenScale });
  const card = container.querySelector('.recovery-tile').nextElementSibling;
  expect(card.querySelector('h2').textContent).toBe('Gewicht');
  expect(card.querySelector('time').textContent).toBe('Heute, 07:06 Uhr');
  expect(card.querySelector('.weight-change').textContent).toBe('0,0 kgseit 07:05 Uhr');
  expect(card.querySelector('polyline').getAttribute('points')).toBe('0,50 300,50');
  expect(card.querySelector('.weight-note').textContent).toBe('Tagesverlauf · 2 Messungen');
  expect(card.querySelector('.analysis-toggle')).toBeNull();
  const plot = card.querySelector('[role="slider"]');
  act(() => plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
  expect(plot.getAttribute('aria-valuetext')).toBe('Heute, 07:05 Uhr, 72,1 kg');
  act(() => button('Waage').click());
  expect(onOpenScale).toHaveBeenCalledTimes(1);
});

test('weight compares the last reading per local day across the chosen calendar range', async () => {
  weights = { linked: false, measurements: [
    { at: '2025-11-25T09:30:00', weight: 74.4 }, { at: '2026-01-01T08:20:00', weight: 74 },
    { at: '2026-01-22T06:30:00', weight: 72 }, { at: '2026-01-22T22:30:00', weight: 72.2 },
    { at: '2026-01-28T09:00:00', weight: 72.5 },
  ] };
  await renderHome();
  const card = container.querySelector('.weight-tile');
  expect(button('30 Tage').getAttribute('aria-pressed')).toBe('true');
  expect(card.querySelector('.weight-note').textContent).toContain('3 Messtage');
  expect(card.querySelector('.weight-change b').textContent).toBe('-1,5 kg');
  act(() => button('7 Tage').click());
  expect(card.querySelector('.weight-change b').textContent).toBe('+0,3 kg');
  expect(card.querySelector('[role="slider"]').getAttribute('aria-valuemax')).toBe('2');
  act(() => button('90 Tage').click());
  expect(card.querySelector('.weight-change b').textContent).toBe('-1,9 kg');
  expect(card.querySelector('.weight-note').textContent).toContain('4 Messtage');
});

test('weight stays hidden without a link or history and refreshes after pairing and a first reading', async () => {
  await renderHome();
  expect(container.querySelector('.weight-tile')).toBeNull();
  weights = { linked: true, measurements: [] };
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(container.querySelector('.weight-tile').textContent).toContain('Deine erste Messung');
  weights = { linked: true, measurements: [{ at: '2026-01-28T07:15:00', weight: 72.5 }] };
  await act(async () => { jest.advanceTimersByTime(30000); });
  expect(container.querySelector('.weight-figures strong').textContent).toBe('72,5 kg');
  expect(container.querySelector('.weight-plot')).toBeNull();
});

test('a day without plans or sessions is shown as a rest day', async () => {
  await renderHome();
  expect(container.querySelector('.home-intro p').textContent).toBe('KW 5, Tag 3 von 7. Heute ist Ruhetag. Diese Woche hast du 0:00 h absolviert.');
  expect(container.querySelector('.home-rest h3').textContent).toBe('Ruhetag');
  expect(container.querySelector('.home-backdrop .home-landscape')).not.toBeNull();
});

test('uses the uploaded background photo, or none when it is switched off', async () => {
  appearance = { background: 'custom', backgroundImage: '/api/appearance/background/image?v=7', raceGoalImage: null };
  await renderHome();
  expect(container.querySelector('.home-backdrop.photo img').getAttribute('src')).toBe('http://api/api/appearance/background/image?v=7');
  act(() => root.unmount()); root = createRoot(container);
  appearance = { background: 'none', backgroundImage: '/api/appearance/background/image?v=7', raceGoalImage: null };
  await renderHome();
  expect(container.querySelector('.home-backdrop')).toBeNull();
});

test('recent activities show a heart-rate outline and the first line of the note', async () => {
  sparklines = { a1: [118, 131, 126, 140] };
  const activities = [{ id: 'a1', sport: 'ride', title: 'Grundlage', date: '2026-01-26T07:00:00', duration: 59, distance: 29.2, hrAvg: 127, power: 213, notes: 'Locker im Bereich.\nZweite Zeile' },
    { id: 'a2', sport: 'run', title: 'Ohne Puls', date: '2026-01-24T07:00:00', duration: 135, distance: 19.5 }];
  await renderHome({ activities });
  const rows = container.querySelectorAll('.home-table-row');
  expect(global.fetch).toHaveBeenCalledWith('http://api/api/activities/sparklines?ids=a1%2Ca2');
  expect(rows[0].querySelectorAll('polyline')).toHaveLength(1);
  expect(rows[0].querySelector('.home-table-note').textContent).toBe('Locker im Bereich.');
  expect(rows[1].querySelector('polyline')).toBeNull();
  expect(rows[1].textContent).toContain('—');
  expect(rows[1].querySelector('.home-table-title .sport-mark').textContent).toBe('Laufen');
});

test('the race timeline has one tick per calendar week and labels a few month starts', () => {
  const { weeks, labels } = raceWeeks('2027-08-02', '2026-09-24');
  expect(weeks).toHaveLength(46);
  expect(labels.map(label => label.text)).toEqual(['Okt', 'Jan', 'Apr', 'Jul']);
  expect(raceWeeks('2026-09-25', '2026-09-24')).toBeNull();
});

test('the race goal shows its photo and can remove it', async () => {
  profile.goal = { type: 'cycling_event', name: 'NorthCape 4000', date: '2026-08-02', target: null };
  await act(async () => root.render(<RaceGoal apiBase="http://api" onEdit={() => {}} photo="http://api/api/appearance/race-goal/image?v=3" />));
  expect(container.querySelector('.race-goal-photo img').getAttribute('src')).toBe('http://api/api/appearance/race-goal/image?v=3');
  expect(container.querySelectorAll('.race-goal-ticks i').length).toBeGreaterThan(20);
  await act(async () => container.querySelector('[aria-label="Zielfoto entfernen"]').click());
  expect(global.fetch).toHaveBeenCalledWith('http://api/api/appearance/race-goal/image', { method: 'DELETE' });
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

describe('WHOOP recovery', () => {
  const threshold = { id: 'p1', version: 1, sport: 'ride', name: 'Schwelle 3 × 12 min', date: '2026-01-28', steps: [powerStep('warmup', 600, 150), powerStep('interval', 720, 260), powerStep('cooldown', 480, 120)] };
  const tomorrowHard = { ...threshold, id: 'p3', name: 'VO2max', date: '2026-01-29' };
  const easy = { id: 'p2', version: 1, sport: 'run', name: 'Locker', date: '2026-01-28', steps: [powerStep('active', 2700, 0)].map(step => ({ ...step, target: { type: 'none' } })) };
  const base = { mean: 60, low: 54, high: 66, spread: 5, nights: 6 };
  const night = extra => ({ date: '2026-01-28', readiness: 72, band: 'green', confidence: 'provisional', nights: 7, hrv: 66, hrvBaseline: base, rhr: 48.4,
    sleep: { minutes: 452 }, sleepDebtMinutes: 15, ...extra });
  const tile = () => container.querySelector('[aria-labelledby="home-recovery"]');
  const hint = () => container.querySelector('.recovery-hint');

  test('without WHOOP data the start page has no recovery tile or hint', async () => {
    await renderHome({ plannedWorkouts: [threshold] });
    expect(tile()).toBeNull();
    expect(hint()).toBeNull();
  });

  test('the tile shows readiness, HRV against the baseline, resting HR, sleep and debt', async () => {
    const onOpenWhoop = jest.fn();
    await renderHome({ whoopDays: { '2026-01-28': night() }, plannedWorkouts: [threshold], onOpenWhoop });
    expect(tile().querySelector('svg').getAttribute('aria-label')).toBe('Readiness 72 von 100, grün');
    expect(tile().textContent).toContain('Readiness grünvorläufig · 7 Nächte');
    expect(tile().querySelector('.recovery-figures').textContent).toBe('HFV66 ms +10 %Ruhepuls48 bpmSchlaf7:32 hSchlafschuld0:15 h');
    expect(hint()).toBeNull(); // green: nothing to change
    act(() => button('WHOOP').click());
    expect(onOpenWhoop).toHaveBeenCalled();
  });

  test('while calibrating the tile shows progress instead of a number', async () => {
    await renderHome({ whoopDays: { '2026-01-28': night({ readiness: null, band: null, confidence: 'calibrating', nights: 2 }) } });
    expect(tile().querySelector('svg').getAttribute('aria-label')).toBe('Readiness wird noch kalibriert');
    expect(tile().textContent).toContain('2 von 4 Nächten');
  });

  test('a NOOP day with only steps and strain does not restart calibration', async () => {
    await renderHome({ whoopDays: { '2026-01-28': { source: 'noop', date: '2026-01-28', steps: 85, strain: { strain: 1.5 } } } });
    expect(tile().textContent).toContain('Für heute ist noch keine Nacht ausgewertet.');
    expect(tile().textContent).toContain('Daten aus NOOP');
    expect(tile().textContent).not.toContain('Kalibrierung läuft');
  });

  test('only an older night: the tile says today is not evaluated yet', async () => {
    await renderHome({ whoopDays: { '2026-01-26': night({ date: '2026-01-26' }) } });
    expect(tile().textContent).toContain('Für heute ist noch keine Nacht ausgewertet. Zuletzt: Mo., 26.1.');
  });

  test('red readiness with intervals today suggests an easy day or a swap, with links', async () => {
    const onOpenWorkout = jest.fn(); const onOpenCoach = jest.fn();
    await renderHome({ whoopDays: { '2026-01-28': night({ readiness: 28, band: 'red' }) }, plannedWorkouts: [threshold, tomorrowHard], onOpenWorkout, onOpenCoach });
    expect(hint().textContent).toContain('Heute lieber locker');
    // Thursday has intervals too, so Friday is suggested.
    expect(hint().textContent).toContain('Readiness 28 (rot). Für heute ist „Schwelle 3 × 12 min“ geplant: besser locker trainieren oder mit Freitag tauschen.');
    act(() => [...hint().querySelectorAll('button')].find(b => b.textContent === 'Workout öffnen').click());
    expect(onOpenWorkout).toHaveBeenCalledWith(threshold);
    act(() => [...hint().querySelectorAll('button')].find(b => b.textContent === 'Im Coach anpassen').click());
    expect(onOpenCoach).toHaveBeenCalled();
  });

  test('red readiness on an easy day asks to keep it easy', async () => {
    await renderHome({ whoopDays: { '2026-01-28': night({ readiness: 20, band: 'red' }) }, plannedWorkouts: [easy] });
    expect(hint().textContent).toBe('Erholung hat VorrangReadiness 20 (rot). Halte die geplante Einheit locker.');
  });

  test('HRV below the normal range only matters with a hard session planned', async () => {
    const low = night({ readiness: 50, band: 'yellow', hrv: 49 });
    await renderHome({ whoopDays: { '2026-01-28': low }, plannedWorkouts: [threshold] });
    expect(hint().textContent).toContain('HRV 49 ms, dein Normalbereich liegt bei 54–66 ms.');
    expect(hint().className).toContain('recovery-hint-yellow');
    await renderHome({ whoopDays: { '2026-01-28': low }, plannedWorkouts: [easy] });
    expect(hint()).toBeNull();
  });
});
