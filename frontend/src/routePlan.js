// Planning a route: the points the athlete sets, the ways between them and what follows from both. No React and no map.
import { distanceMetres } from './routeGeometry';

export const PROFILES = {
  road: { label: 'Rennrad', hint: 'Asphalt, ruhige Straßen und Radwege', sport: 'ride' },
  gravel: { label: 'Gravel', hint: 'Abseits vom Verkehr, auch unbefestigt', sport: 'ride' },
  run: { label: 'Laufen', hint: 'Fuß-, Feld- und Waldwege', sport: 'run' },
};
export const MAX_POINTS = 100; // as in route_planner.py
export const EMPTY_PLAN = { profile: 'road', points: [] };

// ─── Changes ───
// Each one is a function from plan to plan, so it can be undone and applied to whatever the plan is by then.
let lastId = 0;
const round = value => Math.round(value * 1e6) / 1e6;
export const newPoint = ({ lat, lng }) => ({ id: ++lastId, lat: round(lat), lng: round(lng) });
const same = (a, b) => a.lat === b.lat && a.lng === b.lng;
export const isFull = plan => plan.points.length >= MAX_POINTS;
export const isLoop = points => points.length > 2 && same(points[0], points[points.length - 1]);

export const addPoint = position => {
  const point = newPoint(position);
  return plan => isFull(plan) ? plan : { ...plan, points: [...plan.points, point] };
};
export const insertAfter = (id, position) => {
  const point = newPoint(position);
  return plan => {
    const index = plan.points.findIndex(other => other.id === id);
    return index < 0 || isFull(plan) ? plan : { ...plan, points: [...plan.points.slice(0, index + 1), point, ...plan.points.slice(index + 1)] };
  };
};
/** A round trip stays closed: its start and its end move together. */
export const movePoint = (id, position) => plan => {
  const { points } = plan, index = points.findIndex(point => point.id === id), last = points.length - 1;
  if (index < 0) return plan;
  const both = isLoop(points) && (index === 0 || index === last);
  const { lat, lng } = newPoint(position);
  return { ...plan, points: points.map((point, at) => at === index || (both && (at === 0 || at === last)) ? { ...point, lat, lng } : point) };
};
export const removePoint = id => plan => plan.points.some(point => point.id === id) ? { ...plan, points: plan.points.filter(point => point.id !== id) } : plan;
export const reversePoints = plan => ({ ...plan, points: [...plan.points].reverse() });
export const backToStart = plan => plan.points.length < 2 || isLoop(plan.points) ? plan : addPoint(plan.points[0])(plan);
export const clearPoints = plan => plan.points.length ? { ...plan, points: [] } : plan;
export const withProfile = profile => plan => plan.profile === profile ? plan : { ...plan, profile };

export const startHistory = plan => ({ past: [], plan, future: [] });
export function history(state, action) {
  const { past, plan, future } = state;
  if (action.type === 'open') return startHistory(action.plan);
  if (action.type === 'undo') return past.length ? { past: past.slice(0, -1), plan: past[past.length - 1], future: [plan, ...future] } : state;
  if (action.type === 'redo') return future.length ? { past: [...past, plan], plan: future[0], future: future.slice(1) } : state;
  const next = action.change(plan);
  return next === plan ? state : { past: [...past, plan], plan: next, future: [] };
}

// ─── Ways ───
const place = point => `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
export const wayKey = (profile, from, to) => `${profile}|${place(from)}|${place(to)}`;

/** The plan as legs from point to point, each with its way as far as it is known: { points, distance, seconds } or { error }. */
export const legsOf = (plan, known) => plan.points.slice(1).map((to, index) => {
  const from = plan.points[index], key = wayKey(plan.profile, from, to);
  return { key, from, to, way: known[key] || null };
});

/** The points to ask the server for: from the first unknown leg to the last, so one request is enough. */
export function missingPoints(legs) {
  const open = legs.map((leg, index) => leg.way ? -1 : index).filter(index => index >= 0);
  if (!open.length) return [];
  const asked = legs.slice(open[0], open[open.length - 1] + 1);
  return [asked[0].from, ...asked.map(leg => leg.to)];
}

export const waysByKey = (profile, points, ways) => Object.fromEntries(ways.map((way, index) => [wayKey(profile, points[index], points[index + 1]), way]));

/** All ways as one line, every point with its distance from the start in metres. */
export function joinWays(legs) {
  const points = [];
  let at = 0;
  legs.forEach(({ way }) => (way?.points || []).forEach(([lat, lng, elevation]) => {
    const last = points[points.length - 1];
    if (last && last.lat === lat && last.lng === lng) return;
    if (last) at += distanceMetres(last, { lat, lng });
    points.push({ lat, lng, elevation, at });
  }));
  return { points, total: at };
}

/** What the map shows for the points: a round trip has one marker for its start and its end. Markers sit on the way, not beside it. */
export function pinsOf({ points }, legs) {
  const last = points.length - 1, loop = isLoop(points);
  return points.map((point, index) => {
    const before = legs[index - 1]?.way?.points, after = legs[index]?.way?.points;
    const [lat, lng] = before ? before[before.length - 1] : after ? after[0] : [point.lat, point.lng];
    const pin = { id: point.id, ids: [point.id], position: [lat, lng], kind: 'via', text: String(index), label: `Punkt ${index}` };
    if (index === 0) return { ...pin, kind: 'start', text: 'S', label: 'Start' };
    if (index === last) return loop ? { ...pin, ids: [point.id, points[0].id], kind: 'start', text: 'S', label: 'Start und Ziel' } : { ...pin, kind: 'finish', text: 'Z', label: 'Ziel' };
    return pin;
  }).slice(loop ? 1 : 0);
}

/** Everything the page tells about a complete route; null while a way is missing. Without heights: no ascent and no chart. */
export function measure(legs) {
  if (!legs.length || !legs.every(leg => leg.way?.points)) return null;
  const line = joinWays(legs), heights = smoothHeights(line);
  const sum = key => legs.reduce((total, leg) => total + leg.way[key], 0);
  return { points: line.points, distance: sum('distance'), seconds: sum('seconds'),
    ...(heights ? climb(heights) : { ascent: null, descent: null }), series: heights && line.total > 0 ? heightSeries(heights) : null };
}

// ─── Heights ───
const STEP = 30, WINDOW = 300, THRESHOLD = 5;

/** The height every 30 m, averaged over 300 m. The height model behind the routing server is far rougher than a road: added
    up as it is, it turns a flat ride into hundreds of metres of climbing. Null when the server knows no heights. */
export function smoothHeights({ points, total }) {
  if (points.length < 2 || !points.every(point => Number.isFinite(point.elevation))) return null;
  const count = Math.max(1, Math.round(total / STEP));
  let next = 1;
  const raw = Array.from({ length: count + 1 }, (_, index) => {
    const at = total * index / count;
    while (next < points.length - 1 && points[next].at < at) next += 1;
    const from = points[next - 1], to = points[next];
    const share = to.at > from.at ? Math.max(0, Math.min(1, (at - from.at) / (to.at - from.at))) : 0;
    return from.elevation + (to.elevation - from.elevation) * share;
  });
  const sums = [0];
  raw.forEach(value => sums.push(sums[sums.length - 1] + value));
  const half = WINDOW / STEP / 2;
  return raw.map((_, index) => {
    const from = Math.max(0, index - half), to = Math.min(raw.length, index + half + 1);
    return { at: total * index / count, elevation: (sums[to] - sums[from]) / (to - from) };
  });
}

/** Metres up and down between the turning points; rises and dips below 5 m do not count. */
export function climb(heights) {
  let up = 0, down = 0, direction = 0, base = heights[0].elevation, low = base, high = base;
  heights.forEach(({ elevation }) => {
    if (elevation > high) high = elevation;
    if (elevation < low) low = elevation;
    if (direction >= 0 && high - elevation >= THRESHOLD) {
      if (direction) up += high - base;
      direction = -1; base = high; low = elevation;
    } else if (direction <= 0 && elevation - low >= THRESHOLD) {
      if (direction) down += base - low;
      direction = 1; base = low; high = elevation;
    }
  });
  if (direction > 0) up += high - base;
  if (direction < 0) down += base - low;
  return { ascent: Math.round(up), descent: Math.round(down) };
}

const CHART_POINTS = 400;
/** The heights for the chart, in the shape the activity charts use; `at` is the distance in metres. */
export function heightSeries(heights) {
  const step = Math.max(1, (heights.length - 1) / (CHART_POINTS - 1));
  const points = Array.from({ length: Math.floor((heights.length - 1) / step + 1e-9) + 1 }, (_, index) => heights[Math.round(index * step)]);
  return { points, total: heights[heights.length - 1].at };
}

/** Labels at round distances, at most seven of them. */
export function distanceTicks(total) {
  const step = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000].find(metres => total / metres <= 6.5) || 500000;
  return Array.from({ length: Math.floor(total / step) + 1 }, (_, index) => ({ at: index * step, label: (index * step / 1000).toLocaleString('de-DE') }));
}

/** The point of a joined line at a distance from its start. */
export function pointAt(points, at) {
  let low = 0, high = points.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (points[middle].at < at) low = middle + 1; else high = middle;
  }
  return points[low];
}

// ─── Time ───
// What the routing server averages on level ground, and what stands in while the athlete has too few recordings.
const SERVER_SPEED = { ride: 23, run: 5 };
const USUAL_SPEED = { ride: 23, run: 10 };

/** Speed on level ground in km/h that the time is reckoned with. */
export const levelSpeed = (profile, speed) => speed?.[PROFILES[profile].sport] || USUAL_SPEED[PROFILES[profile].sport];
/** The server's time knows the hills but rides and walks at its own pace; this turns it into the athlete's. */
export const estimate = (seconds, profile, speed) => seconds * SERVER_SPEED[PROFILES[profile].sport] / levelSpeed(profile, speed);

// ─── GPX ───
const escape = text => text.replace(/[<>&"']/g, sign => `&#${sign.charCodeAt(0)};`).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

export function gpx(name, profile, points) {
  const title = escape(name);
  const track = points.map(({ lat, lng, elevation }) => `<trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}">${Number.isFinite(elevation) ? `<ele>${elevation.toFixed(1)}</ele>` : ''}</trkpt>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Training Plenum" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${title}</name></metadata>
<trk><name>${title}</name><type>${PROFILES[profile].sport === 'run' ? 'running' : 'cycling'}</type><trkseg>
${track.join('\n')}
</trkseg></trk>
</gpx>
`;
}

export const gpxFileName = name => `${name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 80) || 'Route'}.gpx`;
