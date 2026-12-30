import React, { useMemo, useState } from 'react';
import { isoWeek, weekStart } from '../AICoach';
import { hours, timerSeconds } from '../activityFormat';
import { useAppearance, imageUrl } from '../appearance';
import { EventsCard, Schedule, TrainingPhase, plannedMinutes, useSeason } from '../Home';
import RaceGoal from '../RaceGoal';
import { Icon } from '../icons';
import { dateText, shift } from '../WhoopDashboard';
import { localDate } from '../workoutModel';

function SeasonWeeks({ date, activities, plannedWorkouts, onCalendar }) {
  const [offset, setOffset] = useState(0);
  const monday = weekStart(isoWeek(date));
  const weeks = useMemo(() => {
    const start = shift(monday, offset * 84 - 28);
    const rows = Array.from({ length: 12 }, (_, i) => ({ key: shift(start, i * 7), done: 0, planned: 0, plans: 0 }));
    const byKey = new Map(rows.map(row => [isoWeek(row.key), row]));
    for (const a of activities) {
      const row = byKey.get(isoWeek(localDate(new Date(a.date))));
      if (row) row.done += timerSeconds(a) || 0;
    }
    for (const w of plannedWorkouts) {
      const row = byKey.get(isoWeek(w.date));
      if (row) { row.plans++; row.planned += plannedMinutes(w) * 60; }
    }
    return rows;
  }, [activities, plannedWorkouts, monday, offset]);
  const peak = Math.max(1, ...weeks.map(w => Math.max(w.done, w.planned)));
  const month = key => dateText(key, { month: 'long', year: 'numeric' });
  return <section className="os-card os-season-chart">
    <div className="os-split"><h2>Training pro Woche</h2>
      <div className="os-actions">
        <button type="button" aria-label="12 Wochen zurück" className="os-round" onClick={() => setOffset(offset - 1)}><Icon name="links" /></button>
        <button type="button" className="os-button" onClick={() => setOffset(0)}>Heute</button>
        <button type="button" aria-label="12 Wochen vor" className="os-round" onClick={() => setOffset(offset + 1)}><Icon name="chevron" /></button>
      </div>
    </div>
    <p>{month(weeks[0].key)} – {month(shift(weeks[11].key, 6))}</p>
    <div className="os-week-days">{weeks.map(({ key, done, planned, plans }, i) => {
      const title = `Ab ${dateText(key)} · ${hours(done)} absolviert · ${plans} geplant (${hours(planned)} mit Zeitvorgabe)`;
      return <button key={key} type="button" onClick={() => onCalendar(key)} aria-label={title} title={title} aria-current={key === monday ? 'date' : undefined}>
        <span><i className="plan" style={{ '--i': i, height: `${100 * planned / peak}%` }} />
          {done > 0 && <i className="done" style={{ '--i': i, height: `${100 * done / peak}%` }} />}
          {!!plans && !planned && !done && <i className="untimed" />}</span>
        {isoWeek(key).slice(-2)}</button>;
    })}</div>
    <div className="os-axis"><span>Kalenderwoche</span><span><b>Absolviert</b> · Geplant mit Zeitvorgabe</span></div>
  </section>;
}

export default function Season({ apiBase, ai, eventsVersion, date, activities, plannedWorkouts, onOpenCoach, onEditGoal, onCalendar }) {
  const { plan, events } = useSeason(apiBase, ai, eventsVersion);
  const appearance = useAppearance(apiBase);
  return <div className="os-season">
    <header className="os-title"><div><h1>Saison</h1><p>Trainingswochen und Wettkämpfe</p></div>
      <div className="os-actions">{ai && <button className="os-button" type="button" onClick={onOpenCoach}>Trainingsplan</button>}
        <button className="os-button primary" type="button" onClick={onEditGoal}>Ziele bearbeiten<Icon name="arrow" size={16} /></button></div>
    </header>
    <SeasonWeeks date={date} activities={activities} plannedWorkouts={plannedWorkouts} onCalendar={onCalendar} />
    <div className="home os-pair">
      <div className="os-stack">
        <RaceGoal apiBase={apiBase} version={eventsVersion} onEdit={onEditGoal} photo={imageUrl(apiBase, appearance.raceGoalImage)} />
        {ai && <TrainingPhase plan={plan} todayKey={date} onOpenCoach={onOpenCoach} />}
      </div>
      <div className="os-stack">
        <EventsCard events={events} todayKey={date} onEdit={onEditGoal} />
        {ai && <Schedule plan={plan} todayKey={date} onEditEvents={onEditGoal} onOpenCoach={onOpenCoach} />}
      </div>
    </div>
  </div>;
}
