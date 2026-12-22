import { paceLabel } from './coachOnboarding';

// Numbers and times on the activity pages. Missing values stay a dash, zero is a recorded value.
export const number = (value, digits = 0) => Number.isFinite(value) ? value.toLocaleString('de-DE', { maximumFractionDigits: digits }) : '—';
export const fixed = (value, digits = 1) => Number.isFinite(value) ? value.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—';

/** 77 min as "1:17:00", 4 min 12 s as "4:12"; long keeps the hour, so a running readout does not change its width. */
export function clock(seconds, long = false) {
  if (!Number.isFinite(seconds)) return '—';
  const value = Math.round(seconds), hours = Math.floor(value / 3600), minutes = Math.floor(value / 60) % 60;
  const rest = String(value % 60).padStart(2, '0');
  return hours || long ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

export const hours = seconds => {
  if (!Number.isFinite(seconds)) return '—';
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} h`;
};

/** Runs read speed as minutes per km, swims as minutes per 100 m, everything else as km/h. */
export function speedStyle(sport) {
  const metres = sport === 'run' ? 1000 : sport === 'swim' ? 100 : null;
  if (!metres) return { unit: 'km/h', metres, format: speed => fixed(speed) };
  return { unit: metres === 1000 ? '/km' : '/100 m', metres, format: speed => speed > 0 ? paceLabel(metres * 3.6 / speed) : '—' };
}

export const timerSeconds = activity => activity.fitDetails?.timerSeconds ?? activity.timerSeconds ?? (Number.isFinite(activity.duration) ? activity.duration * 60 : null);

/** km/h over the active time; the recorded average stands in when distance or time is missing. */
export function averageSpeed(activity) {
  const seconds = timerSeconds(activity);
  if (activity.distance > 0 && seconds > 0) return activity.distance / seconds * 3600;
  return activity.speedAvg > 0 ? activity.speedAvg : null;
}

export const activityDate = value => {
  const date = new Date(value);
  return `${date.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}, ${date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;
};
