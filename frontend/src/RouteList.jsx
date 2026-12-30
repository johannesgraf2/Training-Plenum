import React from 'react';
import './ActivityList.css';
import './RoutePlanner.css';
import { fixed, hours, number } from './activityFormat';
import { Icon } from './icons';
import { PROFILES, estimate } from './routePlan';
import { sportColor } from './sports';
import { usePlenum } from './plenum/Layout';

const day = date => new Date(date).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });

/** The athlete's own routes, the latest change first. */
export default function RouteList({ routes, error, speed, phone, onOpen, onNew, onReload }) {
  const plenum = usePlenum();
  const row = route => {
    const { label, sport } = PROFILES[route.profile], time = `≈ ${hours(estimate(route.seconds, route.profile, speed))}`;
    const distance = `${fixed(route.distance / 1000)} km`, ascent = route.ascent == null ? '—' : `${number(route.ascent)} m`;
    const shape = <svg className="list-route" viewBox="0 0 100 100" aria-hidden="true">{route.path && <path d={route.path} style={{ stroke: sportColor(sport) }} />}</svg>;
    return phone ? <button type="button" className="list-row" onClick={() => onOpen(route)}>
      {shape}<span className="list-title"><strong>{route.name}</strong><span>{label} · {distance} · {ascent} hoch</span></span><span className="list-side"><b>{time}</b></span>
    </button> : <button type="button" className="list-row routes-grid" onClick={() => onOpen(route)}>
      <span className="list-name">{shape}<span className="list-title"><strong>{route.name}</strong><span>{label}</span></span></span>
      <span>{distance}</span><span>{ascent}</span><span>{time}</span><span>{day(route.updatedAt)}</span>
    </button>;
  };
  return <div className={`activity-list-page${phone ? ' phone' : ''}`}>
    {(!phone || plenum) && <header className="list-head"><div><h1>Routen</h1>{!!routes?.length && <p>{routes.length === 1 ? '1 Route' : `${number(routes.length)} Routen`}</p>}</div></header>}
    {error && <p role="alert" className="list-empty">Die Routen konnten nicht geladen werden. {error} <button type="button" onClick={onReload}>Erneut laden</button></p>}
    {!routes && !error && <p role="status" className="list-empty">Routen werden geladen…</p>}
    {!!routes?.length && <section className="list-week routes-list" aria-label="Gespeicherte Routen">
      {!phone && <div className="routes-grid list-columns" aria-hidden="true"><span>Route</span><span>Distanz</span><span>Anstieg</span><span>Zeit</span><span>Geändert</span></div>}
      <ul>{routes.map(route => <li key={route.id}>{row(route)}</li>)}</ul>
    </section>}
    {routes && !routes.length && <section className="routes-empty">
      <Icon name="route" size={32} />
      <h2>Plane deine erste Route</h2>
      <p>Setz Punkte auf die Karte, die Route folgt den Straßen dazwischen. Gefällt dir ein Stück nicht, ziehst du die Linie auf eine andere Straße.</p>
      <button type="button" className="knopf haupt" onClick={onNew}><Icon name="plus" size={16} />Route planen</button>
    </section>}
  </div>;
}
