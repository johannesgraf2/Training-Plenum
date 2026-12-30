import React, { useState } from 'react';
import { Icon } from '../icons';
import { CheckInStrip } from '../CoachToday';
import { dateText, shift } from '../WhoopDashboard';
import { localDate } from '../workoutModel';
import { hours, number, timerSeconds } from '../activityFormat';

export default function Journal({ today, whoopDays, activities, day, onOpenCheckIn, onStartOnboarding, onBody, onCalendar, onOpenActivity }) {
  const [picked, setPicked] = useState(null);
  const date = picked || today;
  const values = whoopDays[date];
  const sessions = activities.filter(a => localDate(new Date(a.date)) === date);
  const select = d => { if (d && d <= today && d >= '1970-01-01') setPicked(d === today ? null : d); };
  return <div className="os-journal">
    <header className="os-title"><div><h1>Journal</h1><p>{dateText(date)}</p></div>
      <div className="os-actions">
        <button type="button" className="os-round" aria-label="Vortag" onClick={() => select(shift(date, -1))}><Icon name="links" /></button>
        <input type="date" aria-label="Journal-Datum" value={date} min="1970-01-01" max={today} onChange={e => select(e.target.value)} />
        <button type="button" className="os-round" aria-label="Folgetag" disabled={!picked} onClick={() => select(shift(date, 1))}><Icon name="chevron" /></button>
        {picked && <button type="button" className="os-button" onClick={() => setPicked(null)}>Heute</button>}
      </div>
    </header>
    <section className="os-card os-day-log">
      <button type="button" className="os-cap" onClick={() => onBody(date)}><Icon name="heart" />Tagesform<small>WHOOP<Icon name="chevron" size={15} /></small></button>
      <p>{values ? [values.noopRecovery != null ? `${number(values.noopRecovery)} % Erholung` : values.readiness != null && `Readiness ${number(values.readiness)}`,
        values.sleep?.minutes != null && `${hours(values.sleep.minutes * 60)} Schlaf`, values.hrv != null && `${number(values.hrv)} ms HFV`].filter(Boolean).join(' · ') || 'Keine Nacht ausgewertet' : 'Keine WHOOP-Werte an diesem Tag'}</p>
      {!picked && <CheckInStrip today={day} onOpen={onOpenCheckIn} onStartOnboarding={onStartOnboarding} />}
      {sessions.map(a => <button type="button" className="os-log-item" key={a.id} onClick={() => onOpenActivity(a)}><b>{a.title}</b><span>{hours(timerSeconds(a))}</span><Icon name="arrow" size={15} /></button>)}
      {!sessions.length && <button type="button" className="os-log-item" onClick={() => onCalendar(date)}>Zum Kalender<Icon name="arrow" size={15} /></button>}
    </section>
  </div>;
}
