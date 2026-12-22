// Geometry of the activity charts: one time axis without pauses, shared by every curve, and the laps on it.
import { validPosition } from './routeGeometry';

export const PLOT = 1000;
const PAUSE = 30;
const POWER_LIMITS = [.55, .75, .9, 1.05, 1.2, 1.5];
export const POWER_ZONES = ['Erholung', 'Grundlage', 'Tempo', 'Schwelle', 'VO2max', 'Anaerob', 'Sprint'];
export const HR_ZONES = ['Sehr locker', 'Locker', 'Moderat', 'Hart', 'Maximal'];
export const zoneColor = index => `var(--z${index + 1})`;
export const powerZone = (watts, ftp) => POWER_LIMITS.filter(limit => watts > limit * ftp).length;
const KEYS = ['power', 'hr', 'speed', 'cadence', 'elevation'];
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Removes pauses from the clock: `at` is the active time of every record. The device says how long it was paused
    (elapsed minus timer), so the longest gaps go first until that time is used up. Without that, every gap over 30 s is a pause. */
export function activeTimes(records, { timerSeconds, elapsedSeconds } = {}) {
  const timed = records.filter(record => Number.isFinite(record.time));
  const steps = timed.map((record, index) => index ? Math.max(0, record.time - timed[index - 1].time) : Math.max(0, record.time));
  const known = steps.slice(1).filter(step => step > 0);
  const usual = known.length ? median(known) : 1;
  const told = Number.isFinite(timerSeconds) && Number.isFinite(elapsedSeconds);
  let paused = told ? Math.max(0, elapsedSeconds - timerSeconds) : Infinity;
  steps.map((step, index) => [step, index]).slice(1).filter(([step]) => step > (told ? Math.max(5, usual) : PAUSE))
    .sort((a, b) => b[0] - a[0]).forEach(([step, index]) => {
      const cut = Math.min(step - usual, paused);
      if (cut > 0) { steps[index] -= cut; paused -= cut; }
    });
  let at = 0;
  return timed.map((record, index) => { at += steps[index]; return { record, at }; });
}

/** The recording as at most `limit` points on the active time axis, each the average of its slice. */
export function timeline(records, details, limit = 280) {
  const timed = activeTimes(records, details);
  if (!timed.length) return { points: [], total: 0 };
  const total = timed[timed.length - 1].at;
  if (timed.length <= limit) return { total, points: timed.map(({ record, at }) => ({ at, record, ...Object.fromEntries(KEYS.map(key => [key, Number.isFinite(record[key]) ? record[key] : null])) })) };
  const slices = Array.from({ length: limit }, () => []);
  timed.forEach(item => slices[Math.min(limit - 1, Math.floor(item.at / (total || 1) * limit))].push(item));
  const points = slices.filter(slice => slice.length).map(slice => {
    // The point on the map follows this record, so one with a position wins.
    const located = slice.filter(item => validPosition(item.record));
    const candidates = located.length ? located : slice;
    const middle = candidates[Math.floor(candidates.length / 2)];
    const values = Object.fromEntries(KEYS.map(key => {
      const present = slice.map(item => item.record[key]).filter(Number.isFinite);
      // Rolling without pedalling is no cadence of its own; it would only pull the average down.
      const used = key === 'cadence' && present.some(value => value > 0) ? present.filter(value => value > 0) : present;
      return [key, used.length ? mean(used) : null];
    }));
    return { at: middle.at, record: middle.record, ...values };
  });
  return { points, total };
}

const NICE = { hr: 10, speed: 5, cadence: 5, elevation: 10 };
const PACE_STEP = 30;

/** Axis limits on round values. A standing start or a stop at the lights must not flatten a pace curve. */
export function axis(points, key, metres = null) {
  const values = points.map(point => point[key]).filter(Number.isFinite);
  if (!values.length) return null;
  let low = Math.min(...values), high = Math.max(...values);
  if (key === 'power') return [0, Math.max(40, Math.ceil(high * 1.05 / 40) * 40)];
  if (key === 'speed' && metres && high > 0) {
    const moving = values.filter(value => value > 0).sort((a, b) => a - b);
    const pace = speed => metres * 3.6 / speed;
    const slow = Math.ceil(pace(moving[Math.floor(moving.length * .05)]) / PACE_STEP) * PACE_STEP;
    const fast = Math.max(PACE_STEP, Math.floor(pace(high) / PACE_STEP) * PACE_STEP);
    return [metres * 3.6 / Math.max(slow, fast + PACE_STEP), metres * 3.6 / fast];
  }
  const step = NICE[key];
  low = Math.floor(low / step) * step; high = Math.ceil(high / step) * step;
  // A flat round should look flat.
  if (key === 'elevation') high = Math.max(high, low + 60);
  return [low, high === low ? low + step : high];
}

const place = (value, [low, high], height, pad) => height - pad - Math.max(0, Math.min(1, (value - low) / (high - low))) * (height - 2 * pad);
export const x = (at, total) => at / (total || 1) * PLOT;

/** One unbroken line; missing readings are bridged. */
export function linePath({ points, total }, key, range, height, { pad = 3, area = false } = {}) {
  const present = points.filter(point => Number.isFinite(point[key]));
  if (!present.length) return '';
  const line = present.map(point => `${x(point.at, total).toFixed(1)},${place(point[key], range, height, pad).toFixed(1)}`).join(' ');
  // One reading alone still shows as a short dash.
  if (present.length === 1) return `M${line} h4`;
  return area ? `M${line} L${x(present[present.length - 1].at, total).toFixed(1)},${height} L${x(present[0].at, total).toFixed(1)},${height} Z` : `M${line}`;
}

/** Power as touching bars, one path per zone (or a single one without an FTP). */
export function powerBars({ points, total }, top, height, ftp) {
  const present = points.filter(point => Number.isFinite(point.power));
  const paths = {};
  present.forEach((point, index) => {
    const before = present[index - 1], after = present[index + 1];
    const left = before ? (before.at + point.at) / 2 : 0;
    const right = after ? (point.at + after.at) / 2 : total;
    const zone = ftp ? powerZone(point.power, ftp) : 3;
    const from = x(before ? left : point === points[0] ? 0 : point.at, total), to = x(after ? right : point === points[points.length - 1] ? total : point.at, total);
    (paths[zone] ||= []).push(`M${from.toFixed(1)},${height}V${(height - Math.min(1, point.power / top) * height).toFixed(1)}H${(to + .4).toFixed(1)}V${height}z`);
  });
  return Object.entries(paths).map(([zone, parts]) => ({ zone: Number(zone), d: parts.join('') }));
}

/** At most seven labels on full minutes. */
export function ticks(total) {
  const step = [60, 120, 300, 600, 900, 1800, 3600, 7200, 14400].find(value => total / value <= 6.5) || 28800;
  const marks = Array.from({ length: Math.floor(total / step) + 1 }, (_, index) => index * step);
  return marks.map(at => ({ at, label: `${Math.floor(at / 3600)}:${String(Math.floor(at / 60) % 60).padStart(2, '0')}` }));
}

export function nearestPoint(points, target, read = point => point.at) {
  let best = 0;
  points.forEach((point, index) => { if (Math.abs(read(point) - target) < Math.abs(read(points[best]) - target)) best = index; });
  return best;
}

/** One value between two moments as at most `count` averages, for the small curve of an interval. */
export function excerpt(points, key, from, to, count = 30) {
  const values = points.filter(point => point.at > from && point.at <= to && Number.isFinite(point[key])).map(point => point[key]);
  const size = Math.max(1, values.length / count);
  return Array.from({ length: Math.min(count, values.length) }, (_, index) => mean(values.slice(Math.floor(index * size), Math.max(Math.floor(index * size) + 1, Math.floor((index + 1) * size)))));
}

// ─── Laps ───
const near = (value, reference, share) => Math.abs(value - reference) <= reference * share;
const lapSpeed = lap => lap.distanceKm > 0 && lap.timerSeconds > 0 ? lap.distanceKm / lap.timerSeconds * 3600 : lap.speedAvg ?? null;
const COOLDOWN = { run: 'Auslaufen', swim: 'Ausschwimmen', ride: 'Ausfahren' };

/** Laps with start time, speed and name; `strong` marks the fast ones where a session has two clearly different speeds.
    Intervals are recognised only when hard and easy laps take turns. Automatic laps (all the same distance or time)
    never count as intervals, however hilly the ride. */
export function readLaps(laps = [], sport) {
  let start = 0;
  const rows = laps.map((lap, index) => {
    const seconds = Number.isFinite(lap.timerSeconds) ? lap.timerSeconds : 0;
    const row = { ...lap, index, start, seconds, speed: lapSpeed(lap), strong: true, hard: false, name: `Runde ${index + 1}` };
    start += seconds;
    return row;
  });
  const counted = rows.filter(row => row.seconds >= 10);
  const measure = sport === 'ride' && counted.some(row => row.power > 0) ? 'power' : 'speed';
  const none = { rows, measure, intervals: null };
  if (counted.length < 3) return none;
  const level = row => row[measure] || 0;
  const sorted = [...counted].sort((a, b) => level(a) - level(b));
  const clear = (slow, fast) => mean(fast.map(level)) >= mean(slow.map(level)) * (measure === 'power' ? 1.25 : 1.12);
  // Rests at the pool edge or standing still are easy whatever the warm-up was; the widest step splits the rest.
  const standing = sorted.filter(row => level(row) < level(sorted[sorted.length - 1]) * .25), moving = sorted.slice(standing.length);
  let cut = 1;
  moving.forEach((row, index) => { if (index && level(row) - level(moving[index - 1]) > level(moving[cut]) - level(moving[cut - 1])) cut = index; });
  if (standing.length && (moving.length < 2 || !clear(moving.slice(0, cut), moving.slice(cut)))) cut = 0;
  const easy = [...standing, ...moving.slice(0, cut)], hard = moving.slice(cut).sort((a, b) => a.index - b.index);
  if (hard.length < 2 || !clear(easy, hard)) return none;
  easy.forEach(row => { row.strong = false; });
  const full = counted.slice(0, -1);
  const automatic = ['distanceKm', 'seconds'].some(key => {
    const usual = median(full.map(row => row[key] || 0));
    return usual > 0 && full.every(row => near(row[key] || 0, usual, .02));
  });
  const turns = hard.every((row, index) => !index || easy.some(rest => rest.index > hard[index - 1].index && rest.index < row.index));
  if (automatic || !turns) return none;
  const first = hard[0].index, last = hard[hard.length - 1].index;
  rows.forEach(row => { row.name = row.index < first ? 'Aufwärmen' : row.index > last ? COOLDOWN[sport] || 'Ausklang' : 'Pause'; });
  hard.forEach((row, index) => { row.hard = true; row.name = `Intervall ${index + 1}`; });
  const same = key => { const usual = median(hard.map(row => row[key] || 0)); return usual > 0 && hard.every(row => near(row[key] || 0, usual, .05)) ? usual : null; };
  const rests = rows.filter(row => row.index > first && row.index < last && !row.hard && row.seconds >= 10);
  const rest = median(rests.map(row => row.seconds));
  return { rows, measure, intervals: {
    laps: hard, seconds: same('seconds'), distanceKm: same('distanceKm'), average: mean(hard.map(level)),
    rest: rests.every(row => near(row.seconds, rest, .1)) ? rest : null,
  } };
}

const roundTime = seconds => {
  const value = seconds >= 60 ? Math.round(seconds / 5) * 5 : Math.round(seconds);
  return value < 60 ? `${value} s` : value % 60 ? `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')} min` : `${value / 60} min`;
};
const roundDistance = km => km < 1 ? `${Math.round(km * 100) * 10} m` : `${(Math.round(km * 10) / 10).toLocaleString('de-DE')} km`;

/** "4 × 8 min", "6 × 1 km", or only the count when the intervals differ. Runs and swims name the distance when it is even. */
export function intervalTitle({ laps, seconds, distanceKm }, sport) {
  const evenDistance = distanceKm && (distanceKm >= 1 ? near(distanceKm, Math.round(distanceKm * 10) / 10, .015) : near(distanceKm, Math.round(distanceKm * 20) / 20, .03));
  const size = sport !== 'ride' && evenDistance ? roundDistance(distanceKm) : seconds ? roundTime(seconds) : distanceKm ? roundDistance(distanceKm) : null;
  return size ? `${laps.length} × ${size}` : `${laps.length} Intervalle`;
}
export const restText = ({ rest }) => rest ? `dazwischen ${roundTime(rest)} locker` : '';
