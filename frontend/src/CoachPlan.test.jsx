import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import CoachPlan, { WeekReview, replanText } from './CoachPlan';
import { changeAndWait } from './testControls';

const workout = { id: 'w1', name: 'Sweetspot Rad', sport: 'ride', date: '2026-10-20', steps: [
  { kind: 'step', intensity: 'warmup', duration: { type: 'time', value: 600 }, target: { type: 'power', low: 120, high: 150 } },
  { kind: 'step', intensity: 'interval', duration: { type: 'time', value: 720 }, target: { type: 'power', low: 250, high: 260 } },
  { kind: 'step', intensity: 'cooldown', duration: { type: 'time', value: 600 }, target: { type: 'power', low: 110, high: 130 } }] };
const sweetspot = { id: 'w1', day: 'tue', template: 'bike_sweetspot', params: {}, locked: false,
  rendered: { name: 'Sweetspot Rad', date: '2026-10-20', durationMin: 32, notes: 'Verpflegung: Kohlenhydrate.', workout } };
const week = (number, start, extra = {}) => ({ week: `2026-W${42 + number}`, number, startDate: start, state: 'future', blockId: 'b1', blockType: 'grundlage',
  phaseName: 'Grundlage', phase: 'build', deload: false, targetHours: 6, focus: 'Basis', plan: null, events: [], completedHours: null, replanDate: null, ...extra });
const overview = {
  frame: { status: 'active', startDate: '2026-10-19', endDate: '2027-08-12', rationale: 'Erst Basis, dann Schwelle.' },
  settings: { startDate: '2026-10-19', endDate: '2027-08-12', replanMode: 'sunday' }, today: '2026-10-19',
  phases: [{ id: 'b1', blockType: 'grundlage', typeName: 'Grundlage', purpose: 'Aerobe Basis bauen.', startDate: '2026-10-19', endDate: '2026-12-13', status: 'active', weeks: 8 },
    { id: 'b2', blockType: 'schwelle', typeName: 'Schwelle', purpose: 'FTP heben.', startDate: '2026-12-14', endDate: '2027-01-10', status: 'planned', weeks: 4 }],
  events: [{ id: 'e1', title: 'NorthCape 4000', priority: 'A', startDate: '2027-01-08', endDate: '2027-01-10', planWeek: 12 }],
  weeks: [week(1, '2026-10-19', { state: 'current', plan: { targetHours: 6, calculatedHours: 6, focus: 'Grundlage festigen', sessions: [sweetspot], fixedSessions: [], hinweise: [] } }),
    week(2, '2026-10-26', { plan: { targetHours: 7, calculatedHours: 7, focus: 'Mehr Umfang', sessions: [], fixedSessions: [], hinweise: [] } }),
    week(4, '2026-11-09', { replanDate: '2026-10-25', deload: true, targetHours: 4 })],
  nextManualWeek: null, job: null,
};
let container, root, requests, asked, data;
const button = text => [...container.querySelectorAll('button')].find(b => b.textContent.trim() === text);
const click = async element => { await act(async () => element.click()); };

beforeEach(() => {
  jest.useFakeTimers(); jest.setSystemTime(new Date('2026-10-19T12:00:00Z'));
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  requests = []; asked = jest.fn(); data = overview;
  global.fetch = jest.fn(async (url, options = {}) => {
    const path = new URL(url, 'http://coach.test').pathname;
    const method = options.method || 'GET';
    requests.push({ path, method, body: options.body ? JSON.parse(options.body) : undefined });
    if (path === '/api/coach/plan/weeks') return { ok: true, json: async () => data };
    if (path === '/api/coach/plan/phases') return { ok: true, json: async () => ({ revision: 4 }) };
    if (path === '/api/coach/plan/volume') return { ok: true, json: async () => ({ revision: 5, staleWeeks: [] }) };
    if (path === '/api/coach/plan/settings') return { ok: true, json: async () => ({ settings: {} }) };
    if (path.endsWith('/review')) return { ok: true, json: async () => ({ revision: 3, job: { id: 'j1', status: 'running', steps: [] } }) };
    if (path.endsWith('/lock')) return { ok: true, json: async () => ({}) };
    if (path === '/api/workouts/w1' && method === 'DELETE') return { ok: true, status: 204, json: async () => { throw new Error('empty'); } };
    if (path === '/api/coach/check-ins') return { ok: true, json: async () => ({ checkIns: [], injuries: [] }) };
    throw new Error(`Unexpected ${method} ${path}`);
  });
});
afterEach(() => { act(() => root.unmount()); container.remove(); delete global.IS_REACT_ACT_ENVIRONMENT; jest.useRealTimers(); });
const render = async (props = {}) => { await act(async () => root.render(<CoachPlan apiBase="" workoutsById={{ w1: workout }} onAsk={asked} {...props} />)); };

test('without a plan the area starts the onboarding', async () => {
  data = { frame: null, phases: [], events: [], weeks: [] };
  const start = jest.fn();
  await render({ onStart: start });
  expect(container.textContent).toContain('Lass uns deinen Plan bauen');
  await click(button("Los geht's"));
  expect(start).toHaveBeenCalled();
});

test('the plan shows the countdown, phases, worked-out and outlined weeks', async () => {
  await render();
  expect(container.textContent).toContain('NorthCape 4000');
  expect(container.textContent).toContain('Noch 11 Wochen · Woche 1 von 3');
  expect([...container.querySelectorAll('.plan-phases button')].map(b => b.textContent)).toEqual(['Grundlage8 Wo.', 'Schwelle4 Wo.']);
  await click(container.querySelector('.plan-phases button'));
  expect(container.querySelector('.plan-phase-detail').textContent).toContain('Aerobe Basis bauen.');
  await click(button('Phase mit Claude ändern'));
  expect(asked).toHaveBeenCalledWith({ kind: 'phase', phaseId: 'b1' });
  await changeAndWait(container.querySelector('[aria-label="Phase auswählen"]'), 'b2');
  expect(container.querySelector('.plan-phase-detail').textContent).toContain('FTP heben.');
  await click(button('Phase mit Claude ändern'));
  expect(asked).toHaveBeenLastCalledWith({ kind: 'phase', phaseId: 'b2' });
  expect(container.querySelector('.plan-event-dot.A').getAttribute('title')).toContain('NorthCape 4000');
  expect(container.querySelectorAll('.plan-week')).toHaveLength(2);
  expect(container.textContent).toContain('6 h · Grundlage festigen');
  expect(container.querySelector('.plan-outlined').textContent).toContain('Woche 4Grundlage · 4 h · Entlastung');
  expect(container.querySelector('.plan-outlined').textContent).toContain('ab So., 25.10. in Claude planbar');
  await click(button('Woche anpassen'));
  expect(asked).toHaveBeenCalledWith({ kind: 'week', week: '2026-W43', sessionId: null, label: 'Woche 1' });
});

test('a session opens its detail; moving it asks the coach, keeping it locks the workout', async () => {
  await render();
  await click([...container.querySelectorAll('.plan-session')].find(b => b.textContent.includes('Sweetspot')));
  const dialog = container.querySelector('[role="dialog"]');
  expect(dialog.textContent).toContain('Viel Zeit knapp unter der Schwelle');
  expect(dialog.textContent).toContain('Verpflegung: Kohlenhydrate.');
  expect(dialog.textContent).toContain('12:00 min · 250–260 W');
  await click(button('Behalten'));
  expect(requests.find(r => r.path === '/api/workouts/w1/lock').body).toEqual({ locked: true });
  expect(button('Wird behalten')).toBeDefined();
  await changeAndWait(container.querySelector('[aria-label="Neuer Tag"]'), 'thu');
  await click(button('Verschieben'));
  expect(asked).toHaveBeenCalledWith({ kind: 'session', week: '2026-W43', sessionId: 'w1', label: 'Di., 20.10. · Sweetspot Rad' }, 'Bitte verschiebe diese Einheit auf Donnerstag.');
  expect(container.querySelector('[role="dialog"]')).toBeNull();
});

test('the detail separates changes through the coach from changes by hand', async () => {
  const open = jest.fn();
  data = { ...overview, weeks: overview.weeks.map((w, i) => i ? w : { ...w, plan: { ...w.plan, sessions: [{ ...sweetspot, manuallyEdited: true }] } }) };
  await render({ onOpenWorkout: open });
  expect(container.querySelector('.plan-session').textContent).toContain('von dir geändert');
  await click(container.querySelector('.plan-session'));
  const coach = container.querySelector('[aria-label="Mit dem Coach ändern"]');
  const own = container.querySelector('[aria-label="Selbst ändern"]');
  expect(coach.textContent).toContain('KI');
  expect(own.textContent).toContain('ohne KI');
  expect(container.querySelector('.plan-edited').textContent).toContain('„Behalten“');
  expect(container.textContent).toContain('Warum der Coach sie geplant hat');
  await click(button('Andere Einheit vorschlagen'));
  expect(asked).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'w1' }), 'Bitte tausche diese Einheit gegen eine Alternative mit gleichem Ziel.');
  await click(container.querySelector('.plan-session'));
  await click(button('Einheit aus Vorlagen tauschen'));
  expect(open).toHaveBeenCalledWith(workout, { library: true });
  await click(container.querySelector('.plan-session'));
  await click(button('Im Editor bearbeiten · Garmin-Export'));
  expect(open).toHaveBeenLastCalledWith(workout);
});

test('skipping a session takes it out without the coach, after a confirmation', async () => {
  const changed = jest.fn();
  data = { ...overview, weeks: overview.weeks.map((w, i) => i ? w : { ...w, plan: { ...w.plan, calculatedHours: 2.5 } }) };
  await render({ onChanged: changed });
  expect(container.querySelector('.plan-week h3').textContent).toBe('2,5 h · Grundlage festigen');
  // The chart shows the hours of the sessions, the target next to it; the unit sits on the top tick.
  const chart = container.querySelector('.plan-hours');
  await act(async () => Simulate.mouseEnter(chart.querySelectorAll('.plan-hours-hit')[0]));
  expect(chart.querySelector('.plan-hours-tip').textContent).toContain('Woche 1 · 2,5 hZiel 6 h');
  const ticks = [...chart.querySelectorAll('.plan-hours-grid text')].map(t => t.textContent);
  expect(ticks.at(-1)).toMatch(/ h$/);
  expect(ticks.slice(0, -1).every(t => !t.endsWith(' h'))).toBe(true);
  await click(container.querySelector('.plan-session'));
  expect(container.querySelector('[aria-label="Mit dem Coach ändern"]').textContent).not.toContain('Auslassen');
  await click(button('Auslassen'));
  expect(container.querySelector('.plan-skip').textContent).toContain('die Woche hat dann 1:58 h');
  expect(requests.some(r => r.method === 'DELETE')).toBe(false);
  await click(container.querySelector('.plan-skip .coach-primary'));
  expect(requests.find(r => r.method === 'DELETE').path).toBe('/api/workouts/w1');
  expect(asked).not.toHaveBeenCalled();
  expect(changed).toHaveBeenCalled();
  expect(container.querySelector('[role="dialog"]')).toBeNull();
});

test('all worked-out weeks can be worked out anew after a confirmation', async () => {
  const adapt = jest.fn();
  await render({ onAdapt: adapt });
  await click(button('Alle Wochen neu ausarbeiten'));
  expect(container.querySelector('[aria-label="Neu ausarbeiten bestätigen"]').textContent).toContain('Alle 2 ausgearbeiteten Wochen neu ausarbeiten?');
  expect(adapt).not.toHaveBeenCalled();
  await click(button('Neu ausarbeiten'));
  expect(adapt).toHaveBeenCalledWith([], { rebuildAll: true });
});

test('the plan opens the weekly review and athlete feedback can be submitted separately', async () => {
  const review = jest.fn();
  await render({ onReview: review });
  await click(button('Wochenreview'));
  expect(review).toHaveBeenCalledWith('2026-W43');
  const saved = jest.fn();
  await act(async () => root.render(<WeekReview week={data.weeks[0]} onSaved={saved} />));
  await click(button('3 · mittel'));
  await click(button('Wenig Zeit'));
  await click(button('Absenden'));
  expect(requests.find(r => r.method === 'PUT').body).toEqual({ missedSessions: [], effort: 3, reasons: ['lackOfTime'], note: '' });
  expect(requests.find(r => r.method === 'PUT').path).toBe('/api/coach/weeks/2026-W43/review');
  expect(saved).toHaveBeenCalled();
});

test('the replanning moment follows the replan mode', () => {
  const outlined = { replanDate: '2026-11-01' };
  expect(replanText(outlined, 'sunday', '2026-10-20')).toBe('ab So., 01.11. in Claude planbar');
  expect(replanText(outlined, 'afterReview', '2026-10-20')).toBe('nach dem Wochenreview ab So., 01.11. planbar');
  expect(replanText({ replanDate: null }, 'manual')).toBe('auf Auftrag in Claude');
  expect(replanText(outlined, 'sunday', '2026-11-02')).toBe('ist zum Ausarbeiten fällig');
});

const full = { ...overview, horizonWeeks: 3, taperWeeks: null, blockTypes: [{ id: 'grundlage', name: 'Grundlage', defaultWeeks: 8 }, { id: 'vo2max', name: 'VO2max', defaultWeeks: 4 },
  { id: 'schwelle', name: 'Schwelle', defaultWeeks: 6 }, { id: 'taper', name: 'Taper', defaultWeeks: 1, endsByGoal: true }],
  weeks: Array.from({ length: 12 }, (_, i) => week(i + 1, new Date(Date.UTC(2026, 9, 19 + 7 * i)).toISOString().slice(0, 10), {
    state: i === 0 ? 'current' : 'future', blockId: i < 8 ? 'b1' : 'b2', phaseName: i < 8 ? 'Grundlage' : 'Schwelle', deload: i % 4 === 3, targetHours: i % 4 === 3 ? 4 : 6 + i * 0.25,
    plan: i < 3 ? { targetHours: 6, calculatedHours: 6, focus: 'Basis', sessions: [], fixedSessions: [], hinweise: [] } : null })) };

test('the weekly hours chart shows every week up to the goal with phases below the axis', async () => {
  data = full;
  await render();
  const chart = container.querySelector('.plan-hours');
  expect(chart.querySelectorAll('.plan-hours-bar')).toHaveLength(12);
  expect(chart.querySelectorAll('.plan-hours-bar.deload')).toHaveLength(3);
  expect([...chart.querySelectorAll('.plan-hours-phase text')].map(t => t.firstChild.textContent)).toEqual(['Grundlage', 'Schwelle']);
  await act(async () => Simulate.mouseEnter(chart.querySelectorAll('.plan-hours-hit')[5]));
  expect(chart.querySelector('.plan-hours-tip').textContent).toBe('Woche 6 · 7,3 hGrundlagevorgemerkt'.replace('Grundlage', '23.11. · Grundlage'));
  expect(chart.querySelectorAll('.plan-hours-hit')).toHaveLength(12);
  expect(chart.querySelectorAll('.plan-hours-hit')[5].getAttribute('aria-label')).toBe('Woche 6: 7,3 h, Grundlage');
  expect(chart.querySelector('details, table')).toBeNull();
});

test('a week of the chart gets load or recovery and own hours; a scale changes all weeks', async () => {
  const own = { ...full, volume: { scale: 1, baseHours: 6, peakHours: 9 }, weeks: full.weeks.map((w, i) => ({ ...w, kind: w.deload ? 'deload' : 'load',
    defaultKind: w.deload ? 'deload' : 'load', suggestedHours: w.targetHours, athleteKind: null, athleteHours: i === 8 ? 8 : null, maxHours: 10 })) };
  data = own;
  await render();
  const chart = container.querySelector('.plan-hours');
  expect(chart.querySelectorAll('.plan-hours-bar.own')).toHaveLength(1);
  const input = () => container.querySelector('.plan-week-editor input');
  await act(async () => Simulate.click(chart.querySelectorAll('.plan-hours-hit')[5]));
  const editor = container.querySelector('.plan-week-editor');
  expect(editor.getAttribute('aria-label')).toBe('Woche 6 anpassen');
  expect(editor.textContent).toContain('Vorschlag 7,3 h · höchstens 10 h verfügbar');
  expect(button('Übernehmen').disabled).toBe(true);
  await click(button('Erholung'));
  await act(async () => Simulate.change(input(), { target: { value: '4.5' } }));
  await click(button('Übernehmen'));
  const put = requests.filter(r => r.path === '/api/coach/plan/volume');
  expect(put[0].body).toEqual({ scale: 1, weeks: [{ week: '2026-W48', kind: 'deload', hours: 4.5 }, { week: '2026-W51', kind: null, hours: 8 }] });
  // Own hours above the available time cannot be saved; an own week goes back to the suggestion.
  await act(async () => Simulate.click(container.querySelectorAll('.plan-hours-hit')[8]));
  await act(async () => Simulate.change(input(), { target: { value: '12' } }));
  expect(button('Übernehmen').disabled).toBe(true);
  await click(button('Auf Vorschlag zurücksetzen'));
  expect(requests.filter(r => r.path === '/api/coach/plan/volume')[1].body).toEqual({ scale: 1, weeks: [] });
  await click(container.querySelector('[aria-label="Mehr Umfang"]'));
  expect(container.querySelector('.plan-hours-scale').textContent).toContain('105 %');
  await click(button('Übernehmen'));
  expect(requests.filter(r => r.path === '/api/coach/plan/volume')[2].body).toEqual({ scale: 1.05, weeks: [{ week: '2026-W51', kind: null, hours: 8 }] });
});

test('blocks change by hand with fixed rules: no room means a conflict, freed weeks must be filled', async () => {
  data = full;
  const changed = jest.fn();
  await render({ onChanged: changed });
  await click(button('Phasen ändern'));
  const press = label => click(container.querySelector(`[aria-label="${label}"]`));
  await press('Grundlage länger');
  expect(container.querySelector('.plan-editor [role="alert"]').textContent).toContain('Kein Platz bis zum Planende');
  await press('Grundlage kürzer');
  await press('Grundlage kürzer');
  expect(container.textContent).toContain('2 Wochen ohne Block');
  expect(button('Blöcke speichern').disabled).toBe(true);
  await changeAndWait(container.querySelector('[aria-label="Neuer Block"]'), 'vo2max');
  await click(button('Hinzufügen'));
  expect(button('Blöcke speichern').disabled).toBe(false);
  await click(button('Blöcke speichern'));
  expect(requests.find(r => r.path === '/api/coach/plan/phases').body).toEqual({ taperWeeks: null, phases: [
    { id: 'b1', blockType: 'grundlage', weeks: 6 }, { id: 'b2', blockType: 'schwelle', weeks: 4 }, { id: null, blockType: 'vo2max', weeks: 2 }] });
  expect(changed).toHaveBeenCalled();
  expect(container.querySelector('.plan-editor')).toBeNull();
});

test('the chosen phase shows its weekly targets and interval formats', async () => {
  data = { ...full, phases: [full.phases[0], { ...full.phases[1], blockType: 'vo2max', typeName: 'VO2max', formatNames: ['VO2max 4 min'] }] };
  await render();
  await click(container.querySelectorAll('.plan-phases button')[1]);
  expect(container.querySelector('.plan-phase-detail').textContent).toContain('VO2max 4 min');
  const weeks = container.querySelectorAll('.plan-block-weeks li');
  expect(weeks).toHaveLength(4);
  expect(weeks[0].textContent).toContain('Belastung · 8 h');
  expect(weeks[3].textContent).toContain('Entlastung · 4 h');
});

test('the first block with past weeks can be removed entirely after a separate confirmation', async () => {
  data = { ...full, revision: 42, weeks: full.weeks.map((week, i) => ({ ...week, state: i < 7 ? 'past' : i === 7 ? 'current' : 'future' })) };
  await render();
  await click(button('Phasen ändern'));
  const remove = () => container.querySelector('[aria-label="Grundlage entfernen"]');
  expect(remove().disabled).toBe(false);
  await click(remove());
  expect(container.querySelector('.plan-editor').textContent).toContain('Der Plan beginnt dann am 14.12.');
  await click(button('Abbrechen'));
  expect(requests.some(r => r.method === 'PUT')).toBe(false);
  await click(remove());
  await click(button('Ersten Block entfernen'));
  expect(requests.find(r => r.path === '/api/coach/plan/phases').body).toEqual({ revision: 42, removeFirstId: 'b1', confirm: true });
});

test('the number of weeks to work out defaults to three and can go higher', async () => {
  data = full;
  const horizon = jest.fn();
  await render({ onHorizon: horizon });
  const card = container.querySelector('.plan-horizon');
  expect(card.textContent).toContain('3 Wochen');
  // Between the overview and the outlined weeks.
  expect(container.querySelector('.plan-head').compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(card.compareDocumentPosition(container.querySelector('.plan-outlined')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await click(card.querySelector('[aria-label="Eine Woche mehr"]'));
  await click(card.querySelector('[aria-label="Eine Woche mehr"]'));
  await click(button('Übernehmen'));
  expect(requests.find(r => r.path === '/api/coach/plan/settings').body).toEqual({ startDate: '2026-10-19', endDate: '2027-08-12', replanMode: 'sunday', horizonWeeks: 5 });
  expect(horizon).toHaveBeenCalled();
});
