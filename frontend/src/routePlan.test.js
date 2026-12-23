import {
  EMPTY_PLAN, MAX_POINTS, addPoint, backToStart, clearPoints, climb, distanceTicks, estimate, gpx, gpxFileName, heightSeries, history, insertAfter,
  isFull, isLoop, joinWays, legsOf, levelSpeed, measure, missingPoints, movePoint, pinsOf, pointAt, removePoint, reversePoints, smoothHeights,
  startHistory, waysByKey, withProfile,
} from './routePlan';

const A = { lat: 52.5, lng: 13.4 }, B = { lat: 52.51, lng: 13.41 }, C = { lat: 52.52, lng: 13.42 }, D = { lat: 52.53, lng: 13.43 };
const planOf = (...places) => places.reduce((plan, place) => addPoint(place)(plan), EMPTY_PLAN);
const places = plan => plan.points.map(({ lat, lng }) => ({ lat, lng }));

describe('changes', () => {
  test('a point goes to the end, or between two others when the line is taken', () => {
    const plan = planOf(A, B, C);
    expect(places(plan)).toEqual([A, B, C]);
    expect(places(insertAfter(plan.points[0].id, D)(plan))).toEqual([A, D, B, C]);
    // The leg may be gone by the time the line is dropped, for example after an undo.
    expect(insertAfter(-1, D)(plan)).toBe(plan);
  });

  test('a full plan takes no further point', () => {
    const plan = planOf(...Array.from({ length: MAX_POINTS }, (_, index) => ({ lat: 52 + index / 100, lng: 13 })));
    expect(isFull(plan)).toBe(true);
    expect(isFull(removePoint(plan.points[0].id)(plan))).toBe(false);
    [addPoint(A), insertAfter(plan.points[0].id, A), backToStart].forEach(change => expect(change(plan)).toBe(plan));
  });

  test('moving, deleting and reversing keep the other points as they are', () => {
    const plan = planOf(A, B, C), [, middle] = plan.points;
    const moved = movePoint(middle.id, { lat: 52.6000001, lng: 13.5 })(plan);
    expect(places(moved)).toEqual([A, { lat: 52.6, lng: 13.5 }, C]);
    expect(moved.points[1].id).toBe(middle.id);
    expect(places(removePoint(middle.id)(plan))).toEqual([A, C]);
    expect(places(reversePoints(plan))).toEqual([C, B, A]);
    expect(places(clearPoints(plan))).toEqual([]);
  });

  test('a round trip is closed once and stays closed when its start moves', () => {
    const plan = planOf(A, B), loop = backToStart(plan);
    expect(places(loop)).toEqual([A, B, A]);
    expect(isLoop(loop.points)).toBe(true);
    expect(backToStart(loop)).toBe(loop);
    expect(places(movePoint(loop.points[2].id, D)(loop))).toEqual([D, B, D]);
    expect(places(movePoint(loop.points[1].id, D)(loop))).toEqual([A, D, A]);
    expect(places(removePoint(loop.points[2].id)(loop))).toEqual([A, B]);
    expect(backToStart(planOf(A)).points).toHaveLength(1);
  });

  test('every change can be undone and repeated; a new one ends the repeating', () => {
    let state = startHistory(EMPTY_PLAN);
    const change = next => { state = history(state, { change: next }); };
    change(addPoint(A)); change(addPoint(B)); change(withProfile('gravel'));
    const three = state.plan;
    state = history(history(state, { type: 'undo' }), { type: 'undo' });
    expect(places(state.plan)).toEqual([A]);
    expect(state.plan.profile).toBe('road');
    state = history(history(state, { type: 'redo' }), { type: 'redo' });
    // The very same plan, so that undoing back to a saved route counts as unchanged.
    expect(state.plan).toBe(three);
    state = history(state, { type: 'undo' });
    change(addPoint(C));
    expect(state.future).toEqual([]);
    expect(history(state, { type: 'redo' })).toBe(state);
    change(withProfile('road'));
    expect(state.past).toHaveLength(3);
    const opened = history(state, { type: 'open', plan: three });
    expect(history(opened, { type: 'undo' })).toBe(opened);
  });
});

describe('ways', () => {
  const way = (...points) => ({ points, distance: 1000, seconds: 200 });

  test('only missing legs are asked for, in one piece', () => {
    const plan = planOf(A, B, C, D);
    expect(missingPoints(legsOf(plan, {}))).toEqual(plan.points);
    const known = waysByKey('road', plan.points, [way([1, 1, 1]), way([1, 1, 1]), way([1, 1, 1])]);
    expect(missingPoints(legsOf(plan, known))).toEqual([]);
    const moved = movePoint(plan.points[1].id, { lat: 52.6, lng: 13.6 })(plan);
    expect(missingPoints(legsOf(moved, known))).toEqual(moved.points.slice(0, 3));
    // Another kind of route takes other ways.
    expect(missingPoints(legsOf(withProfile('run')(plan), known))).toHaveLength(4);
    // A leg without a way is an answer, too, and not asked for again.
    expect(missingPoints(legsOf(plan, { ...known, ...waysByKey('road', plan.points.slice(0, 2), [{ error: 'Kein Weg' }]) }))).toEqual([]);
  });

  test('the ways become one line with distances and without doubled joints', () => {
    const plan = planOf(A, B, C);
    const line = joinWays(legsOf(plan, waysByKey('road', plan.points, [way([52.5, 13.4, 30], [52.509, 13.4, 40]), way([52.509, 13.4, 40], [52.518, 13.4, 50])])));
    expect(line.points.map(point => Math.round(point.at))).toEqual([0, 1001, 2002]);
    expect(Math.round(line.total)).toBe(2002);
    expect(pointAt(line.points, 0).elevation).toBe(30);
    expect(pointAt(line.points, 900).elevation).toBe(40);
    expect(pointAt(line.points, 99999).elevation).toBe(50);
  });

  test('markers sit on the way once it is known, and a round trip has one for both ends', () => {
    const plan = planOf(A, B, C);
    expect(pinsOf(plan, legsOf(plan, {})).map(pin => [pin.label, pin.text, pin.kind, ...pin.position])).toEqual([
      ['Start', 'S', 'start', 52.5, 13.4], ['Punkt 1', '1', 'via', 52.51, 13.41], ['Ziel', 'Z', 'finish', 52.52, 13.42]]);
    const known = waysByKey('road', plan.points, [way([52.5001, 13.4001, 1], [52.5101, 13.4101, 1]), { error: 'Kein Weg' }]);
    expect(pinsOf(plan, legsOf(plan, known)).map(pin => pin.position)).toEqual([[52.5001, 13.4001], [52.5101, 13.4101], [52.52, 13.42]]);
    const loop = backToStart(planOf(A, B)), pins = pinsOf(loop, legsOf(loop, {}));
    expect(pins.map(pin => pin.label)).toEqual(['Punkt 1', 'Start und Ziel']);
    expect(pins[1].ids).toEqual([loop.points[2].id, loop.points[0].id]);
  });

  test('a route is measured only when every way is known', () => {
    const plan = planOf(A, B, C), rising = height => way([52.5, 13.4, height], [52.52, 13.4, height + 50]);
    const measured = (first, second) => measure(legsOf(plan, waysByKey('road', plan.points, [first, second].filter(Boolean))));
    expect(measure([])).toBeNull();
    expect(measured(rising(100))).toBeNull();
    expect(measured(rising(100), { error: 'Kein Weg' })).toBeNull();
    const route = measured(rising(100), way([52.52, 13.4, 150], [52.54, 13.4, 200]));
    expect(route).toMatchObject({ distance: 2000, seconds: 400, descent: 0 });
    expect(route.ascent).toBeGreaterThan(90);
    expect(route.series.points[0].at).toBe(0);
    // A server without heights still gives a route, but no ascent and no chart.
    expect(measured(way([52.5, 13.4, null], [52.52, 13.4, null]), way([52.52, 13.4, null], [52.54, 13.4, null]))).toMatchObject({ distance: 2000, ascent: null, descent: null, series: null });
    expect(measured(way([52.5, 13.4, 1], [52.5, 13.4, 1]), way([52.5, 13.4, 1], [52.5, 13.4, 1])).series).toBeNull();
  });
});

describe('heights', () => {
  const line = (length, height, step = 10) => ({ total: length, points: Array.from({ length: length / step + 1 }, (_, index) => ({ at: index * step, elevation: height(index * step) })) });

  test('a climb counts in full, the noise of the height model does not', () => {
    // 5 km up with 5 %, and 4 m of noise every few metres.
    const noisy = line(5000, at => 100 + at * .05 + (at / 10 % 2 ? 4 : -4));
    const { ascent, descent } = climb(smoothHeights(noisy));
    expect(ascent).toBeGreaterThan(235);
    expect(ascent).toBeLessThanOrEqual(255);
    expect(descent).toBe(0);
    expect(climb(smoothHeights(line(5000, at => 100 + (at / 10 % 2 ? 4 : -4))))).toEqual({ ascent: 0, descent: 0 });
  });

  test('up and down are counted between the turning points', () => {
    const heights = [100, 97, 120, 117, 140, 90, 93, 60, 80].map((elevation, at) => ({ at, elevation }));
    // Up 97 → 140, down 140 → 60, up 60 → 80; the dips of 3 m do not split anything.
    expect(climb(heights)).toEqual({ ascent: 63, descent: 80 });
    expect(climb([{ at: 0, elevation: 80 }, { at: 1, elevation: 60 }, { at: 2, elevation: 62 }])).toEqual({ ascent: 0, descent: 20 });
    expect(climb([{ at: 0, elevation: 80 }, { at: 1, elevation: 83 }])).toEqual({ ascent: 0, descent: 0 });
  });

  test('without heights from the server there is no profile', () => {
    expect(smoothHeights({ total: 0, points: [] })).toBeNull();
    expect(smoothHeights({ total: 100, points: [{ at: 0, elevation: 1 }, { at: 100, elevation: null }] })).toBeNull();
  });

  test('two points at the same place are a route without length', () => {
    expect(smoothHeights({ total: 0, points: [{ at: 0, elevation: 37 }, { at: 0, elevation: 37 }] }).map(point => point.elevation)).toEqual([37, 37]);
  });

  test('the chart gets at most 400 points and always both ends', () => {
    const long = smoothHeights(line(120000, at => at / 1000));
    const series = heightSeries(long);
    expect(series.points).toHaveLength(400);
    expect(series.points[0]).toBe(long[0]);
    expect(series.points[399]).toBe(long[long.length - 1]);
    expect(series.total).toBe(120000);
    const short = smoothHeights(line(900, () => 5));
    expect(heightSeries(short).points).toHaveLength(short.length);
  });

  test('distances are labelled at round values', () => {
    expect(distanceTicks(42300).map(tick => tick.label)).toEqual(['0', '10', '20', '30', '40']);
    expect(distanceTicks(2500).map(tick => tick.label)).toEqual(['0', '0,5', '1', '1,5', '2', '2,5']);
    expect(distanceTicks(0)).toHaveLength(1);
  });
});

test('the time follows the usual speed of the athlete', () => {
  // The server needs an hour for 23 km on the flat; somebody who usually rides 30 km/h needs 46 minutes.
  expect(Math.round(estimate(3600, 'road', { ride: 30 }) / 60)).toBe(46);
  expect(estimate(3600, 'gravel', { ride: 23 })).toBe(3600);
  expect(estimate(3600, 'road', { ride: null, run: null })).toBe(3600);
  // Its hour on foot is a walk of 5 km; without recordings a runner is taken to run 10 km/h.
  expect(estimate(3600, 'run', undefined)).toBe(1800);
  expect(estimate(3600, 'run', { run: 12 })).toBe(1500);
  expect(['road', 'gravel', 'run'].map(profile => levelSpeed(profile, { ride: 28, run: null }))).toEqual([28, 28, 10]);
});

describe('GPX', () => {
  test('holds the track with heights and a name that cannot break the file', () => {
    const text = gpx('Runde <"A & B">', 'road', [{ lat: 52.5, lng: 13.4, elevation: 34.56 }, { lat: 52.51, lng: 13.41, elevation: null }]);
    const xml = new DOMParser().parseFromString(text, 'application/xml');
    expect(xml.querySelector('parsererror')).toBeNull();
    expect(xml.querySelector('trk > name').textContent).toBe('Runde <"A & B">');
    expect(xml.querySelector('trk > type').textContent).toBe('cycling');
    const [first, second] = xml.querySelectorAll('trkpt');
    expect([first.getAttribute('lat'), first.getAttribute('lon'), first.querySelector('ele').textContent]).toEqual(['52.500000', '13.400000', '34.6']);
    expect(second.querySelector('ele')).toBeNull();
    expect(gpx('Lauf', 'run', [])).toContain('<type>running</type>');
  });

  test('file names work on every system', () => {
    expect(gpxFileName('Wannsee / Potsdam: 60 km?')).toBe('Wannsee - Potsdam- 60 km-.gpx');
    expect(gpxFileName(' ... ')).toBe('Route.gpx');
  });
});
