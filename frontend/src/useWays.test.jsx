import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { EMPTY_PLAN, addPoint, movePoint, withProfile } from './routePlan';
import useWays from './useWays';

const plan = [[52.5, 13.4], [52.51, 13.41], [52.52, 13.42]].reduce((all, [lat, lng]) => addPoint({ lat, lng })(all), EMPTY_PLAN);
const wayOf = (from, to) => ({ points: [[...from, 30], [...to, 40]], distance: 1000, seconds: 200 });
let host, root, originalFetch, asked, ways;
/** Answers a waiting request, by default with a way for every pair of its points. */
const answer = (request, { ok = true, status = 200, body } = {}) => act(async () => {
  request.resolve({ ok, status, json: async () => body || { legs: request.points.slice(1).map((to, index) => wayOf(request.points[index], to)) } });
});
function Probe({ current }) { ways = useWays('', current); return null; }
const show = current => act(async () => root.render(<Probe current={current} />));
const states = () => ways.legs.map(leg => (leg.way ? leg.way.error || 'way' : null));

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); root = createRoot(host); originalFetch = global.fetch; asked = [];
  global.fetch = jest.fn((path, { body }) => new Promise((resolve, reject) => { asked.push({ path, ...JSON.parse(body), resolve, reject }); }));
});
afterEach(() => { act(() => root.unmount()); global.fetch = originalFetch; delete global.IS_REACT_ACT_ENVIRONMENT; });

test('one point needs no request; ways once found stay known', async () => {
  await show({ ...plan, points: plan.points.slice(0, 1) });
  expect(asked).toHaveLength(0);
  await show(plan);
  expect(asked.map(({ path, profile, points }) => ({ path, profile, points }))).toEqual([{ path: '/api/routes/calculate', profile: 'road', points: [[52.5, 13.4], [52.51, 13.41], [52.52, 13.42]] }]);
  expect(states()).toEqual([null, null]);
  await answer(asked[0]);
  expect(states()).toEqual(['way', 'way']);
  // Moving the end asks for one leg only, going back for none.
  await show(movePoint(plan.points[2].id, { lat: 52.6, lng: 13.5 })(plan));
  expect(asked[1].points).toEqual([[52.51, 13.41], [52.6, 13.5]]);
  await answer(asked[1]);
  await show(plan);
  expect(states()).toEqual(['way', 'way']);
  expect(asked).toHaveLength(2);
  await show(withProfile('run')(plan));
  expect(asked[2]).toMatchObject({ profile: 'run', points: [[52.5, 13.4], [52.51, 13.41], [52.52, 13.42]] });
});

test('changes during a request wait for it and then go out together', async () => {
  await show({ ...plan, points: plan.points.slice(0, 2) });
  const third = plan, fourth = addPoint({ lat: 52.53, lng: 13.43 })(third);
  await show(third); await show(fourth);
  expect(asked).toHaveLength(1);
  await answer(asked[0]);
  expect(states()).toEqual(['way', null, null]);
  expect(asked).toHaveLength(2);
  expect(asked[1].points).toEqual([[52.51, 13.41], [52.52, 13.42], [52.53, 13.43]]);
  await answer(asked[1], { body: { legs: [wayOf([52.51, 13.41], [52.52, 13.42]), { error: 'Kein Weg' }] } });
  // No way is an answer, too, and not asked for again.
  expect(states()).toEqual(['way', 'way', 'Kein Weg']);
  expect(asked).toHaveLength(2);
});

test('a failure is reported once and tried again by the athlete or with the next change', async () => {
  await show(plan);
  await answer(asked[0], { ok: false, status: 502, body: { error: 'Der Routendienst ist gerade nicht erreichbar.' } });
  expect(ways.problem).toBe('Der Routendienst ist gerade nicht erreichbar.');
  expect(asked).toHaveLength(1);
  await act(async () => ways.retry());
  expect(asked).toHaveLength(2);
  expect(ways.problem).toBe('');
  await act(async () => asked[1].reject(new TypeError('Failed to fetch')));
  expect(ways.problem).toBe('Der Server ist nicht erreichbar.');
  await show(movePoint(plan.points[2].id, { lat: 52.6, lng: 13.5 })(plan));
  expect(ways.problem).toBe('');
  expect(asked).toHaveLength(3);
  await answer(asked[2]);
  expect(states()).toEqual(['way', 'way']);
});

test('the ways of a saved route need no request', async () => {
  await show(EMPTY_PLAN);
  await act(async () => ways.remember({ 'road|52.500000,13.400000|52.510000,13.410000': wayOf([52.5, 13.4], [52.51, 13.41]) }));
  await show({ ...plan, points: plan.points.slice(0, 2) });
  expect(states()).toEqual(['way']);
  expect(asked).toHaveLength(0);
});
