import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { fixed, hours, number, speedStyle } from './activityFormat';
import { request } from './CoachChat';
import ElevationProfile from './ElevationProfile';
import { Icon } from './icons';
import PlannerMap from './PlannerMap';
import {
  EMPTY_PLAN, MAX_POINTS, PROFILES, addPoint, backToStart, clearPoints, estimate, gpx, gpxFileName, history, insertAfter, isFull, isLoop,
  levelSpeed, measure, movePoint, newPoint, pinsOf, pointAt, removePoint, reversePoints, startHistory, waysByKey, withProfile,
} from './routePlan';
import useWays from './useWays';
import './BatchImport.css';
import './RoutePlanner.css';

const TAUGHT_KEY = 'trainhub-route-line-moved';
const readTaught = () => { try { return window.localStorage.getItem(TAUGHT_KEY) === '1'; } catch { return false; } };
const byFinger = () => !!window.matchMedia?.('(pointer: coarse)').matches;
const nameFor = ({ profile, distance }) => `${PROFILES[profile].label} ${fixed(distance / 1000)} km`;
// A name that nobody has typed goes on following the route.
const typedName = route => route.name === nameFor(route) ? '' : route.name;

/** The next step in words, until the athlete has once moved the line. */
function nextStep(count, taught, finger) {
  if (!count) return finger ? 'Tipp auf die Karte, um den Start zu setzen.' : 'Klick auf die Karte, um den Start zu setzen.';
  if (count === 1) return finger ? 'Tipp auf das nächste Ziel. Die Route folgt den Straßen.' : 'Klick auf das nächste Ziel. Die Route folgt den Straßen.';
  if (taught) return '';
  return finger ? 'Halte die Linie gedrückt und zieh sie auf eine andere Straße.' : 'Zieh die Linie auf eine andere Straße, um die Route zu verlegen.';
}

function Question({ title, text, onClose, children }) {
  const box = useRef(null);
  useEffect(() => { box.current?.focus(); }, []);
  return <div className="batch-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={box} tabIndex="-1" className="batch-dialog planner-question" role="dialog" aria-modal="true" aria-labelledby="planner-question"
      onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
      <header className="batch-header"><div><h2 id="planner-question">{title}</h2><p>{text}</p></div></header>
      <footer className="batch-footer">{children}</footer>
    </section>
  </div>;
}

/** One route on the map, with its figures and saving. It stays mounted while other pages are open, so nothing planned gets lost.
    A changed `leaveRequest` asks to go back to the list; unsaved changes are asked about first. */
export default function RoutePlanner({ apiBase, id, start, phone, visible, leaveRequest, onSaved, onDeleted, onClose }) {
  const [{ past, plan, future }, dispatch] = useReducer(history, EMPTY_PLAN, startHistory);
  const { legs, problem, remember, retry } = useWays(apiBase, plan);
  const [saved, setSaved] = useState({ id, plan: EMPTY_PLAN, name: '', title: '' });
  const [name, setName] = useState('');
  const [opened, setOpened] = useState(!id);
  const [selectedId, setSelectedId] = useState(null);
  const [place, setPlace] = useState(null);
  const [fitRequest, setFitRequest] = useState(0);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [taught, setTaught] = useState(readTaught);
  const [finger] = useState(byFinger);
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const store = (row, stored) => { setSaved({ id: row.id, plan: stored, name: typedName(row), title: row.name }); setName(typedName(row)); };
  useEffect(() => {
    if (!id) return undefined;
    let active = true;
    request(apiBase, `/api/routes/${id}`).then(data => {
      if (!active) return;
      const points = data.points.map(([lat, lng]) => newPoint({ lat, lng })), stored = { profile: data.profile, points };
      remember(waysByKey(data.profile, points, data.legs));
      dispatch({ type: 'open', plan: stored });
      store(data, stored); setOpened(true);
    }).catch(problem => { if (active) setError(problem.message); });
    return () => { active = false; };
  }, [apiBase, id, remember]);

  const current = useMemo(() => measure(legs), [legs]);
  // Between a change and its answer the last complete route stays on show, so that the page does not jump.
  const last = useRef(null);
  if (current || !legs.length) last.current = current;
  const route = last.current, series = route?.series;
  const index = series && place?.series === series ? place.index : null;
  const pins = useMemo(() => pinsOf(plan, legs), [plan, legs]);
  const selected = pins.find(pin => pin.id === selectedId);
  const failed = legs.find(leg => leg.way?.error);
  const count = plan.points.length, { hint, sport } = PROFILES[plan.profile];
  const title = name.trim() || (route ? nameFor({ profile: plan.profile, distance: route.distance }) : '');
  const changed = plan !== saved.plan || name.trim() !== saved.name, dirty = changed && count > 1;
  const savable = !!current && !busy && (changed || !saved.id);

  const change = step => { dispatch({ change: step }); setSelectedId(null); };
  const step = type => { dispatch({ type }); setSelectedId(null); };
  const insert = (after, position) => {
    change(insertAfter(after, position));
    if (!taught) { setTaught(true); try { window.localStorage.setItem(TAUGHT_KEY, '1'); } catch { /* Private mode: the hint comes again. */ } }
  };

  const save = async () => {
    setBusy(true); setError('');
    try {
      const row = await request(apiBase, `/api/routes${saved.id ? `/${saved.id}` : ''}`, saved.id ? 'PUT' : 'POST', {
        name: title, profile: plan.profile, points: plan.points.map(({ lat, lng }) => [lat, lng]), legs: legs.map(leg => leg.way),
        ascent: current.ascent, descent: current.descent,
      });
      store(row, plan); onSaved(row);
      return true;
    } catch (problem) { setError(`Die Route konnte nicht gespeichert werden. ${problem.message}`); return false; } finally { setBusy(false); }
  };
  const remove = async () => {
    setQuestion(''); setBusy(true); setError('');
    try { await request(apiBase, `/api/routes/${saved.id}`, 'DELETE'); onDeleted(saved.id); } catch (problem) { setError(`Die Route konnte nicht gelöscht werden. ${problem.message}`); setBusy(false); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([gpx(title, plan.profile, current.points)], { type: 'application/gpx+xml' }));
    const link = document.createElement('a');
    link.href = url; link.download = gpxFileName(title);
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const answered = useRef(leaveRequest);
  useEffect(() => {
    if (leaveRequest === answered.current) return;
    answered.current = leaveRequest;
    if (dirty) setQuestion('leave'); else onClose();
  }, [leaveRequest, dirty, onClose]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => {
    if (!visible) return undefined;
    const key = event => {
      if (event.target.closest?.('input, textarea, [role="dialog"]')) return;
      const pressed = event.key.toLowerCase(), command = event.ctrlKey || event.metaKey;
      const act = command && pressed === 'z' ? () => step(event.shiftKey ? 'redo' : 'undo')
        : command && pressed === 'y' ? () => step('redo')
        : selectedId && (pressed === 'delete' || pressed === 'backspace') ? () => change(removePoint(selectedId))
        : selectedId && pressed === 'escape' ? () => setSelectedId(null) : null;
      if (act) { event.preventDefault(); act(); }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [visible, selectedId]);

  if (!opened) return <div className="planner-loading">{error
    ? <p role="alert">Die Route konnte nicht geöffnet werden. {error} <button type="button" onClick={onClose}>Zurück zur Liste</button></p>
    : <p role="status">Route wird geladen…</p>}</div>;

  const note = problem ? <p className="bad">{problem} <button type="button" onClick={retry}>Erneut versuchen</button></p>
    : failed ? <p className="bad">{failed.way.error}</p>
    : legs.length && !current ? <p className="wait">Route wird berechnet…</p>
    : isFull(plan) ? <p>Mehr als {MAX_POINTS} Punkte sind nicht möglich.</p>
    : nextStep(count, taught, finger) ? <p>{nextStep(count, taught, finger)}</p> : null;
  const speed = speedStyle(sport), own = start?.speed?.[sport];
  const heights = <section className="planner-heights" aria-label="Höhenprofil">{series
    ? <ElevationProfile series={series} index={index} onIndex={next => setPlace(next == null ? null : { series, index: next })} />
    : <p>{route ? 'Für diese Route gibt es keine Höhendaten.' : 'Das Höhenprofil erscheint, sobald die Route zwei Punkte hat.'}</p>}</section>;
  const figure = (term, value, unit) => <div><dt>{term}</dt><dd>{value}{unit && <small> {unit}</small>}</dd></div>;

  return <div className={`planner${phone ? ' planner-phone' : ''}`}>
    <section className="planner-map" aria-label="Karte">
      {start && <PlannerMap start={start.position} sharedServer={start.sharedServer} phone={phone} legs={legs} pins={pins} selectedId={selectedId} fitRequest={fitRequest}
        spot={index == null ? null : pointAt(route.points, series.points[index].at)}
        onAdd={position => change(addPoint(position))} onInsert={insert} onMove={(point, position) => change(movePoint(point, position))} onSelect={setSelectedId} />}
      <div className="planner-tools">
        <button type="button" className="activity-button" aria-label="Rückgängig" title="Rückgängig" disabled={!past.length} onClick={() => step('undo')}><Icon name="undo" size={18} /></button>
        <button type="button" className="activity-button" aria-label="Wiederholen" title="Wiederholen" disabled={!future.length} onClick={() => step('redo')}><Icon name="redo" size={18} /></button>
      </div>
      <div className="route-buttons">
        <button type="button" className="activity-button" aria-label="Gesamte Route zeigen" title="Gesamte Route zeigen" disabled={!legs.length} onClick={() => setFitRequest(value => value + 1)}><Icon name="fit" size={18} /></button>
      </div>
      <div className="planner-notes" aria-live="polite">{note}</div>
      {selected && <div className="planner-selection" role="group" aria-label={`${selected.label} bearbeiten`}>
        <strong>{selected.label}</strong>
        {selected.id !== plan.points[count - 1].id && <button type="button" className="knopf" onClick={() => change(addPoint(plan.points.find(point => point.id === selectedId)))}>Hierher zurück</button>}
        <button type="button" className="knopf danger" onClick={() => change(removePoint(selectedId))}><Icon name="trash" size={16} />Löschen</button>
        <button type="button" className="icon-knopf" aria-label="Auswahl aufheben" onClick={() => setSelectedId(null)}><Icon name="close" size={16} /></button>
      </div>}
    </section>
    {!phone && heights}
    <aside className="planner-panel" aria-label="Route">
      <div>
        <div role="group" aria-label="Art der Route" className="list-sports">{Object.entries(PROFILES).map(([key, profile]) =>
          <button type="button" key={key} aria-pressed={plan.profile === key} onClick={() => change(withProfile(key))}>{profile.label}</button>)}</div>
        <p className="planner-hint">{hint}</p>
      </div>
      <div>
        <dl className={`planner-figures${legs.length && !current ? ' waiting' : ''}`}>
          {figure('Distanz', route ? fixed(route.distance / 1000) : '—', route && 'km')}
          {figure('Zeit', route ? `≈ ${hours(estimate(route.seconds, plan.profile, start?.speed)).replace(' h', '')}` : '—', route && 'h')}
          {figure('Anstieg', route?.ascent == null ? '—' : number(route.ascent), route?.ascent != null && 'm')}
          {figure('Abstieg', route?.descent == null ? '—' : number(route.descent), route?.descent != null && 'm')}
        </dl>
        <p className="planner-hint">Zeit geschätzt mit {speed.format(levelSpeed(plan.profile, start?.speed))} {speed.unit} im Flachen{own ? ', deinem üblichen Tempo' : ''}.</p>
      </div>
      {phone && series && heights}
      <div className="planner-steps">
        <button type="button" className="knopf" disabled={count < 2 || isLoop(plan.points)} onClick={() => change(backToStart)}><Icon name="loop" size={16} />Zurück zum Start</button>
        <button type="button" className="knopf" disabled={count < 2} onClick={() => change(reversePoints)}><Icon name="reverse" size={16} />Umkehren</button>
        <button type="button" className="knopf" disabled={!count} onClick={() => change(clearPoints)}><Icon name="close" size={16} />Alles löschen</button>
      </div>
      <form className="planner-save" onSubmit={event => { event.preventDefault(); if (savable) save(); }}>
        <label>Name<input type="text" value={name} maxLength={120} placeholder={title || 'Meine Runde'} onChange={event => setName(event.target.value)} /></label>
        <button type="submit" className="knopf haupt" disabled={!savable}>{busy ? 'Einen Moment…' : saved.id && !changed ? 'Gespeichert' : 'Route speichern'}</button>
        <button type="button" className="knopf" disabled={!current} onClick={download}><Icon name="download" size={16} />Als GPX herunterladen</button>
        {saved.id && <button type="button" className="knopf danger" disabled={busy} onClick={() => setQuestion('delete')}><Icon name="trash" size={16} />Route löschen</button>}
        {error && <p role="alert" className="planner-error">{error}</p>}
      </form>
      <p className="planner-hint">{start?.sharedServer === false ? 'Die Wege findet dein eigener Routendienst.'
        : 'Die Wege findet der Routendienst von OpenStreetMap (FOSSGIS). Er bekommt nur die Punkte, keine Namen und keine Aufzeichnungen.'}</p>
    </aside>
    {question === 'leave' && <Question title="Änderungen speichern?" onClose={() => setQuestion('')}
      text={current ? 'Diese Route hat Änderungen, die noch nicht gespeichert sind.' : 'Diese Route ist noch nicht vollständig berechnet und kann so nicht gespeichert werden.'}>
      <button type="button" onClick={() => setQuestion('')}>Weiter planen</button>
      <button type="button" className="danger" onClick={onClose}>Verwerfen</button>
      {current && <button type="button" className="batch-primary" disabled={busy} onClick={async () => { if (await save()) onClose(); else setQuestion(''); }}>Speichern</button>}
    </Question>}
    {question === 'delete' && <Question title="Route löschen?" text={`„${saved.title}“ wird endgültig gelöscht.`} onClose={() => setQuestion('')}>
      <button type="button" onClick={() => setQuestion('')}>Abbrechen</button>
      <button type="button" className="danger" onClick={remove}>Endgültig löschen</button>
    </Question>}
  </div>;
}
