import React from 'react';
import { dateLabel } from './coachOnboarding';
import './CoachPlan.css';

const DAY_NAMES = { mon: 'Mo', tue: 'Di', wed: 'Mi', thu: 'Do', fri: 'Fr', sat: 'Sa', sun: 'So' };
const fmt = value => value == null ? '—' : Number(value).toLocaleString('de-DE', { maximumFractionDigits: 1 });
const hm = minutes => minutes == null ? '—' : minutes >= 60 ? `${Math.floor(minutes / 60)}:${String(Math.round(minutes % 60)).padStart(2, '0')} h` : `${Math.round(minutes)} min`;
const weekLabel = week => `KW ${Number(week.split('-W')[1])}`;
const STATUS = { confirmed: 'übernommen', discarded: 'verworfen', expired: 'verfallen' };

const sessionName = session => session.rendered?.name || session.name || session.template;
const sessionMinutes = session => session.rendered?.durationMin ?? session.durationMin;
const hoursOf = week => week?.calculatedHours ?? week?.targetHours;

// What a week change does, as short lines; replanning suggestions do not include a server-side comparison.
export function weekChanges(before = { sessions: [] }, after = { sessions: [] }) {
  const old = Object.fromEntries((before?.sessions || []).map(s => [s.id, s]));
  const lines = [];
  for (const session of after.sessions || []) {
    const previous = old[session.id];
    if (!previous) lines.push(`${DAY_NAMES[session.day]} + ${sessionName(session)} (${Math.round(sessionMinutes(session) || 0)} min)`);
    else if (previous.day !== session.day) lines.push(`${sessionName(previous)}: ${DAY_NAMES[previous.day]} → ${DAY_NAMES[session.day]}`);
    else if (JSON.stringify([previous.template, previous.params]) !== JSON.stringify([session.template, session.params]))
      lines.push(`${DAY_NAMES[session.day]} ${sessionName(previous)} ${Math.round(sessionMinutes(previous) || 0)} min → ${sessionName(session) === sessionName(previous) ? '' : `${sessionName(session)} `}${Math.round(sessionMinutes(session) || 0)} min`);
  }
  const kept = new Set((after.sessions || []).map(s => s.id));
  return [...lines, ...(before?.sessions || []).filter(s => !kept.has(s.id)).map(s => `${DAY_NAMES[s.day]} ${sessionName(s)} entfällt`)];
}

function DayList({ week, newGroupIds = [] }) {
  const fixed = (week?.fixedSessions || []).map(s => ({ ...s, name: newGroupIds.includes(s.id) ? 'Gruppentraining · neu' : 'Fester Termin' }));
  const sessions = [...(week?.sessions || []), ...fixed].sort((a, b) =>
    (a.rendered?.date || a.date || '').localeCompare(b.rendered?.date || b.date || ''));
  if (!sessions.length) return <p className="coach-muted">Keine Einheiten.</p>;
  return <ul className="chat-days">{sessions.map(s => <li key={s.id}><strong>{DAY_NAMES[s.day]}</strong> {sessionName(s)} · {hm(sessionMinutes(s))}</li>)}</ul>;
}

function PhaseList({ title, snapshot, other }) {
  return <section className="phase-proposal-list" aria-label={title}>
    <strong>{title}</strong>
    <ol>{snapshot.phases.map(p => {
      const match = other.phases.find(item => item.id === p.id);
      const changed = !match || ['blockType', 'weeks', 'startDate', 'endDate', 'purpose', 'secondaryFocus'].some(k => p[k] !== match[k])
        || (p.formats || []).join() !== (match.formats || []).join()
        || JSON.stringify(p.weekPlan) !== JSON.stringify(match.weekPlan);
      return <li key={p.id} className={changed ? 'changed' : ''}>
        <div><strong>{p.name}</strong><span>{p.weeks} Wo.</span></div>
        <small>{dateLabel(p.startDate, true)} – {dateLabel(p.endDate, true)}</small>
        {changed && p.purpose && <span>{p.purpose}</span>}
        {changed && p.secondaryName && <span>Nebenschwerpunkt · {p.secondaryName}</span>}
        {changed && !!p.formatNames?.length && <span>{p.formatNames.join(' · ')}</span>}
      </li>;
    })}</ol>
    {snapshot.taperWeeks !== other.taperWeeks && <div>Taper · {snapshot.taperWeeks ? snapshot.taperWeeks + ' Wo.' : 'flexibel'}</div>}
  </section>;
}

function PhaseComparison({ change }) {
  const { before, after, loadChanges, staleWeeks } = change;
  const load = item => {
    if (!item) return 'offen';
    const phase = { base: 'Basis', build: 'Aufbau', peak: 'Spitze', taper: 'Taper' }[item.phase];
    return [fmt(item.hours) + ' h' + (item.deload ? ' Entlastung' : ' Belastung'), phase, item.focus,
      item.fixedKind && 'Rhythmus festgelegt', item.fixedHours != null && 'Stunden festgelegt'].filter(Boolean).join(' · ');
  };
  return <div className="phase-proposal">
    {before.startDate && before.startDate !== after.startDate && <p><strong>Ersten Block entfernen</strong> · Planstart {dateLabel(before.startDate, true)} → {dateLabel(after.startDate, true)}.
      Aktivitäten und spätere Termine bleiben erhalten.</p>}
    {before.scale !== after.scale && <p>Wochenumfang · {fmt(before.scale * 100)} % → {fmt(after.scale * 100)} %</p>}
    <div className="chat-compare-grid">
      <PhaseList title="Bisherige Phasen" snapshot={before} other={after} />
      <PhaseList title="Vorgeschlagene Phasen" snapshot={after} other={before} />
    </div>
    {!!loadChanges.length && <details className="chat-compare">
      <summary>Änderungen an Wochenstunden, Belastung und Fokus ({loadChanges.length})</summary>
      <ul>{loadChanges.map(item => <li key={item.week}>{item.week} · {load(item.before)} → {load(item.after)}</li>)}</ul>
    </details>}
    <p>Bestehende Einheiten bleiben im Kalender.
      {!!staleWeeks.length && <> Nach der Freigabe kannst du diese Wochen separat anpassen lassen · {staleWeeks.join(', ')}.</>}
    </p>
  </div>;
}

/** The change card: affected days, before and after, the new weekly hours and lasting settings. */
export function ChangeCard({ change, busy, onConfirm, onDiscard }) {
  const weeks = change.weeks || [];
  const pending = change.status === 'pending';
  return <div className={`chat-change ${change.status}`} aria-label="Änderungskarte">
    <strong className="chat-change-title">{change.summary || 'Änderung prüfen'}</strong>
    {change.kind === 'phases' && <PhaseComparison change={change} />}
    {weeks.map(item => {
      if (item.before === null && item.after) return <div key={item.week} className="chat-change-week">
        <span className="coach-eyebrow">{weekLabel(item.week)} · Neu · {fmt(hoursOf(item.after))} h</span>
        <p>{item.after.focus}</p><DayList week={item.after} newGroupIds={change.newGroupIds} />
      </div>;
      const lines = item.lines || weekChanges(item.before, item.after);
      return <div key={item.week} className="chat-change-week">
        <span className="coach-eyebrow">{weekLabel(item.week)} · {fmt(hoursOf(item.before))} h → {fmt(hoursOf(item.after))} h</span>
        {item.after?.focus && item.before?.focus !== item.after.focus && <p>Neuer Fokus · {item.after.focus}</p>}
        {lines.length > 0 ? <ul>{lines.map((line, i) => <li key={i}>{line}</li>)}</ul> : <p className="coach-muted">Nur Zielstunden und Fokus ändern sich.</p>}
        <details className="chat-compare"><summary>Vorher / Nachher</summary><div className="chat-compare-grid">
          <div><small>Vorher</small><DayList week={item.before} /></div><div><small>Nachher</small><DayList week={item.after} /></div></div></details>
      </div>;
    })}
    {change.settings?.length > 0 && <div className="chat-change-week"><span className="coach-eyebrow">In Einstellungen übernehmen</span>
      <ul>{change.settings.map(line => <li key={line}>{line}</li>)}</ul></div>}
    {change.hinweise?.length > 0 && <ul className="chat-hints">{change.hinweise.map(hint => <li key={hint}>{hint}</li>)}</ul>}
    {change.stale && <p role="alert">Seit dem Vorschlag haben sich die Daten geändert. Bitte in Claude neu prüfen lassen.</p>}
    {pending ? <div className="coach-actions">
      <button type="button" className="coach-primary" disabled={busy || change.stale} onClick={onConfirm}>{change.kind === 'phases' ? 'Phasen übernehmen' : weeks.length ? 'Übernehmen' : 'In Einstellungen übernehmen'}</button>
      <button type="button" disabled={busy} onClick={onDiscard}>Verwerfen</button>
    </div> : <span className="chat-change-status">{STATUS[change.status] || change.status}</span>}
  </div>;
}
