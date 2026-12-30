import React, { useState } from 'react';
import { Icon } from '../icons';
import Select from '../Select';
import { dateRange } from '../Recovery';
import { hours, number } from '../activityFormat';
import { localDate } from '../workoutModel';
import { Activities, Night, Pulse, Ring, Trend, Vitals, dateText, metricsFor, scoreColor, shift, useNoopView, useWhoopDetail } from '../WhoopDashboard';

const short = key => dateText(key, { day: 'numeric', month: 'short' });
const tone = value => value >= 67 ? 'var(--lime)' : scoreColor(value);
const unit = (value, label, digits) => Number.isFinite(value) ? number(value, digits) + label : '—';
const measurements = [
  { key: 'hrv', title: 'HFV', color: 'var(--mint)', read: day => day.hrv, format: v => unit(v, ' ms') },
  { key: 'rhr', title: 'Ruhepuls', color: '#ffa6b7', read: day => day.rhr, format: v => unit(v, ' bpm') },
  { key: 'duration', title: 'Schlafdauer', color: '#bda5ff', read: day => day.sleep?.minutes, format: v => hours(v * 60) },
];

// NOOP recovery is a percentage. Plēnum readiness has its own scale and must never fill gaps in that series.
export function RecoveryCard({ days, today, status, onDate, onConnect }) {
  const keys = dateRange(today, 14);
  const day = days[today];
  const noop = day?.noopRecovery != null || (day?.readiness == null && (status?.source === 'noop' || keys.some(d => days[d]?.noopRecovery != null)));
  const read = key => noop ? days[key]?.noopRecovery : days[key]?.readiness;
  const value = read(today);
  const recent = keys.slice(-7).map(read).filter(Number.isFinite);
  const average = recent.length ? unit(recent.reduce((a, b) => a + b) / recent.length, noop ? ' %' : '') : '—';
  const empty = !day && !keys.some(d => days[d]);
  const label = empty || noop ? 'Erholung' : 'Readiness';
  const facts = [
    ['activity', 'HFV', unit(day?.hrv, ' ms')], ['heart', 'Ruhepuls', unit(day?.rhr, ' bpm')],
    ['moon', 'Schlaf', hours(day?.sleep?.minutes * 60)], ['trend', 'Belastung', unit(day?.strain?.strain, '', 1)],
  ];
  return <section className="os-card os-recovery" aria-label="Erholung und WHOOP">
    <button className="os-cap" type="button" onClick={() => onDate(today)}><Icon name="heart" />{label}
      <small>{status?.stale || status?.lastError ? 'WHOOP · Stand prüfen' : noop ? 'WHOOP · NOOP' : empty ? 'WHOOP' : 'Plēnum · WHOOP'}<Icon name="chevron" size={15} /></small></button>
    <button type="button" className="os-recovery-main" onClick={() => onDate(today)} aria-label={`${label} · ${unit(value, noop ? ' %' : '')} · Körper öffnen`}>
      <span className="os-ring" style={{ '--tone': tone(value) }}>
        <svg viewBox="0 0 164 164" aria-hidden="true">
          <circle cx="82" cy="82" r="79" pathLength="120" strokeDasharray=".22 1.78" strokeWidth="3" stroke="#fff5" />
          <circle cx="82" cy="82" r="69" strokeWidth="10" stroke="#ffffff25" />
          {value > 0 && <circle key={value} cx="82" cy="82" r="69" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - Math.min(100, value)}
            transform="rotate(-90 82 82)" strokeLinecap="round" strokeWidth="10" stroke="currentColor" className="os-draw" />}
        </svg>
        <b>{number(value)}{value != null && noop && <small>%</small>}</b>
        <span>{value == null ? day?.confidence === 'calibrating' ? 'Kalibrierung' : 'Noch kein Wert' : label}</span>
      </span>
      <span className="os-facts">{facts.map(([icon, text, amount]) =>
        <span key={text}><Icon name={icon} size={16} />{text}<b>{amount}</b>{text === 'Belastung' && day?.strain?.strain != null && <small>/ 21</small>}</span>)}</span>
    </button>
    {empty ? <div className="os-empty">
      <span>{status?.connected ? 'Noch keine Nacht ausgewertet.' : 'Schlaf und Erholung aus deinem Band.'}</span>
      <button className="os-button" type="button" onClick={onConnect}>{status?.connected ? 'WHOOP öffnen' : 'WHOOP verbinden'}<Icon name="arrow" size={15} /></button>
    </div> : <>
      <div className="os-split"><span>Letzte 14 Tage</span><span>Ø 7 Tage · {average}</span></div>
      <div className="os-bars" aria-label={`${label} an den letzten 14 Tagen`}>{keys.map((key, index) => {
        const score = read(key);
        const title = `${short(key)} · ${score == null ? 'Kein Wert' : unit(score, noop ? ' %' : '')}`;
        return <button type="button" key={key} title={title} aria-label={title} onClick={() => onDate(key)} disabled={score == null}>
          <i style={{ height: `${Math.max(3, score || 0)}%`, background: score == null ? '#ffffff40' : tone(score), '--i': index }} /></button>;
      })}</div>
      <div className="os-axis"><span>{short(keys[0])}</span><span>{short(keys[6])}</span><span>Heute</span></div>
    </>}
  </section>;
}

export function ActivityRecovery({ day, onOpen }) {
  const score = day?.noopRecovery ?? day?.readiness;
  if (!Number.isFinite(score)) return null;
  return <button type="button" className="os-day-score" onClick={onOpen} style={{ '--tone': tone(score) }}>
    <Icon name="heart" size={16} />{day.noopRecovery != null ? 'Erholung' : 'Readiness'}
    <strong>{number(score)}{day.noopRecovery != null && ' %'}</strong><Icon name="chevron" size={14} />
  </button>;
}

export default function Body({ apiBase, status, days, picked, onPick, onConnect, onCalendar, onCheckIn, activities, onInteract }) {
  const today = status?.today || localDate();
  const date = picked || today;
  const noop = status?.source === 'noop';
  const { live, dashboard, canSwitch, setSnapshot, notice } = useNoopView({ enabled: noop, date, today, onPick, onInteract });
  const training = activities.filter(a => localDate(new Date(a.date)) === date);
  const calendar = <button className="os-date-training" type="button" aria-label={`${dateText(date)} im Kalender ansehen`} onClick={() => onCalendar(date)}>
    <span>{training.length ? training.map(a => a.title).join(' · ') : 'Im Kalender ansehen'}</span><Icon name={dashboard ? 'calendar' : 'arrow'} size={17} /></button>;
  return <div className={dashboard ? 'os-body os-body-live' : 'os-body'}>
    <header className="os-title">
      <div><h1>Körper</h1>{!dashboard && status && <p>{noop ? 'WHOOP über NOOP' : 'WHOOP · Auswertung von Plēnum'} · {dateText(date)}</p>}</div>
      <div className="os-actions">
        {dashboard && calendar}
        {onCheckIn && date === today && <button className="os-button" type="button" onClick={onCheckIn}>Check-in</button>}
        {canSwitch && <Select className="os-body-view" aria-label="WHOOP-Ansicht" value={live ? 'noop' : 'plenum'}
          onChange={event => setSnapshot(event.target.value === 'plenum')}>
          <option value="noop">NOOP</option>
          <option value="plenum">Plēnum</option>
        </Select>}
        {status && !noop && <button className="os-button primary" type="button" onClick={onConnect}><Icon name="band" size={16} />{status.connected ? 'Verbindung' : 'WHOOP verbinden'}</button>}
      </div>
    </header>
    {!status ? <p role="status">WHOOP wird geladen …</p> : dashboard || <BodyMetrics
      apiBase={apiBase} days={days} status={status} date={date} today={today} onPick={onPick} calendar={calendar} notice={notice} />}
  </div>;
}

function BodyMetrics({ apiBase, days, status, date, today, onPick, calendar, notice }) {
  const [trend, setTrend] = useState('recovery');
  const noop = status.source === 'noop';
  const { detail, failed, setRetry } = useWhoopDetail(apiBase, date, noop && status.snapshotAt);
  const { metrics = {}, periods = [], phases = [], workouts = [], pulse, timezone: zone } = detail || {};
  const history = detail?.history || Object.values(days).filter(d => d.date <= date && d.date >= shift(date, -29));
  const day = detail ? detail.day : days[date];
  const [sleep, recovery, load] = metricsFor(day, metrics, history, date);
  const cards = [{ ...recovery, color: tone(recovery.value) }, { ...sleep, color: '#bda5ff' }, { ...load, color: '#78ccff' }];
  const series = [...cards, ...measurements];
  const active = series.find(card => card.key === trend);
  const first = detail?.first || (noop ? '1970-01-01' : shift(today, -399));
  const choose = next => { if (next && next >= first && next <= today) onPick(next === today ? null : next); };
  const previous = detail?.previous || Object.keys(days).filter(key => key < date).sort().pop();
  return (
    <div className="wd-board os-health">
      <div className="os-health-tools">
        <div className="wd-nav"><button type="button" disabled={date <= first} aria-label="Vorheriger Tag" onClick={() => choose(shift(date, -1))}><Icon name="links" /></button>
          <label><Icon name="calendar" size={16} />{short(date)}<input type="date" aria-label="WHOOP-Datum" value={date} min={first} max={today} onChange={e => choose(e.target.value)} /></label>
          <button type="button" disabled={date >= today} aria-label="Nächster Tag" onClick={() => choose(shift(date, 1))}><Icon name="chevron" /></button>
          {date !== today && <button type="button" onClick={() => choose(today)}>Heute</button>}
        </div>
        {calendar}
      </div>
      {notice}
      {(status?.lastError || status?.stale) && <p className="wd-notice" role="status">{status.lastError || 'Die letzte NOOP-Kopie ist älter als 30 Minuten.'}</p>}
      {(failed || detail?.unavailable) && <p className="wd-notice" role="alert">Tagesdetails fehlen. <button type="button" onClick={() => setRetry(n => n + 1)}>Erneut versuchen</button></p>}
      {!day && <div className="wd-notice" role="status">{!status.connected && !previous ? 'Verbinde dein Band, um Schlaf und Erholung zu sehen.' : 'Für diesen Tag liegen keine WHOOP-Werte vor.'}
        {previous && <button type="button" onClick={() => choose(previous)}>Zum {short(previous)}</button>}</div>}
      <div className="wd-rings">{cards.map(card => <Ring key={card.key} metric={card} selected={card.key === trend} onClick={() => setTrend(card.key)} />)}</div>
      <div className="wd-grid">
        <Trend metric={active} history={history} date={date} select={choose} initialLength={14}>
          <Select aria-label="Messwert im Verlauf" value={trend} onChange={event => setTrend(event.target.value)}>
            {series.map(item => <option key={item.key} value={item.key}>{item.title}</option>)}
          </Select>
        </Trend>
        <Vitals day={day} metrics={metrics} />
        <Night key={date} sleep={day?.sleep} metrics={metrics} periods={periods} phases={phases} zone={zone} />
        {noop && <Pulse key={`pulse-${date}`} pulse={pulse} periods={periods} zone={zone} />}
        {detail && <Activities periods={periods} workouts={workouts} zone={zone} steps={day?.steps} energy={metrics.activeKcalEst} />}
      </div>
      <p className="os-footnote">{noop ? 'Erholung aus NOOP. Readiness und Schlafschuld berechnet Plēnum.' : 'Plēnum berechnet die Werte aus den Rohdaten des Bands. Es sind eigene Näherungen.'}</p>
    </div>
  );
}
