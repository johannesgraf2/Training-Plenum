import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import App from './App';
import { newWorkout } from './workoutModel';
import { changeField, dateInput, openOptions } from './testControls';

jest.mock('./Dashboard', () => () => null);
jest.mock('./BestEfforts', () => () => null);

let container, root, originalFetch, saved, whoopDays, activities, previews;
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-01-31T12:00:00'));
  window.localStorage.removeItem('trainhub-calendar-profiles');
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.location.hash = '';
  container = document.createElement('div'); document.body.appendChild(container);
  root = createRoot(container); originalFetch = global.fetch; saved = []; whoopDays = [];
  activities = []; previews = {};
  global.fetch = jest.fn(async (url, options = {}) => {
    const path = url.replace('http://localhost:5000', '');
    if (path === '/api/activities') return { ok: true, json: async () => activities };
    if (path.startsWith('/api/activities/previews?')) return { ok: true, json: async () => previews };
    if (path === '/api/whoop') return { ok: true, json: async () => ({ connected: true, analytics: { computedAt: 'x', latest: whoopDays[0] || null } }) };
    if (path.startsWith('/api/whoop/days?')) return { ok: true, json: async () => ({ days: whoopDays }) };
    if (path === '/api/workouts' && options.method === 'POST') {
      const workout = { ...JSON.parse(options.body), id: 'calendar-plan' };
      saved.push(workout); return { ok: true, json: async () => workout };
    }
    if (path === '/api/workouts') return { ok: true, json: async () => [...saved] };
    if (path.startsWith('/api/workouts/') && options.method === 'PUT') {
      const workout = { ...JSON.parse(options.body), id: path.split('/').pop() };
      saved = saved.map(w => w.id === workout.id ? workout : w);
      return { ok: true, json: async () => workout };
    }
    if (path.startsWith('/api/workouts/') && options.method === 'DELETE') {
      saved = saved.filter(w => w.id !== path.split('/').pop()); return { ok: true };
    }
    throw new Error(`Unexpected request ${options.method || 'GET'} ${path}`);
  });
});
afterEach(() => {
  act(() => root.unmount()); container.remove(); global.fetch = originalFetch;
  delete global.IS_REACT_ACT_ENVIRONMENT; jest.useRealTimers();
});
const button = (text, area = container) => [...area.querySelectorAll('button')].find(b => b.textContent === text);
const todayButton = () => button('Heute', container.querySelector('.calendar-toolbar'));
const day = date => container.querySelector(`.calendar-day[data-date="${date}"]`);
const click = element => act(() => element.click());
const renderCalendar = async () => { await act(async () => root.render(<App />)); await act(async () => button('Kalender').click()); };

test('recorded rides lead the day and week, with elevation only from visible recordings', async () => {
  const date = '2026-01-27';
  saved = [{ ...newWorkout(date), id: 'sprints', name: 'Grundlage mit Sprints 12×6 s' }];
  activities = [
    { id: 'next', date: '2026-02-01T10:00:00', title: 'Ausfahrt', sport: 'ride', duration: 120 },
    { id: 'b', date: '2026-01-29T11:00:00', title: 'Ausfahrt', sport: 'ride', duration: 112 + 58 / 60, distance: 48.28 },
    { id: 'a', date: date + 'T09:00:00', title: 'Morgenrunde', sport: 'ride', duration: 130, timerSeconds: 6909, distance: 47.99, hrAvg: 149 },
  ];
  previews = { a: { elevationProfile: [40, 100, 50] }, b: { curve: { key: 'hr', values: [100, 130] } } };
  await renderCalendar();
  expect(container.querySelector('.kopfleiste .calendar-toolbar h2').textContent).toBe('Januar 2026');
  const requests = global.fetch.mock.calls.filter(([url]) => url.includes('/activities/previews?'));
  expect(requests).toHaveLength(1);
  expect(new URL(requests[0][0]).searchParams.get('ids')).toBe('a,b');
  const ride = day(date).querySelector('.calendar-activity');
  expect(ride.querySelector('strong').textContent).toBe('1:55 h');
  expect(ride.textContent).toContain('47,99 km');
  expect(ride.textContent).toContain('Ø 149 bpm');
  expect(ride.querySelector('.calendar-profile path').getAttribute('d')).toMatch(/^M.*Z$/);
  expect(day('2026-01-29').querySelector('.calendar-profile')).toBeNull();
  expect(ride.nextElementSibling.textContent).toBe('Sprints · 30 min');
  expect(ride.nextElementSibling.title).toContain(saved[0].name);
  const summary = ride.closest('.calendar-week').querySelector('.calendar-summary');
  expect(summary.firstElementChild.querySelector('summary').textContent).toBe('Trainiert3:48 h96,3 km · 2 Fahrten');
  expect(summary.querySelector('.calendar-summary-planned summary').textContent).toBe('Geplant0:30 h');
});

test('the profile toggle filters cached charts and loads just the current Monday–Sunday week across months', async () => {
  activities = ['2026-01-25', '2026-01-26', '2026-02-01', '2026-02-02'].map(id =>
    ({ id, date: id + 'T09:00:00', sport: 'ride', duration: 60, hrAvg: 140 }));
  previews = Object.fromEntries(activities.map(({ id }) => [id, { elevationProfile: [40, 100, 50] }]));
  const charts = () => [...container.querySelectorAll('.calendar-profile')].map(chart => chart.closest('.calendar-day').dataset.date);
  const requests = () => global.fetch.mock.calls.filter(([url]) => url.includes('/activities/previews?'))
    .map(([url]) => new URL(url).searchParams.get('ids'));
  await renderCalendar();
  expect(container.querySelector('.calendar-profiles').nextElementSibling).toBe(button('Workout planen'));
  expect(button('Alle Wochen').getAttribute('aria-pressed')).toBe('true');
  expect(charts()).toEqual(['2026-01-25', '2026-01-26']);

  click(button('Aktuelle Woche'));
  expect(charts()).toEqual(['2026-01-26']);
  expect(day('2026-01-25').textContent).toContain('Ø 140 bpm');
  await act(async () => container.querySelector('[aria-label="Nächster Monat"]').click());
  expect(charts()).toEqual(['2026-02-01']);
  expect(requests()).toEqual(['2026-01-25,2026-01-26', '2026-02-01']);

  click(button('Aus'));
  expect(charts()).toEqual([]);
  act(() => root.unmount()); root = createRoot(container);
  await renderCalendar();
  expect(button('Aus').getAttribute('aria-pressed')).toBe('true');
  expect(charts()).toEqual([]);
  expect(requests()).toHaveLength(2);
  await act(async () => button('Alle Wochen').click());
  expect(charts()).toEqual(['2026-01-25', '2026-01-26']);
});

test('mixed activities retain their own values and an unrelated plan keeps its sport', async () => {
  const date = '2026-01-30';
  saved = [{ ...newWorkout(date), sport: 'swim', id: 'pool', name: 'Technik' }];
  activities = ['ride', 'run'].map(sport => ({ id: sport, title: sport, date: date + 'T12:00:00', sport, duration: 30 }));
  await renderCalendar();
  const cell = day(date);
  expect(cell.querySelectorAll('.calendar-activity')).toHaveLength(2);
  expect(cell.querySelector('.calendar-distance')).toBeNull();
  expect(cell.querySelector('.calendar-plan-heading').textContent).toBe('Schwimmen · Geplant');
  expect(cell.closest('.calendar-week').querySelector('.calendar-summary-trained summary').textContent).toBe('Trainiert1:00 h2 Einheiten');
});

test('a busy day keeps both recordings visible and moves extra plans into a day menu on resize', async () => {
  const original = window.ResizeObserver;
  const observers = new Map();
  window.ResizeObserver = class {
    constructor(callback) { this.callback = callback; }
    observe(node) { observers.set(node, this.callback); }
    disconnect() {}
  };
  try {
    const date = '2026-01-30';
    saved = ['Technik', 'Sprints'].map(name => ({ ...newWorkout(date), name, id: name }));
    activities = ['ride', 'run'].map(sport => ({ id: sport, title: sport, date: date + 'T12:00:00', sport, duration: 30 }));
    await renderCalendar();
    const entries = day(date).querySelector('.calendar-entries');
    const resize = height => act(() => observers.get(entries)([{ contentRect: { height } }]));
    resize(80);
    expect(entries.querySelectorAll(':scope > .calendar-activity')).toHaveLength(2);
    const more = entries.querySelector('.calendar-more');
    expect(more.textContent).toBe('+ 2 weitere');
    const menu = document.getElementById(more.getAttribute('popovertarget'));
    expect(menu.querySelectorAll('.calendar-planned-workout')).toHaveLength(2);
    expect(menu.querySelector('.calendar-planned-workout').draggable).toBe(true);
    resize(150);
    expect(entries.querySelector('.calendar-more')).toBeNull();
    expect(entries.querySelectorAll(':scope > .calendar-planned-workout')).toHaveLength(2);
  } finally {
    window.ResizeObserver = original;
  }
});

test('the month uses exactly the required week rows, including four and six week months', async () => {
  await renderCalendar();
  const select = label => container.querySelector(`[aria-label="${label} wählen"]`);
  changeField(select('Monat'), '7');
  expect(container.querySelectorAll('.calendar-week')).toHaveLength(6);
  expect(day('2026-08-31')).not.toBeNull();
  changeField(select('Jahr'), '2027');
  changeField(select('Monat'), '1');
  expect(container.querySelectorAll('.calendar-week')).toHaveLength(4);
  expect(day('2027-02-28')).not.toBeNull();
});

test('a calendar day in the next month opens the builder on that date and a saved plan appears immediately and after reload', async () => {
  await renderCalendar();
  expect(container.querySelectorAll('.calendar-add-workout')).toHaveLength(31);
  click(container.querySelector('[aria-label="Nächster Monat"]'));
  expect(container.querySelectorAll('.calendar-add-workout')).toHaveLength(28);
  click(day('2026-02-01').querySelector('.calendar-add-workout'));
  expect(dateInput(container, 'Trainingsdatum').value).toBe('01.02.2026');
  click([...container.querySelectorAll('.workout-template')].find(b => b.textContent.includes('30 min konstant')));
  await act(async () => button('Workout speichern').click());
  expect(saved[0]).toMatchObject({ date: '2026-02-01', name: '30 min konstant' });
  click(container.querySelector('[aria-label="Workout-Editor schließen"]'));
  expect(day('2026-02-01').querySelector('.calendar-planned-workout').textContent).toContain('Geplant30 min konstant30 min');
  expect(day('2026-02-02').querySelector('.calendar-planned-workout')).toBeNull();
  // A plan does not become a completed activity or change completed weekly totals.
  expect(container.textContent).toContain('Keine Aktivitäten');
  expect(container.textContent).not.toContain('00:30:00');
  act(() => root.unmount()); root = createRoot(container);
  await renderCalendar();
  click(container.querySelector('[aria-label="Nächster Monat"]'));
  expect(day('2026-02-01').querySelector('.calendar-planned-workout').textContent).toContain('30 min konstant');
});

test('existing calendar plans reopen for editing, move when their date changes and disappear after deleting', async () => {
  saved = [{ ...newWorkout('2026-01-31'), id: 'existing', name: 'Kalender-Test' }];
  await renderCalendar();
  click(day('2026-01-31').querySelector('.calendar-planned-workout'));
  expect(dateInput(container, 'Trainingsdatum').value).toBe('31.01.2026');
  changeField(dateInput(container, 'Trainingsdatum'), '02.02.2026');
  await act(async () => button('Workout speichern').click());
  click(container.querySelector('[aria-label="Workout-Editor schließen"]'));
  expect(day('2026-01-31').querySelector('.calendar-planned-workout')).toBeNull();
  click(container.querySelector('[aria-label="Nächster Monat"]'));
  click(day('2026-02-02').querySelector('.calendar-planned-workout'));
  click(button('Löschen'));
  await act(async () => button('Workout löschen').click());
  expect(day('2026-02-02').querySelector('.calendar-planned-workout')).toBeNull();
  expect(saved).toEqual([]);
});

const dataTransfer = () => {
  const data = {};
  return { data, get types() { return Object.keys(data); }, setData: (type, value) => { data[type] = value; }, getData: type => data[type] ?? '', effectAllowed: '', dropEffect: '' };
};
const dragPlan = async (from, to) => {
  const transfer = dataTransfer();
  const plan = day(from).querySelector('.calendar-planned-workout');
  act(() => Simulate.dragStart(plan, { dataTransfer: transfer }));
  act(() => Simulate.dragOver(day(to), { dataTransfer: transfer }));
  expect(day(to).classList.contains('calendar-drop-target')).toBe(true);
  await act(async () => Simulate.drop(day(to), { dataTransfer: transfer }));
  act(() => Simulate.dragEnd(plan, { dataTransfer: transfer }));
};

test('a planned workout can be dragged onto another day and stays there after reload', async () => {
  saved = [{ ...newWorkout('2026-01-31'), id: 'drag-me', name: 'Verschieben', locked: false }];
  await renderCalendar();
  expect(day('2026-01-31').querySelector('.calendar-planned-workout').getAttribute('draggable')).toBe('true');
  await dragPlan('2026-01-31', '2026-01-27');
  const put = global.fetch.mock.calls.find(([, options = {}]) => options.method === 'PUT');
  expect(put[0]).toBe('http://localhost:5000/api/workouts/drag-me');
  const body = JSON.parse(put[1].body);
  expect(body).toMatchObject({ date: '2026-01-27', name: 'Verschieben', sport: 'ride' });
  expect(body).not.toHaveProperty('id');
  expect(body).not.toHaveProperty('locked');
  expect(day('2026-01-31').querySelector('.calendar-planned-workout')).toBeNull();
  expect(day('2026-01-27').querySelector('.calendar-planned-workout').textContent).toContain('Verschieben');
  expect(container.querySelector('.calendar-drop-target')).toBeNull();
  act(() => root.unmount()); root = createRoot(container);
  await renderCalendar();
  expect(day('2026-01-27').querySelector('.calendar-planned-workout').textContent).toContain('Verschieben');
});

test('dropping on the same day does nothing and a refused move is reverted with an error', async () => {
  saved = [{ ...newWorkout('2026-01-31'), id: 'drag-me', name: 'Verschieben', locked: false }];
  await renderCalendar();
  await dragPlan('2026-01-31', '2026-01-31');
  expect(global.fetch.mock.calls.some(([, options = {}]) => options.method === 'PUT')).toBe(false);
  const serve = global.fetch.getMockImplementation();
  global.fetch.mockImplementation(async (url, options = {}) => options.method === 'PUT'
    ? { ok: false, status: 500, json: async () => ({ error: 'Datenbank nicht erreichbar.' }) }
    : serve(url, options));
  await dragPlan('2026-01-31', '2026-01-20');
  expect(day('2026-01-20').querySelector('.calendar-planned-workout')).toBeNull();
  expect(day('2026-01-31').querySelector('.calendar-planned-workout').textContent).toContain('Verschieben');
  expect(container.querySelector('[role="alert"]').textContent).toContain('„Verschieben“ konnte nicht verschoben werden. Datenbank nicht erreichbar.');
});

test('a fixed (locked) plan is not draggable', async () => {
  saved = [{ ...newWorkout('2026-01-31'), id: 'fixed', name: 'Fixiert', locked: true }];
  await renderCalendar();
  const plan = day('2026-01-31').querySelector('.calendar-planned-workout');
  expect(plan.getAttribute('draggable')).toBe('false');
  expect(plan.title).toContain('Wird behalten');
});

test('the week column shows the planned weekly hours per week', async () => {
  saved = [
    { ...newWorkout('2026-01-30'), id: 'fri', name: 'Kurz' },
    { ...newWorkout('2026-01-31'), id: 'sat', name: 'Lang', steps: [{ ...newWorkout().steps[0], duration: { type: 'time', value: 5400 } }] },
    { ...newWorkout('2026-01-31'), id: 'run', name: 'Lauf', sport: 'run', steps: [{ ...newWorkout().steps[0], duration: { type: 'distance', value: 8000 } }] },
  ];
  await renderCalendar();
  const summary = day('2026-01-31').closest('.calendar-week').querySelector('.calendar-summary-planned');
  expect(summary.textContent).toContain('Geplant2:00 h');
  expect(summary.textContent).toContain('3 Einheiten · + 8 km');
  expect(summary.textContent).toContain('Radfahren2:00 h');
  expect(day('2026-01-20').closest('.calendar-week').querySelector('.calendar-summary-planned')).toBeNull();
});

test('days show the WHOOP readiness and the week column its averages', async () => {
  const base = { mean: 60, low: 54, high: 66 };
  whoopDays = [
    { date: '2026-01-26', readiness: 80, band: 'green', confidence: 'provisional', hrv: 66, hrvBaseline: base, rhr: 47, sleep: { minutes: 470 } },
    { date: '2026-01-27', readiness: 30, band: 'red', confidence: 'provisional', hrv: 48, hrvBaseline: base, rhr: 55, sleep: { minutes: 320 } },
    { date: '2026-01-28', readiness: null, band: null, confidence: 'calibrating', hrv: null, hrvBaseline: null, rhr: 50, sleep: { minutes: 400 } },
  ];
  await renderCalendar();
  const green = day('2026-01-26').querySelector('.calendar-readiness');
  expect(green.textContent).toBe('80');
  expect(green.getAttribute('title')).toBe('Readiness 80 (grün) · HRV 66 ms · Ruhepuls 47 bpm · Schlaf 7:50 h');
  expect(day('2026-01-27').querySelector('.calendar-readiness').style.getPropertyValue('--band')).toBe('var(--danger)');
  expect(day('2026-01-28').querySelector('.calendar-readiness').getAttribute('title')).toContain('Kalibrierung läuft');
  expect(day('2026-01-29').querySelector('.calendar-readiness')).toBeNull();
  const week = day('2026-01-26').closest('.calendar-week').querySelector('[aria-label="Erholung dieser Woche"]');
  expect(week.textContent).toBe('ErholungØ 55HRV Ø 57 ms (-5 %)');
});

test('month and year are picked separately, so any year can be shown', async () => {
  saved = [{ ...newWorkout('2027-03-10'), id: 'next-year', name: 'Frühjahr' }];
  await renderCalendar();
  const month = container.querySelector('[aria-label="Monat wählen"]');
  const year = container.querySelector('[aria-label="Jahr wählen"]');
  expect(openOptions(month)).toHaveLength(12);
  expect(openOptions(year).map(o => o.dataset.value)).toEqual(['2027', '2026', '2025']);
  changeField(year, '2025');
  expect(container.querySelector('.calendar-toolbar h2').textContent).toBe('Januar 2025');
  changeField(year, '2027');
  changeField(month, '2');
  expect(container.querySelector('.calendar-toolbar h2').textContent).toBe('März 2027');
  expect(day('2027-03-10').textContent).toContain('Frühjahr');
  click(todayButton());
  expect(container.querySelector('.calendar-toolbar h2').textContent).toBe('Januar 2026');
});

test('each week carries its number and dates and each day its weekday for the phone layout', async () => {
  await renderCalendar();
  const labels = [...container.querySelectorAll('.calendar-week-label')].map(label => label.textContent);
  // The month abbreviation comes from the runtime's locale data ("Jan" or "Jan.").
  expect(labels[0]).toMatch(/^KW 1 1\.–4\. Jan\.?$/);
  expect(labels[labels.length - 1]).toMatch(/^KW 5 26\.–31\. Jan\.?$/);
  expect(day('2026-01-26').querySelector('.calendar-day-weekday').textContent).toBe('Mo');
  expect(day('2026-01-31').querySelector('.calendar-day-weekday').textContent).toBe('Sa');
});

describe('phone calendar', () => {
  beforeEach(() => { window.matchMedia = query => ({ matches: query === '(max-width: 700px)', addEventListener() {}, removeEventListener() {} }); });
  afterEach(() => { delete window.matchMedia; });
  const title = () => container.querySelector('.calendar-toolbar h2').textContent;
  const chips = () => [...container.querySelectorAll('.calendar-chip')];

  test('the month opens at the picked day and shows recordings, plans and recovery in place', async () => {
    saved = [{ ...newWorkout('2026-01-27'), id: 'plan', name: 'Sweetspot 30 min' }];
    activities = [{ id: 'record', title: 'Runde', sport: 'ride', date: '2026-01-27T09:00:00', duration: 75 }];
    whoopDays = [{ date: '2026-01-27', noopRecovery: 83, hrv: 44 }];
    await renderCalendar();
    click(chips()[1]);
    click(button('Monat'));
    expect(button('Monat').getAttribute('aria-pressed')).toBe('true');
    expect(chips()).toHaveLength(31);
    expect(chips()[26].getAttribute('aria-pressed')).toBe('true');
    expect(chips()[26].querySelectorAll('i')).toHaveLength(2);
    expect(chips()[26].querySelectorAll('i.planned')).toHaveLength(1);
    expect(chips()[30].getAttribute('aria-current')).toBe('date');
    expect(container.querySelectorAll('.calendar-day')).toHaveLength(1);
    const selected = day('2026-01-27');
    expect(selected.querySelector('.calendar-activity').textContent).toContain('1:15 h');
    expect(selected.querySelector('.calendar-planned-workout').textContent).toBe('Sweetspot 30 min');
    expect(selected.querySelector('.calendar-readiness').textContent).toBe('83%');
    click(chips()[4]);
    expect(day('2026-01-05').textContent).toContain('frei');
    click(button('Woche'));
    expect(chips()).toHaveLength(7);
    expect(chips()[0].getAttribute('aria-pressed')).toBe('true');
    expect(day('2026-01-05').classList.contains('selected')).toBe(true);
    expect(title()).toMatch(/^KW 2 /);
  });

  test('month navigation supports swipes, short months, year changes, planning and Heute', async () => {
    await renderCalendar();
    click(button('Monat'));
    click(container.querySelector('[aria-label="Nächster Monat"]'));
    expect(chips()).toHaveLength(28);
    expect(day('2026-02-28')).not.toBeNull();
    changeField(container.querySelector('[aria-label="Jahr wählen"]'), '2025');
    changeField(container.querySelector('[aria-label="Monat wählen"]'), '11');
    const phone = container.querySelector('.calendar-phone');
    act(() => {
      Simulate.touchStart(phone, { touches: [{ clientX: 270, clientY: 210 }] });
      Simulate.touchEnd(phone, { changedTouches: [{ clientX: 55, clientY: 212 }] });
    });
    expect(container.querySelector('[aria-label="Jahr wählen"]').value).toBe('2026');
    expect(container.querySelector('[aria-label="Monat wählen"]').value).toBe('0');
    expect(day('2026-01-28')).not.toBeNull();
    click(chips()[1]);
    click(container.querySelector('[aria-label="Workout planen"]'));
    expect(dateInput(container, 'Trainingsdatum').value).toBe('02.01.2026');
    click(container.querySelector('[aria-label="Workout-Editor schließen"]'));
    click(todayButton());
    expect(day('2026-01-31')).not.toBeNull();
    expect(chips()).toHaveLength(31);
    click(button('Woche'));
    click(chips()[6]);
    click(button('Monat'));
    expect(chips()).toHaveLength(28);
    expect(chips()[0].getAttribute('aria-pressed')).toBe('true');
    expect(day('2026-02-01')).not.toBeNull();
  });

  test('returning from Claude picks up a moved workout without reloading the page', async () => {
    saved = [{ ...newWorkout('2026-02-01'), id: 'ride', name: 'Grundlage' }];
    await renderCalendar();
    expect(day('2026-02-01').querySelector('.calendar-planned-workout')).not.toBeNull();
    saved = [{ ...saved[0], date: '2026-01-31', name: 'Radintervalle' }];
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    expect(global.fetch.mock.calls.filter(([url]) => url.endsWith('/api/workouts'))).toHaveLength(2);
    expect(day('2026-01-31').querySelector('.calendar-planned-workout').textContent).toContain('Radintervalle');
    expect(day('2026-02-01').querySelector('.calendar-planned-workout')).toBeNull();
  });

  test('the compact profile picker follows the real week when browsing other weeks', async () => {
    activities = ['2026-01-25', '2026-01-26'].map(id => ({ id, date: id + 'T10:00:00', sport: 'run', duration: 30 }));
    previews = Object.fromEntries(activities.map(({ id }) => [id, { elevationProfile: [10, 20] }]));
    await renderCalendar();
    const picker = container.querySelector('[role="combobox"][aria-label="Höhenprofile"]');
    changeField(picker, 'week');
    expect(day('2026-01-26').querySelector('.calendar-profile')).not.toBeNull();
    click(container.querySelector('[aria-label="Vorherige Woche"]'));
    expect(day('2026-01-25').querySelector('.calendar-profile')).toBeNull();
    expect(picker.value).toBe('week');
    click(todayButton());
    changeField(picker, 'off');
    expect(day('2026-01-26').querySelector('.calendar-profile')).toBeNull();
  });

  test('shows this week as a strip of seven days with dots and the days below', async () => {
    saved = [{ ...newWorkout('2026-01-31'), id: 'sat', name: 'Samstagsrunde' }];
    await renderCalendar();
    expect(title()).toMatch(/^KW 5 26\. Jan\.? – 1\. Feb\.?$/);
    expect(chips().map(chip => chip.textContent)).toEqual(['Mo26', 'Di27', 'Mi28', 'Do29', 'Fr30', 'Sa31', 'So1']);
    const saturday = chips()[5];
    expect(saturday.className).toContain('today');
    expect(saturday.getAttribute('aria-pressed')).toBe('true');
    expect(saturday.querySelectorAll('.calendar-chip-dots i.planned')).toHaveLength(1);
    expect(chips()[0].querySelectorAll('.calendar-chip-dots i')).toHaveLength(0);
    expect(container.querySelectorAll('.calendar-day')).toHaveLength(7);
    expect(day('2026-01-26').querySelector('.calendar-day-free').textContent).toBe('frei');
    expect(day('2026-01-31').querySelector('.calendar-day-free')).toBeNull();
    expect(day('2026-01-31').querySelector('.calendar-planned-workout').textContent).toContain('Samstagsrunde');
    expect(container.querySelector('.calendar-summary-planned').textContent).toContain('1 Einheit');
    click(chips()[1]);
    expect(day('2026-01-27').classList.contains('selected')).toBe(true);
    expect(chips()[5].getAttribute('aria-pressed')).toBe('false');
  });

  test('weeks change with the arrows, a swipe and the month picker, and Heute comes back', async () => {
    await renderCalendar();
    click(container.querySelector('[aria-label="Nächste Woche"]'));
    expect(title()).toMatch(/^KW 6 2\. – 8\. Feb\.?$/);
    expect(chips().some(chip => chip.className.includes('selected'))).toBe(false);
    const phone = container.querySelector('.calendar-phone');
    act(() => { Simulate.touchStart(phone, { touches: [{ clientX: 50, clientY: 300 }] }); Simulate.touchEnd(phone, { changedTouches: [{ clientX: 250, clientY: 310 }] }); });
    expect(title()).toMatch(/^KW 5 /);
    act(() => { Simulate.touchStart(phone, { touches: [{ clientX: 50, clientY: 300 }] }); Simulate.touchEnd(phone, { changedTouches: [{ clientX: 90, clientY: 500 }] }); });
    expect(title()).toMatch(/^KW 5 /);  // scrolling down is no swipe
    changeField(container.querySelector('[aria-label="Monat wählen"]'), '2');
    expect(title()).toMatch(/^KW 10 2\. – 8\. März?\.?$/);
    expect(container.querySelector('[aria-label="Monat wählen"]').value).toBe('2');
    changeField(container.querySelector('[aria-label="Jahr wählen"]'), '2025');
    expect(title()).toMatch(/^KW 10 3\. – 9\. März?\.?$/);
    click(todayButton());
    expect(title()).toMatch(/^KW 5 /);
    expect(chips()[5].getAttribute('aria-pressed')).toBe('true');
  });

  test('plus on a day of another week opens the builder on that date', async () => {
    await renderCalendar();
    click(container.querySelector('[aria-label="Nächste Woche"]'));
    click(day('2026-02-04').querySelector('.calendar-add-workout'));
    expect(dateInput(container, 'Trainingsdatum').value).toBe('04.02.2026');
  });
});
