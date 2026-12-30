import React, { useState } from 'react';
import { Icon } from '../icons';
import { localDate } from '../workoutModel';
import { dateText } from '../WhoopDashboard';
import { averageSpeed, fixed, hours, number, speedStyle, timerSeconds } from '../activityFormat';

const metrics = [
  ['ride', 'Ø Leistung', a => a.power, v => `${number(v)} W`],
  ['run', 'Ø Laufpace', averageSpeed, v => `${speedStyle('run').format(v)} /km`],
  ['ride', 'Ø Radtempo', averageSpeed, v => `${fixed(v)} km/h`],
  ['all', 'Ø Herzfrequenz', a => a.hrAvg, v => `${number(v)} bpm`],
];
const keyOf = a => localDate(new Date(a.date));

function Performance({ activities, days, onOpenActivity, onBody }) {
  const [metric, setMetric] = useState(() => Math.max(0, metrics.findIndex(([sport, , read]) => activities.some(a => (sport === 'all' || a.sport === sport) && read(a) > 0))));
  const [picked, setPicked] = useState(null);
  const [sport, name, read, format] = metrics[metric];
  const rows = activities.filter(a => (sport === 'all' || a.sport === sport) && read(a) > 0).slice(0, 24).reverse();
  const active = rows.find(a => a.id === picked) || rows[rows.length - 1];
  const day = active && days[keyOf(active)];
  const peak = Math.max(1, ...rows.map(read));
  return <section className="os-performance">
    <div className="os-options" role="group" aria-label="Messreihe">{metrics.map(([, label], i) =>
      <button key={label} type="button" aria-pressed={metric === i} onClick={() => { setMetric(i); setPicked(null); }}>{label}</button>)}</div>
    {!active ? <div className="os-card">Für diese Messreihe fehlen passende Einheiten.</div> : <div className="os-pair">
      <section className="os-card">
        <h2>{name}</h2><p>{rows.length === 1 ? 'Letzte Einheit' : `Letzte ${rows.length} Einheiten`} mit Messwerten</p>
        <div className="os-bars" key={metric}>{rows.map((a, i) => {
          const label = `${dateText(keyOf(a))} · ${a.title} · ${format(read(a))}`;
          return <button key={a.id} type="button" aria-pressed={active === a} aria-label={label} title={label} onClick={() => setPicked(a.id)}>
            <i style={{ height: `${read(a) * 100 / peak}%`, '--i': i }} /></button>;
        })}</div>
        <div className="os-axis"><span>{dateText(keyOf(rows[0]))}</span>{rows.length > 1 && <span>{dateText(keyOf(rows[rows.length - 1]))}</span>}</div>
      </section>
      <section className="os-card os-sample">
        <button className="os-cap" type="button" onClick={() => onOpenActivity(active)}>{active.title}<small><Icon name="arrow" /></small></button>
        <div className="os-count"><b>{format(read(active))}</b></div>
        <p>{[dateText(keyOf(active)), hours(timerSeconds(active)), active.distance > 0 && `${fixed(active.distance, 2)} km`].filter(Boolean).join(' · ')}</p>
        <button type="button" className="os-log-item" onClick={() => onBody(keyOf(active))}>
          {day?.noopRecovery != null ? `Erholung · ${number(day.noopRecovery)} %` : day?.readiness != null ? `Readiness · ${number(day.readiness)}` : 'WHOOP-Tageswerte prüfen'}
          <Icon name="chevron" size={16} /></button>
        {active.notes && <p>{active.notes}</p>}
      </section>
    </div>}
  </section>;
}

export default function Development({ dashboard, overview, activities, days, onOpenActivity, onBody, tab, onTab }) {
  return <div className="os-development">
    <header className="os-title"><h1>Entwicklung</h1>
      <div role="group" aria-label="Entwicklung" className="os-options">
        {['Dashboard', 'Leistungsverlauf', 'Wochenübersicht'].map((name, i) =>
          <button type="button" key={name} onClick={() => onTab(i)} aria-pressed={tab === i}>{name}</button>)}
      </div>
    </header>
    <div hidden={tab !== 0}>{dashboard}</div>
    {tab === 1 && <Performance activities={activities} days={days} onOpenActivity={onOpenActivity} onBody={onBody} />}
    {tab === 2 && overview}
  </div>;
}
