import { activeTimes, axis, excerpt, intervalTitle, linePath, nearestPoint, powerBars, readLaps, restText, ticks, timeline } from './activityChart';
import { averageSpeed, clock, speedStyle, timerSeconds } from './activityFormat';

const lap = (timerSeconds, values) => ({ timerSeconds, elapsedSeconds: timerSeconds, ...values });

test('pauses are cut out of the time axis by exactly the time the device was stopped', () => {
  const records = [0, 1, 2, 302, 303, 304].map(time => ({ time, power: 200 }));
  expect(activeTimes(records, { timerSeconds: 5, elapsedSeconds: 304 }).map(point => point.at)).toEqual([0, 1, 2, 3, 4, 5]);
  // Smart recording leaves gaps although nobody stopped.
  const sparse = [0, 8, 50, 58].map(time => ({ time }));
  expect(activeTimes(sparse, { timerSeconds: 58, elapsedSeconds: 58 }).map(point => point.at)).toEqual([0, 8, 50, 58]);
  // Without a timer every long gap counts as a pause.
  expect(activeTimes(records).map(point => point.at)).toEqual([0, 1, 2, 3, 4, 5]);
  expect(activeTimes([{ hr: 100 }, { time: 4 }]).map(point => point.at)).toEqual([4]);
});

test('curves stay in one piece over missing readings and pauses, and keep zero', () => {
  const series = timeline([{ time: 0, power: 0, hr: 100 }, { time: 10 }, { time: 20, power: 100, hr: 120 }, { time: 500, power: 50, hr: 110 }], { timerSeconds: 30, elapsedSeconds: 500 });
  expect(series.total).toBe(30);
  const line = linePath(series, 'hr', axis(series.points, 'hr'), 100);
  expect(line.match(/M/g)).toHaveLength(1);
  expect(line).not.toMatch(/NaN|Infinity/);
  expect(series.points[0].power).toBe(0);
  const bars = powerBars(series, 200, 100, 250);
  const spans = bars.flatMap(bar => bar.d.match(/M[\d.]+|H[\d.]+/g).map(part => Number(part.slice(1)))).sort((a, b) => a - b);
  expect(spans[0]).toBe(0);
  expect(spans[spans.length - 1]).toBeGreaterThanOrEqual(1000);
  // Every bar reaches the next one.
  for (let i = 1; i < spans.length - 1; i += 2) expect(spans[i + 1] - spans[i]).toBeLessThanOrEqual(.5);
  expect(timeline([], {})).toEqual({ points: [], total: 0 });
  expect(linePath(timeline([{ time: 3, hr: 90 }], {}), 'hr', [80, 100], 50)).not.toMatch(/NaN|Infinity/);
});

test('long recordings are averaged and each point keeps a record with a position', () => {
  const records = Array.from({ length: 3000 }, (_, time) => ({ time, power: time % 2 ? 300 : 100, cadence: time % 3 ? 90 : 0, ...(time % 10 === 0 && { lat: 48, lng: 8 }) }));
  const { points, total } = timeline(records, {}, 100);
  expect(points).toHaveLength(100);
  expect(total).toBe(2999);
  expect(points[50].power).toBeCloseTo(200);
  expect(points[50].cadence).toBe(90);
  expect(points.every(point => point.record.lat === 48)).toBe(true);
  expect(nearestPoint(points, 1500)).toBeGreaterThan(48);
  expect(excerpt(points, 'power', 0, 1000, 10)).toHaveLength(10);
});

test('axes have round limits; a stop does not flatten a pace curve', () => {
  expect(axis([{ power: 303 }], 'power')).toEqual([0, 320]);
  expect(axis([{ hr: 97 }, { hr: 171 }], 'hr')).toEqual([90, 180]);
  expect(axis([{ hr: 120 }], 'hr')).toEqual([120, 130]);
  const pace = axis([{ speed: 0 }, ...Array.from({ length: 40 }, () => ({ speed: 12 }))], 'speed', 1000);
  expect(pace.map(speed => 3600 / speed)).toEqual([330, 300]);
  expect(axis([], 'hr')).toBeNull();
  expect(ticks(4620).map(tick => tick.label)).toEqual(['0:00', '0:15', '0:30', '0:45', '1:00', '1:15']);
});

test('structured rides become intervals with a title and rest', () => {
  const work = [269, 271, 260, 268].flatMap((power, index) => [lap(480, { power }), ...(index < 3 ? [lap(240, { power: 125 })] : [])]);
  const { rows, intervals } = readLaps([lap(900, { power: 135 }), ...work, lap(840, { power: 136 })], 'ride');
  expect(rows.map(row => row.name)).toEqual(['Aufwärmen', 'Intervall 1', 'Pause', 'Intervall 2', 'Pause', 'Intervall 3', 'Pause', 'Intervall 4', 'Ausfahren']);
  expect(rows[2].start).toBe(1380);
  expect(intervalTitle(intervals, 'ride')).toBe('4 × 8 min');
  expect(restText(intervals)).toBe('dazwischen 4 min locker');
  expect(intervals.average).toBe(267);
});

test('swims with rests at the edge name the distance', () => {
  const reps = Array.from({ length: 6 }, () => [lap(95, { distanceKm: .1 }), lap(20, { distanceKm: 0 })]).flat();
  const { intervals, rows } = readLaps([lap(400, { distanceKm: .3 }), ...reps, lap(400, { distanceKm: .3 })], 'swim');
  expect(intervalTitle(intervals, 'swim')).toBe('6 × 100 m');
  expect(rows[0].name).toBe('Aufwärmen');
  // Without a warm-up the repetitions are all that moves.
  expect(readLaps(reps, 'swim').intervals.laps).toHaveLength(6);
});

test('automatic laps are no intervals, however hilly', () => {
  const hilly = [140, 260, 150, 270, 145, 265].map(power => lap(600, { power, distanceKm: 5 }));
  expect(readLaps(hilly, 'ride').intervals).toBeNull();
  const kilometres = [300, 240, 310, 238, 305].map(seconds => lap(seconds, { distanceKm: 1 }));
  expect(readLaps(kilometres, 'run').intervals).toBeNull();
  expect(readLaps(hilly, 'ride').rows[0].name).toBe('Runde 1');
  expect(readLaps(undefined, 'ride')).toMatchObject({ rows: [], intervals: null });
});

test('times and speeds are written for the sport', () => {
  expect([4154, 7630.202, 95, 0, null].map(value => clock(value))).toEqual(['1:09:14', '2:07:10', '1:35', '0:00', '—']);
  expect(timerSeconds({ duration: 30, fitDetails: {} })).toBe(1800);
  expect(averageSpeed({ distance: 10, fitDetails: { timerSeconds: 3000 }, speedAvg: 50 })).toBeCloseTo(12);
  expect(averageSpeed({ distance: 0, speedAvg: null })).toBeNull();
  const written = sport => { const style = speedStyle(sport); return `${style.format(12)} ${style.unit}`; };
  expect([written('run'), written('swim'), written('ride')]).toEqual(['5:00 /km', '0:30 /100 m', '12,0 km/h']);
});
