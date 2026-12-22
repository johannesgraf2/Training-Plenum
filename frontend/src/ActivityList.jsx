import React, { useEffect, useMemo, useState } from 'react';
import './ActivityList.css';
import { PLOT, axis, linePath, powerBars } from './activityChart';
import { averageSpeed, fixed, hours, number, speedStyle, timerSeconds } from './activityFormat';
import { Icon } from './icons';
import { sportColor, sportLabels } from './sports';
import { localDate } from './workoutModel';

const WEEKS = 8;
const BATCH = 40;
const ORDER = ['ride', 'run', 'swim'];
const total = (list, read) => list.reduce((sum, item) => sum + (read(item) || 0), 0);
const mondayKey = date => { const day = new Date(date); return localDate(new Date(day.getFullYear(), day.getMonth(), day.getDate() - (day.getDay() + 6) % 7)); };
const weekNumber = monday => {
  const thursday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 3);
  const first = new Date(thursday.getFullYear(), 0, 4);
  return 1 + Math.round((thursday - new Date(first.getFullYear(), 0, 4 - (first.getDay() + 6) % 7 + 3)) / 604800000);
};
const weekSpan = (monday, style) => {
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const month = date => date.toLocaleDateString('de-DE', { month: style });
  const year = sunday.getFullYear() === new Date().getFullYear() ? '' : ` ${sunday.getFullYear()}`;
  return `${monday.getDate()}. ${month(monday) === month(sunday) ? '' : `${month(monday)} `}bis ${sunday.getDate()}. ${month(sunday)}${year}`;
};
const shortDate = date => new Date(date).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
const weekday = date => new Date(date).toLocaleDateString('de-DE', { weekday: 'short' });
const kilometres = km => km > 0 ? `${fixed(km)} km` : '—';

/** Watts for rides with a power meter, pace or speed for everything else. */
function effort(activity, preview) {
  // Average watts first and normalized watts a moment later would look like a mistake.
  if (activity.sport === 'ride' && activity.power && preview === undefined) return '';
  if (activity.sport === 'ride' && (preview?.np || activity.power)) return `${number(preview?.np || activity.power)} W`;
  const speed = speedStyle(activity.sport), average = averageSpeed(activity);
  return average ? `${speed.format(average)} ${speed.unit}` : '—';
}

function Route({ activity, preview }) {
  return <svg className="list-route" viewBox="0 0 100 100" aria-hidden="true">{preview?.route
    ? <path d={preview.route} style={{ stroke: sportColor(activity.sport) }} /> : preview && <circle cx="50" cy="50" r="10" style={{ fill: sportColor(activity.sport) }} />}</svg>;
}

function Curve({ activity, preview, ftp }) {
  const drawing = useMemo(() => {
    if (!preview?.curve) return null;
    const { key, values } = preview.curve;
    const series = { points: values.map((value, at) => ({ at, [key]: value })), total: values.length - 1 };
    const range = axis(series.points, key);
    if (key === 'power') return powerBars(series, Math.max(range[1], (ftp || 0) * 1.15), 100, ftp).map(({ zone, d }) => <path key={zone} d={d} style={{ fill: `var(--z${zone + 1})` }} />);
    // From zero for speed, so an easy and a fast session differ in height; heart rate never gets near zero.
    return <path d={linePath(series, key, key === 'speed' ? [0, range[1]] : [range[0] - 30, range[1]], 100, { area: true, pad: 0 })} style={{ fill: sportColor(activity.sport) }} opacity=".5" />;
  }, [activity.sport, preview, ftp]);
  return <svg className="list-curve" viewBox={`0 0 ${PLOT} 100`} preserveAspectRatio="none" aria-hidden="true">{drawing}</svg>;
}

/** Every activity, week by week. Route, curve and load come in batches for the weeks on screen. */
export default function ActivityList({ apiBase, activities, loading, user, phone, searching, onOpenActivity }) {
  const [sport, setSport] = useState('all');
  const [query, setQuery] = useState('');
  const [weeks, setWeeks] = useState(WEEKS);
  // Load and zone colours depend on FTP and HFmax; changed values fetch the previews again.
  const stamp = `${user?.ftp}|${user?.maxHr}`;
  const [loaded, setLoaded] = useState({ stamp, previews: {} });
  const previews = loaded.stamp === stamp ? loaded.previews : {};

  const sports = useMemo(() => {
    const present = [...new Set(activities.map(a => a.sport))];
    return [...ORDER.filter(id => present.includes(id)), ...present.filter(id => !ORDER.includes(id))];
  }, [activities]);
  const search = query.trim().toLocaleLowerCase('de');
  const found = useMemo(() => activities.filter(a => (sport === 'all' || a.sport === sport)
    && (!search || `${a.title} ${a.notes || ''}`.toLocaleLowerCase('de').includes(search))), [activities, sport, search]);
  const groups = useMemo(() => {
    const result = new Map();
    found.forEach(a => { const key = mondayKey(a.date); if (!result.has(key)) result.set(key, []); result.get(key).push(a); });
    return [...result];
  }, [found]);
  const shown = groups.slice(0, weeks);

  const wanted = shown.flatMap(([, list]) => list).map(a => a.id).filter(id => !(id in previews)).slice(0, BATCH).join(',');
  useEffect(() => {
    if (!wanted) return undefined;
    let active = true;
    const store = data => { if (active) setLoaded(current => ({ stamp, previews: { ...(current.stamp === stamp ? current.previews : {}), ...Object.fromEntries(wanted.split(',').map(id => [id, data[id] || null])) } })); };
    // Without previews the list still shows every stored value.
    fetch(`${apiBase}/api/activities/previews?ids=${encodeURIComponent(wanted)}`).then(response => (response.ok ? response.json() : {})).then(store, () => store({}));
    return () => { active = false; };
  }, [apiBase, wanted, stamp]);

  const year = new Date().getFullYear();
  const thisYear = found.filter(a => new Date(a.date).getFullYear() === year);
  const counted = search ? found : thisYear;
  const summary = `${number(counted.length)} ${counted.length === 1 ? 'Einheit' : 'Einheiten'}${search ? ' gefunden' : ` in ${year}`} · ${number(total(counted, timerSeconds) / 3600)} h · ${number(total(counted, a => a.distance))} km`;
  const heaviest = Math.max(1, ...shown.flatMap(([, list]) => list).map(a => previews[a.id]?.load || 0));

  const row = a => {
    const preview = previews[a.id], load = preview?.load;
    if (phone) return <button type="button" className="list-row" onClick={() => onOpenActivity(a)}>
      <Route activity={a} preview={preview} />
      <span className="list-title"><strong>{a.title}</strong><span>{[weekday(a.date), hours(timerSeconds(a)), a.distance > 0 && kilometres(a.distance)].filter(Boolean).join(' · ')}</span></span>
      <span className="list-side"><Curve activity={a} preview={preview} ftp={user?.ftp} /><b>{effort(a, preview)}</b></span>
    </button>;
    return <button type="button" className="list-row list-grid" onClick={() => onOpenActivity(a)}>
      <span className="list-name"><Route activity={a} preview={preview} />
        <span className="list-title"><strong>{a.title}</strong><span>{shortDate(a.date)}{!ORDER.includes(a.sport) && ` · ${sportLabels[a.sport] || a.sport}`}</span>{a.notes?.trim() && <span>{a.notes.trim().split('\n')[0]}</span>}</span></span>
      <Curve activity={a} preview={preview} ftp={user?.ftp} />
      <span>{hours(timerSeconds(a))}</span><span>{kilometres(a.distance)}</span>
      <span>{Number.isFinite(a.elevation) ? `${number(a.elevation)} m` : '—'}</span><span>{a.hrAvg > 0 ? `${a.hrAvg} bpm` : '—'}</span><span>{effort(a, preview)}</span>
      <span className="list-load"><i>{load > 0 && <i style={{ width: `${load / heaviest * 100}%` }} />}</i><b>{load != null ? number(load) : preview === undefined ? '' : '—'}</b></span>
    </button>;
  };

  return <div className={`activity-list-page${phone ? ' phone' : ''}`}>
    <header className="list-head">
      {!phone && <div><h1>Aktivitäten</h1>{!!activities.length && <p>{summary}</p>}</div>}
      {!!activities.length && <div className="list-tools">
        {sports.length > 1 && <div role="group" aria-label="Sportart" className="list-sports">{['all', ...sports].map(id => <button type="button" key={id} aria-pressed={sport === id} onClick={() => { setSport(id); setWeeks(WEEKS); }}>{id === 'all' ? 'Alle' : sportLabels[id] || id}</button>)}</div>}
        {(!phone || searching) && <label className="list-search"><Icon name="search" size={18} /><input type="search" autoFocus={phone} aria-label="Aktivitäten durchsuchen" placeholder="Titel oder Notiz" value={query} onChange={event => { setQuery(event.target.value); setWeeks(WEEKS); }} /></label>}
      </div>}
      {phone && !!activities.length && <p>{summary}</p>}
    </header>
    {shown.map(([key, list], index) => {
      const monday = new Date(`${key}T12:00:00`);
      const loads = list.map(a => previews[a.id]?.load);
      const sum = loads.some(value => value != null) ? total(loads, value => value) : null;
      return <section key={key} className="list-week" aria-label={`Kalenderwoche ${weekNumber(monday)}`}>
        <div className="list-week-head"><h2>KW {weekNumber(monday)} <span>{weekSpan(monday, phone ? 'short' : 'long')}</span></h2>
          <p><b>{hours(total(list, timerSeconds))}</b> · {fixed(total(list, a => a.distance))} km{!phone && sum != null && ` · Belastung ${number(sum)}`}</p></div>
        {!phone && !index && <div className="list-grid list-columns" aria-hidden="true"><span>Aktivität</span><span>Verlauf</span><span>Dauer</span><span>Distanz</span><span>Anstieg</span><span>Ø Puls</span><span>Watt / Pace</span><span>Belastung</span></div>}
        <ul>{list.map(a => <li key={a.id}>{row(a)}</li>)}</ul>
      </section>;
    })}
    {!shown.length && !loading && !!activities.length && <p className="list-empty">Keine Aktivität passt dazu. <button type="button" onClick={() => { setQuery(''); setSport('all'); }}>Filter zurücksetzen</button></p>}
    {groups.length > weeks && <button type="button" className="knopf list-more" onClick={() => setWeeks(weeks + WEEKS)}>Ältere Wochen anzeigen</button>}
  </div>;
}
