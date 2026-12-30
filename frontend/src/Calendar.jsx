import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { axis, linePath, PLOT } from './activityChart';
import { clock, fixed, hours, number, timerSeconds } from './activityFormat';
import { Icon } from './icons';
import { WeekRecovery, weekRecovery } from './Recovery';
import Select from './Select';
import { sportColor, sportLabels } from './sports';
import { localDate, summary as workoutSummary, workoutTotals } from './workoutModel';
import './Calendar.css';

const PROFILE_KEY = 'trainhub-calendar-profiles';
const PROFILE_MODES = [['all', 'Alle Wochen'], ['week', 'Aktuelle Woche'], ['off', 'Aus']];

export function useCalendarProfileMode() {
  const [mode, setMode] = useState(() => {
    try {
      const saved = window.localStorage.getItem(PROFILE_KEY);
      return PROFILE_MODES.some(([key]) => key === saved) ? saved : 'all';
    } catch { return 'all'; }
  });
  const change = value => {
    setMode(value);
    try { window.localStorage.setItem(PROFILE_KEY, value); } catch { /* Applies for this visit only. */ }
  };
  return [mode, change];
}

export function CalendarProfileToggle({ value, onChange }) {
  const current = PROFILE_MODES.find(([key]) => key === value)[1];
  return <div className="calendar-profiles">
    <span className="calendar-profiles-label">Höhenprofile</span>
    <div className="analysis-toggle" role="group" aria-label="Höhenprofile">
      {PROFILE_MODES.map(([key, label]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{label}</button>
      ))}
    </div>
    <div className="calendar-profiles-picker">
      <Icon name="elevation" size={18} />
      <Select aria-label="Höhenprofile" title={`Höhenprofile · ${current}`} value={value} onChange={event => onChange(event.target.value)}>
        <optgroup label="Höhenprofile">
          {PROFILE_MODES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </optgroup>
      </Select>
    </div>
  </div>;
}

// Completed and planned totals of one calendar week (null cells are days outside the month).
export function weekTotals(cells) {
  const weekActs = cells.filter(Boolean).flatMap(c => c.activities);
  const summary = {
    count: weekActs.length,
    seconds: weekActs.reduce((s, a) => s + (timerSeconds(a) || 0), 0),
    distance: weekActs.reduce((s, a) => s + (a.distance || 0), 0),
    elevation: weekActs.reduce((s, a) => s + (a.elevation || 0), 0),
    calories: weekActs.reduce((s, a) => s + (a.calories || 0), 0),
    bySport: {},
  };
  weekActs.forEach(a => {
    if (!summary.bySport[a.sport]) summary.bySport[a.sport] = { seconds: 0, distance: 0, count: 0 };
    summary.bySport[a.sport].seconds += timerSeconds(a) || 0;
    summary.bySport[a.sport].distance += a.distance || 0;
    summary.bySport[a.sport].count += 1;
  });
  // Planned volume: time-based steps count as hours, distance-only steps are listed separately.
  const planned = { count: 0, seconds: 0, distance: 0, bySport: {} };
  cells.filter(Boolean).flatMap(c => c.plans).forEach(workout => {
    const totals = workoutTotals(workout);
    planned.count += 1;
    planned.seconds += totals.time;
    planned.distance += totals.distance / 1000;
    planned.bySport[workout.sport] = (planned.bySport[workout.sport] || 0) + totals.time;
  });
  return { summary, planned };
}

export function CalendarMonthNav({ date, years, onChange }) {
  const year = date.getFullYear(), month = date.getMonth(), today = new Date();
  const go = (y, m) => onChange(new Date(y, m, 1));
  return <div className="calendar-toolbar" role="group" aria-label="Kalendermonat">
    <button className="icon-knopf" type="button" aria-label="Vorheriger Monat" onClick={() => go(year, month - 1)}><Icon name="links" size={16} /></button>
    <h2>
      <Select aria-label="Monat wählen" value={month} onChange={event => go(year, +event.target.value)}>
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{new Date(year, i, 1).toLocaleDateString('de-DE', { month: 'long' })}</option>)}
      </Select>{' '}
      <Select aria-label="Jahr wählen" value={year} onChange={event => go(+event.target.value, month)}>
        {years.map(y => <option key={y} value={y}>{y}</option>)}
      </Select>
    </h2>
    <button className="icon-knopf" type="button" aria-label="Nächster Monat" onClick={() => go(year, month + 1)}><Icon name="chevron" size={16} /></button>
    {(year !== today.getFullYear() || month !== today.getMonth()) &&
      <button className="calendar-today" type="button" onClick={() => go(today.getFullYear(), today.getMonth())}>Heute</button>}
  </div>;
}

// On phones the month is a date picker with the selected day's real calendar entries below.
export function PhoneCalendar({ cursor, years, monthView, onMonthView, onDate, selected, title, weekdays, cells, children }) {
  const swipe = useRef(null);
  const year = cursor.getFullYear(), month = cursor.getMonth();
  const today = new Date();
  const pickMonth = (y, m) => {
    if (monthView) {
      const last = new Date(y, m + 1, 0).getDate();
      onDate(new Date(y, m, Math.min(cursor.getDate(), last)));
    } else {
      if (y === today.getFullYear() && m === today.getMonth()) return onDate(today);
      // Thursday determines which month a week belongs to.
      const first = new Date(y, m, 1);
      onDate(new Date(y, m, 1 + (4 - first.getDay() + 7) % 7), false);
    }
  };
  const step = direction => {
    if (monthView) pickMonth(year, month + direction);
    else onDate(new Date(year, month, cursor.getDate() + 7 * direction), false);
  };
  const swipeEnd = event => {
    const start = swipe.current, touch = event.changedTouches?.[0];
    swipe.current = null;
    if (!start || !touch) return;
    const dx = touch.clientX - start.clientX, dy = touch.clientY - start.clientY;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
  };
  const pick = date => {
    onDate(date);
    if (!monthView) document.querySelector(`.calendar-phone .calendar-day[data-date="${localDate(date)}"]`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  };
  const count = key => cells.reduce((sum, cell) => sum + (cell?.[key].length || 0), 0);
  return <div className="calendar calendar-phone"
    onTouchStart={event => { swipe.current = event.touches?.[0]; }} onTouchEnd={swipeEnd}>
    <div className="calendar-toolbar">
      <div className="calendar-pickers">
        <Select aria-label="Monat wählen" value={month} onChange={e => pickMonth(year, +e.target.value)}>
          {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{new Date(year, i, 1).toLocaleDateString('de-DE', { month: 'long' })}</option>)}
        </Select>
        <Select aria-label="Jahr wählen" value={year} onChange={e => pickMonth(+e.target.value, month)}>
          {years.map(y => <option key={y} value={y}>{y}</option>)}
        </Select>
      </div>
      <div className="calendar-view" role="group" aria-label="Kalenderansicht">
        <button type="button" aria-pressed={!monthView} onClick={() => onMonthView(false)}>Woche</button>
        <button type="button" aria-pressed={monthView} onClick={() => onMonthView(true)}>Monat</button>
      </div>
      {monthView ? <div className="calendar-legend">
        <span>{count('activities')} aufgezeichnet</span>
        <span>{count('plans')} geplant</span>
      </div> : <h2>{title}</h2>}
      <div className="calendar-nav">
        <button type="button" onClick={() => onDate(today)}>Heute</button>
        <button type="button" aria-label={monthView ? 'Vorheriger Monat' : 'Vorherige Woche'} onClick={() => step(-1)}><Icon name="links" size={16} /></button>
        <button type="button" aria-label={monthView ? 'Nächster Monat' : 'Nächste Woche'} onClick={() => step(1)}><Icon name="chevron" size={16} /></button>
      </div>
    </div>
    <div className={monthView ? 'calendar-strip calendar-month' : 'calendar-strip'}>
      {monthView && weekdays.map(day => <span className="calendar-chip-weekday" key={day} aria-hidden="true">{day}</span>)}
      {cells.map((cell, index) => {
        if (!cell) return <span key={index} aria-hidden="true" />;
        const key = localDate(cell.date);
        const sessions = [...cell.activities.map(a => ({ sport: a.sport })), ...cell.plans.map(w => ({ sport: w.sport, planned: true }))];
        const name = cell.date.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        const current = key === localDate(today);
        return <button type="button" key={key} aria-pressed={selected === key} aria-current={current ? 'date' : undefined}
          className={`calendar-chip${current ? ' today' : ''}${selected === key ? ' selected' : ''}`}
          aria-label={`${name}, ${sessions.length ? `${cell.activities.length} aufgezeichnet, ${cell.plans.length} geplant` : 'frei'}`}
          onClick={() => pick(cell.date)}>
          {!monthView && <span className="calendar-chip-weekday">{weekdays[index]}</span>}
          <span className="calendar-chip-number">{cell.day}</span>
          <span className="calendar-chip-dots" aria-hidden="true">
            {sessions.slice(0, 3).map((session, i) => <i key={i} className={session.planned ? 'planned' : undefined} style={{ '--dot': sportColor(session.sport) }} />)}
          </span>
        </button>;
      })}
    </div>
    {children}
  </div>;
}

function CalendarProfile({ values }) {
  if (!values || values.length < 2) return null;
  const points = values.map((elevation, at) => ({ elevation, at }));
  const path = linePath({ points, total: points.length - 1 }, 'elevation', axis(points, 'elevation'), 36, { area: true });
  return <svg className="calendar-profile" viewBox={`0 0 ${PLOT} 36`} preserveAspectRatio="none" aria-hidden="true">
    <title>Höhenprofil</title>
    <path d={path} />
  </svg>;
}

// Only days with multiple entries need to measure how many usable buttons fit.
export function CalendarEntries({ children, date, phone }) {
  const entries = React.Children.toArray(children);
  const frame = useRef(null);
  const id = useId();
  const [slots, setSlots] = useState(Infinity);
  const measure = !phone && entries.length > 1;
  useLayoutEffect(() => {
    if (!measure || !window.ResizeObserver) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      setSlots(Math.max(1, Math.floor(entry.contentRect.height / 24)));
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [measure]);

  if (phone) return children;
  const visible = entries.length > slots ? slots - 1 : entries.length;
  const more = entries.length - visible;
  return <div className="calendar-entries" ref={frame}>
    {entries.slice(0, visible)}
    {more > 0 && <>
      <button type="button" className="calendar-more" popovertarget={id} aria-label={`${more} weitere Einträge am ${date}`}>
        {visible ? `+ ${more} weitere` : `${more} Einträge`}
      </button>
      <div className="calendar-overflow" id={id} popover="auto" role="group" aria-label={date}
        onClick={event => { if (event.target.closest('button')) event.currentTarget.hidePopover?.(); }}>
        <div className="calendar-overflow-header">
          <strong>{date}</strong>
          <button type="button" className="icon-knopf" aria-label="Schließen"><Icon name="close" size={16} /></button>
        </div>
        {entries.slice(visible)}
      </div>
    </>}
  </div>;
}

export function CalendarActivity({ activity, preview, showProfile, onOpen }) {
  const { sport, title, distance, hrAvg, power } = activity;
  const label = sportLabels[sport] || sport;
  const seconds = timerSeconds(activity);
  const stats = [
    title || label, clock(seconds, true), distance != null && `${number(distance, 2)} km`,
    hrAvg > 0 && `Ø ${hrAvg} bpm`, power > 0 && `${power} W`,
  ].filter(Boolean).join(' · ');
  return <button type="button" className="calendar-activity" style={{ '--calendar-sport-color': sportColor(sport) }}
    onClick={() => onOpen(activity)} title={stats} aria-label={`${label} · ${hours(seconds)} · ${stats}`}>
    <span className="calendar-recording">
      <span className="calendar-activity-sport">{label}</span>
      <strong>{hours(seconds)}</strong>
      {distance != null && <span className="calendar-distance">{number(distance, 2)} km</span>}
      {showProfile ? <CalendarProfile values={preview?.elevationProfile} /> : <span className="calendar-profile-off" aria-hidden="true" />}
      {hrAvg > 0 ? <small>Ø {hrAvg} bpm</small> : power > 0 && <small>Ø {power} W</small>}
    </span>
  </button>;
}

// Keep familiar cycling templates short enough for the line below a recording.
function shortPlanName(name) {
  if (name === 'Kurze Grundlage Rad' || name === 'Grundlagenausdauer Rad') return 'Grundlage';
  if (name === 'Lange Grundlage Rad' || name === 'Lange Ausfahrt') return 'Lang';
  if (/^Grundlage mit Sprints( \d+×\d+ s)?$/.test(name)) return 'Sprints';
  return name;
}

export function CalendarPlan({ workout, compact, ...props }) {
  const sport = sportLabels[workout.sport] || 'Training';
  const name = workout.sport === 'ride' ? shortPlanName(workout.name) : workout.name;
  const duration = workoutSummary(workout);
  const info = name?.trimEnd().endsWith(` ${duration}`) ? '' : duration;
  const tooltip = compact || name !== workout.name ? `Geplant · ${sport} · ${workout.name}${info ? ` · ${info}` : ''}\n${props.title}` : props.title;
  return <button type="button" {...props} title={tooltip}>
    {!compact && <span className="calendar-plan-heading">{workout.sport === 'ride' ? 'Rad' : sport} · Geplant</span>}
    <span className="calendar-plan-name">{name}</span>
    {info && <span className="calendar-plan-duration">{compact && <span className="calendar-separator"> · </span>}{info}</span>}
  </button>;
}

const sessions = count => `${count} ${count === 1 ? 'Einheit' : 'Einheiten'}`;
function activityCount({ bySport, count }) {
  if (bySport.ride?.count === count) return count === 1 ? '1 Fahrt' : `${count} Fahrten`;
  if (bySport.run?.count === count) return count === 1 ? '1 Lauf' : `${count} Läufe`;
  return sessions(count);
}

export function CalendarSummary({ week: { cells, summary, planned }, whoopDays }) {
  const recovery = weekRecovery(cells.filter(Boolean).map(cell => localDate(cell.date)), whoopDays);
  return <div className="calendar-summary">
    {summary.count > 0 ? (
      <details className="calendar-summary-trained" name="calendar-totals">
        <summary title="Wochendetails anzeigen">
          <span>Trainiert</span>
          <strong>{hours(summary.seconds)}</strong>
          <span className="calendar-summary-stats">
            {summary.distance > 0 && <>{number(summary.distance, 1)} km<span className="calendar-separator"> · </span></>}
            <span>{activityCount(summary)}</span>
          </span>
        </summary>
        <dl>
          {Object.entries(summary.bySport).map(([sport, data]) => (
            <div key={sport}><dt>{sportLabels[sport] || sport}</dt><dd>{hours(data.seconds)}{data.distance > 0 && ` · ${fixed(data.distance)} km`}</dd></div>
          ))}
          {summary.elevation > 0 && <div><dt>Höhenmeter</dt><dd>{number(summary.elevation)} m</dd></div>}
          {summary.calories > 0 && <div><dt>Kalorien</dt><dd>{number(summary.calories)} kcal</dd></div>}
        </dl>
      </details>
    ) : <p className="calendar-summary-empty">Keine Aktivitäten</p>}
    {planned.count > 0 && (
      <details className="calendar-summary-planned" name="calendar-totals">
        <summary title="Geplante Einheiten anzeigen"><span>Geplant</span>
          <span>{planned.seconds || !planned.distance ? hours(planned.seconds) : `${number(planned.distance, 2)} km`}</span>
        </summary>
        <div>
          {sessions(planned.count)}{planned.distance > 0 && ` · + ${number(planned.distance, 2)} km`}
          {Object.keys(planned.bySport).length > 1 && <dl>
            {Object.entries(planned.bySport).map(([sport, seconds]) => (
              <div key={sport}><dt>{sportLabels[sport] || sport}</dt><dd>{hours(seconds)}</dd></div>
            ))}
          </dl>}
        </div>
      </details>
    )}
    <WeekRecovery summary={recovery} />
  </div>;
}
