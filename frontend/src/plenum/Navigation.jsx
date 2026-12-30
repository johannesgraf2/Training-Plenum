import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import { imageUrl, useAppearance } from '../appearance';
import { timeAgo } from '../DataHub';

const AREAS = [
  ['home', 'Heute', 'tiles'], ['body', 'Körper', 'heart'], ['calendar', 'Kalender', 'calendar'],
  ['season', 'Saison', 'flag'], ['dashboard', 'Entwicklung', 'trend'], ['activities', 'Journal', 'journal'],
];
export const OS_PAGES = [...AREAS, ['routes', 'Routen', 'route'], ['coach', 'Coach', 'coach']];
export const osTitle = page => OS_PAGES.find(([key]) => key === page)?.[1];

export const hasDock = page => AREAS.some(([key]) => page === key);

export function Finder({ activities, workouts, ai, onPage, onOpenActivity, onOpenWorkout, onClose }) {
  const dialog = useRef(null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const pages = OS_PAGES.filter(([key]) => ai || key !== 'coach');
  const matches = text => text?.toLocaleLowerCase('de').includes(query.trim().toLocaleLowerCase('de'));
  const results = [
    ...pages.filter(([, text]) => matches(text)).map(([key, text, icon]) => [icon, text, 'Bereich', () => onPage(key)]),
    ...workouts.filter(w => matches(w.name)).slice(0, 5).map(w => ['calendar', w.name, w.date, () => onOpenWorkout(w)]),
    ...activities.filter(a => matches(a.title)).slice(0, 8).map(a => ['activity', a.title, new Date(a.date).toLocaleDateString('de-DE'), () => onOpenActivity(a)]),
  ];
  const go = action => { onClose(); action(); };
  return <dialog ref={dialog} className="os-finder" aria-label="Schnellsuche" onCancel={onClose} onClick={e => { if (e.target === dialog.current) onClose(); }}>
    <div><label><Icon name="search" /><input type="search" aria-label="Bereiche und Einheiten suchen" placeholder="Bereiche und Einheiten suchen"
      value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && results.length) go(results[0][3]); }} />
      <button type="button" aria-label="Suche schließen" onClick={onClose}><Icon name="close" /></button></label>
      {results.map(([icon, text, meta, action], index) => <button key={index} type="button" onClick={() => go(action)}>
        <Icon name={icon} /><span>{text}</span><small>{meta}</small></button>)}
      {!results.length && <p>Keine Treffer</p>}
    </div>
  </dialog>;
}

export function Wallpaper({ apiBase }) {
  const { background, loaded, backgroundImage } = useAppearance(apiBase);
  const photo = background === 'custom' && imageUrl(apiBase, backgroundImage);
  return <div className={`os-sky${photo ? ' os-photo' : loaded && background === 'none' ? ' os-plain' : ''}`} aria-hidden="true">
    {photo && <img alt="" src={photo} />}<i />
  </div>;
}

export function Wordmark({ onPage }) {
  return <button type="button" className="os-brand" onClick={() => onPage('home')} aria-label="Plēnum OS · Heute">
    <svg width="26" height="24" viewBox="0 0 36 30" aria-hidden="true"><path d="M1 27 15 3h7L8 27zm12 0L26 5l4 7-9 15zm12 0 5-9 5 9z" fill="#ff9162" /></svg>
    <b>Plēnum</b><span>OS</span>
  </button>;
}

export function Dock({ page, onPage }) {
  const index = AREAS.findIndex(([key]) => page === key);
  return <nav className="os-dock" aria-label="Bereiche" style={index >= 0 ? { '--selected': index } : undefined}>
    {AREAS.map(([key, title, icon]) => <button key={key} type="button" onClick={() => onPage(key)}
      aria-current={page === key ? 'page' : undefined}><Icon name={icon} size={18} /><span>{title}</span></button>)}
  </nav>;
}

export function WhoopStatus({ status, onClick, opensBody }) {
  const snapshot = status?.snapshotAt || status?.dataThrough;
  const battery = status?.device?.batteryPercent ?? status?.bridge?.battery?.percent;
  const warning = status?.stale || status?.lastError || status?.bridge?.online === false;
  const text = !status ? 'wird geladen' : warning ? 'Stand prüfen' : snapshot ? timeAgo(snapshot) : status.connected ? 'verbunden' : 'einrichten';
  return <button type="button" className="os-whoop" onClick={onClick} aria-label={`WHOOP · ${text} · ${opensBody ? 'Körper öffnen' : 'Verbindung und Dashboard öffnen'}`}>
    <i className={warning ? 'warn' : status?.connected ? 'online' : ''} />WHOOP
    <span>· {text}</span>
    {Number.isFinite(battery) && <span><Icon name="battery" size={17} />{Math.round(battery)} %</span>}
  </button>;
}

// The tour only visits views. User input always takes priority over a scheduled transition.
const TOUR = ['home', 'body', 'calendar', 'season', 'dashboard', 'activities', 'home'];
export function useTour(page, setPage, blocked) {
  const [step, setStep] = useState(null);
  const [run, setRun] = useState(0);
  const active = step !== null;
  useEffect(() => {
    if (!active) return undefined;
    if (blocked || page !== TOUR[step]) { setStep(null); return undefined; }
    const end = () => setStep(null);
    const timer = setTimeout(() => {
      if (step === TOUR.length - 1) { end(); return; }
      setPage(TOUR[step + 1]);
      setStep(step + 1);
      window.scrollTo(0, 0);
    }, step === 0 ? 4800 : step === TOUR.length - 1 ? 1200 : 3000);
    const keydown = event => {
      if (event.key === 'Escape' || !event.target.closest?.('.os-tour')) end();
    };
    document.addEventListener('keydown', keydown);
    document.addEventListener('visibilitychange', end);
    window.addEventListener('wheel', end);
    window.addEventListener('touchmove', end);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', keydown);
      document.removeEventListener('visibilitychange', end);
      window.removeEventListener('wheel', end);
      window.removeEventListener('touchmove', end);
    };
  }, [active, blocked, page, step, setPage]);
  return {
    active,
    run,
    stop: () => setStep(null),
    control: (page === 'home' || active) && <button className="os-tour" type="button" aria-pressed={active}
      aria-label={active ? 'Tour stoppen' : 'Tour starten'} onClick={() => {
        if (!active) { window.scrollTo(0, 0); setRun(n => n + 1); }
        setStep(active ? null : 0);
      }}>
      <Icon name={active ? 'pause' : 'play'} size={12} />{active ? 'Stopp' : 'Tour'}
    </button>,
  };
}
