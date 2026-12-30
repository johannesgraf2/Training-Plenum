import React from 'react';
import { Icon, sportIcon } from '../icons';
import { CheckInStrip } from '../CoachToday';
import { isoWeek } from '../AICoach';
import { planLength, useTrainingWeek } from '../Home';
import { useRaceGoal } from '../RaceGoal';
import { RecoveryHint, planningHint } from '../Recovery';
import { sportLabels } from '../sports';
import { fixed, hours, number, timerSeconds } from '../activityFormat';
import { dateText } from '../WhoopDashboard';
import { RecoveryCard } from './Body';
import { LastSession } from './Recording';

function Week({ week, today, onCalendar }) {
  const peak = Math.max(1, ...week.map(d => Math.max(d.done, d.planned)));
  const done = week.reduce((total, d) => total + d.done, 0);
  const planned = week.reduce((total, d) => total + d.planned, 0);
  return <section className="os-card os-week">
    <div className="os-week-total">
      <button className="os-cap" type="button" onClick={() => onCalendar(today)}><Icon name="calendar" />Diese Woche
        <small>KW {Number(isoWeek(today).slice(-2))}<Icon name="chevron" size={15} /></small></button>
      <div className="os-count"><b>{hours(done * 60).replace(' h', '')}<small> h</small></b><span>{planned > 0 ? `von ${hours(planned * 60)} geplant` : 'absolviert'}</span></div>
    </div>
    <div className="os-week-days">{week.map(({ key, label, acts, plans, done, planned }, index) => {
      const title = [dateText(key), ...acts.map(a => a.title), ...plans.map(w => `${w.name} · geplant`)].join(' · ');
      return <button key={key} type="button" aria-current={key === today ? 'date' : undefined} title={title} aria-label={title} onClick={() => onCalendar(key)}>
        <span><i className="plan" style={{ '--i': index, height: `${100 * planned / peak}%` }} />
          {done > 0 && <i className="done" style={{ '--i': index, height: `${100 * done / peak}%` }} />}
          {plans.length > 0 && !planned && !done && <i className="untimed" />}</span>{label}
      </button>;
    })}</div>
  </section>;
}

// Contour lines for the season card. These are decorative, not a recorded elevation profile.
const peaks = Array.from({ length: 32 }, (_, i) => <path key={i} opacity={0.78 - i / 55}
  transform={`translate(${i * 1.4} ${i * 3.65}) scale(1 ${1 - i * .027})`}
  d="M-50 128 Q30 116 49 91 L65 82 77 65 88 71 97 70 Q112 67 131 44 L151 34 174 7 181 11 193 8 203 22 230 52 241 51 254 62 262 59 280 72 298 64 321 41 331 36 341 22 355 23 363 32 371 27 395 58 429 70" />);

function SeasonGoal({ apiBase, eventsVersion, onEditGoal, onPage }) {
  const { status, goal, hasGoal, title, days } = useRaceGoal(apiBase, eventsVersion);
  const countdown = days == null ? 'Datum eintragen' : days === 0 ? 'Heute' : days < 0 ? `Vor ${-days} ${days === -1 ? 'Tag' : 'Tagen'}`
    : `Noch ${days} ${days === 1 ? 'Tag' : 'Tage'}`;
  return <section className="os-card os-goal" aria-label="Saisonziel">
    <svg viewBox="0 0 400 145" preserveAspectRatio="none" aria-hidden="true">{peaks}</svg>
    {hasGoal ? <button type="button" onClick={goal.date ? () => onPage('season') : onEditGoal}>
      <span className="os-goal-name">
        <small><Icon name="flag" size={16} /><span>Saisonziel{goal.date && ' ·'}</span>
          {goal.date && <time dateTime={goal.date}>{dateText(goal.date, { day: 'numeric', month: 'short', year: 'numeric' })}</time>}</small>
        <strong>{title}</strong>
      </span>
      <span className="os-count">{countdown}<Icon name="chevron" size={16} /></span>
    </button> : status === 'loading' ? <p role="status">Ziel wird geladen …</p> :
      <button type="button" onClick={onEditGoal}><Icon name="flag" />{status === 'error' ? 'Ziel gerade nicht verfügbar' : 'Wettkampfziel eintragen'}<Icon name="arrow" size={16} /></button>}
  </section>;
}

function RecordedStats({ activity }) {
  const seconds = timerSeconds(activity);
  const metrics = [
    seconds != null && ['Dauer', hours(seconds)],
    activity.distance > 0 && ['Distanz', `${fixed(activity.distance, activity.sport === 'ride' ? 1 : 2)} km`],
    activity.power > 0 && ['Ø Leistung', `${number(activity.power)} W`],
    activity.hrAvg > 0 && ['Ø Puls', `${number(activity.hrAvg)} bpm`],
  ].filter(Boolean);
  return metrics.length > 0 && <dl className="os-session-stats">{metrics.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export default function Today({ apiBase, user, activities, plannedWorkouts, workoutLoadError, onReloadWorkouts, onOpenActivity, onOpenWorkout,
  onEditGoal, whoopDays, status, onOpenWhoop, onOpenCoach, onStartOnboarding, today: day, onOpenCheckIn, ai, eventsVersion, onPage,
  onCalendar, onBody, onImport, loading, plansReady, date }) {
  const week = useTrainingWeek(activities, plannedWorkouts, date);
  const { plans, acts } = week.find(d => d.key === date);
  // This is a display choice only. Leave workout assignments to the weekly review.
  const activity = plans.length ? acts.find(a => plans.some(w => w.sport === a.sport)) : acts[0];
  const workout = activity ? null : plans[0];
  const otherPlans = plans.filter(w => w !== workout);
  const otherActs = acts.filter(a => a !== activity);
  const fresh = !status?.stale && !status?.lastError;
  const recovery = fresh ? whoopDays[date]?.noopRecovery : null;
  const hint = ai && fresh && !activity ? planningHint(whoopDays[date], date, plannedWorkouts) : null;
  const sport = activity?.sport || workout?.sport;
  const sportName = sportLabels[sport] || sport;
  const waiting = !plansReady || (loading && !workout);
  // Imported rides often repeat the date already shown above the title.
  const defaultTitle = `${sportName} · ${date.split('-').reverse().join('.')}`;
  const activityName = activity?.title === defaultTitle ? sportName : activity?.title;
  const title = activity || workout ? activityName || workout?.name || sportName || 'Training'
    : waiting ? 'Training wird geladen …' : workoutLoadError ? 'Plan nicht verfügbar' : 'Ruhetag';
  const open = activity ? () => onOpenActivity(activity) : workout ? () => onOpenWorkout(workout) : () => onOpenWorkout({ date });
  return <div className="os-today">
    <div className="os-focus">
      <SeasonGoal apiBase={apiBase} eventsVersion={eventsVersion} onEditGoal={onEditGoal} onPage={onPage} />
      <header className="os-title os-greeting">
        <div className="os-dayline">
          <time dateTime={date}>{dateText(date, { weekday: 'long', day: 'numeric', month: 'long' })}</time>
          {activity ? <span className="os-completed"><Icon name="check" size={16} />Abgeschlossen</span>
            : workout && <span><Icon name="calendar" size={15} />Geplant</span>}
        </div>
        <h1>{activity && <Icon name={sportIcon(sport)} />}{title}</h1>
        {activity ? <RecordedStats activity={activity} /> : <>
          <div className="os-session">
            <Icon name={sport ? sportIcon(sport) : 'moon'} size={20} />
            {workout ? [sportName, planLength(workout)].filter(Boolean).join(' · ') : waiting || workoutLoadError ? 'Trainingsplan' : 'Keine Einheit geplant'}
            {recovery != null && <span>{recovery >= 67 ? 'Gut erholt' : `${number(recovery)} % Erholung`}</span>}
          </div>
          {workout?.notes?.trim() && <p className="os-session-notes">{workout.notes.trim().split('\n')[0]}</p>}
        </>}
        <div className="os-actions">
          <button type="button" className="os-button primary" onClick={open} disabled={waiting && !activity}>
            {activity ? 'Aktivität öffnen' : workout ? 'Workout öffnen' : 'Workout hinzufügen'}<Icon name="arrow" size={17} />
          </button>
          {ai && <CheckInStrip compact today={day} onOpen={onOpenCheckIn} onOpenCoach={onOpenCoach} onStartOnboarding={onStartOnboarding} />}
        </div>
        {(otherPlans.length > 0 || otherActs.length > 0) && <div className="os-more">
          {otherPlans.map(w => <button type="button" key={`plan-${w.id}`} onClick={() => onOpenWorkout(w)}>
            <Icon name={sportIcon(w.sport)} size={17} />{activity?.sport === w.sport ? 'Plan' : 'Geplant'} · {w.name || planLength(w)}<Icon name="chevron" size={15} />
          </button>)}
          {otherActs.map(a => <button type="button" key={a.id} onClick={() => onOpenActivity(a)}>
            <Icon name="check" size={16} />{a.title}<Icon name="chevron" size={15} />
          </button>)}
        </div>}
      </header>
    </div>
    {workoutLoadError && <p role="alert" className="os-warning">{workoutLoadError} <button type="button" onClick={onReloadWorkouts}>Erneut laden</button></p>}
    <RecoveryHint hint={hint} onOpenWorkout={onOpenWorkout} onOpenCoach={onOpenCoach} />
    <div className="os-pair">
      <RecoveryCard days={whoopDays} today={date} status={status} onDate={onBody} onConnect={onOpenWhoop} />
      <LastSession apiBase={apiBase} user={user} activity={activity || activities[0]} featured={!!activity} today={date} loading={loading} onImport={onImport} onOpen={onOpenActivity} />
    </div>
    <Week week={week} today={date} onCalendar={onCalendar} />
  </div>;
}
