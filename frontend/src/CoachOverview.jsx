import React from 'react';
import RaceProgress from './RaceProgress';
import { dateLabel } from './coachOnboarding';

const hours = n => Number(n).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' h';

export default function CoachOverview({ overview, plan, onPlan, onReview, onRefresh, onEditEvent }) {
  const { period, latest, event, nextReviewDate, reviewOpen, reviewWeek } = overview;
  const { block, goal, planWeek, plannedHours } = period;
  const purpose = block && plan.blocks?.find(b => b.id === block.id)?.purpose;
  const active = plan.frame?.status === 'active';
  const date = event?.startDate || goal?.date;
  const target = event?.title || goal?.name;
  const next = plan.settings?.startDate > overview.date;
  return <div className="coach-overview">
    {active && <section className="coach-card coach-block" aria-label="Trainingsfortschritt">
      <div className="coach-section-heading">
        <span className="coach-eyebrow">{period.week} · {block ? 'Aktueller Block' : 'Trainingsplan'}</span>
        {block && <span className="coach-badge">{block.deload && 'Entlastung · '}Blockwoche {block.weekNumber} von {block.totalWeeks}</span>}
      </div>
      <h2>{block ? [block.typeName, block.secondaryName].filter(Boolean).join(' · ') :
        next ? 'Start am ' + dateLabel(plan.settings.startDate, true) : 'Kein aktueller Trainingsblock'}</h2>
      {purpose && <p>{purpose}</p>}
      {block?.focus && block.focus !== purpose && <p><strong>Wochenziel</strong> · {block.focus}</p>}
      {planWeek && <div className="coach-timeline">
        <div><strong>Planwoche {planWeek.number} von {planWeek.total}</strong>
          {(plannedHours ?? block?.targetHours) != null && <span>{hours(plannedHours ?? block.targetHours)} {plannedHours != null ? 'geplant' : 'Zielumfang'}</span>}</div>
        <progress value={planWeek.number} max={planWeek.total} aria-label="Zeitlicher Planfortschritt" />
      </div>}
      <div className="coach-actions"><button onClick={onPlan}>Zum Trainingsplan</button></div>
    </section>}
    {(target || date || active) && <section className="coach-card coach-target" aria-label="Trainingsziel">
      <span className="coach-eyebrow">{event ? event.priority + '-Wettkampf' : 'Trainingsziel'}{date && ' · ' + dateLabel(date, true)}</span>
      <h2>{target || 'Dein Trainingsziel'}</h2>
      {event ? <p className="coach-countdown">{event.days === 0 ? 'Läuft heute' : event.days === 1 ? 'Noch 1 Tag' : 'Noch ' + event.days + ' Tage'}</p>
        : period.weeksToGoal != null && <p className="coach-countdown">{period.weeksToGoal ? 'Noch ' + period.weeksToGoal + ' Wo.' : 'Diese Woche'}</p>}
      {!event && latest && !latest.stale && <p>{latest.strategy.goalAssessment}</p>}
      {!target && !date && <p className="coach-muted">Du kannst einen Wettkampf oder ein Leistungsziel in den Planoptionen hinterlegen.</p>}
    </section>}
    {event && <RaceProgress event={event} latest={latest} onEdit={() => onEditEvent(event.id)} />}
    <section className="coach-card coach-verdict" aria-label="Letzte Einschätzung">
      <span className="coach-eyebrow">Claude{latest && ' · ' + latest.week}</span>
      <h2>Letzte Einschätzung</h2>
      {latest ? <>
        {latest.stale && <p className="coach-muted">Die Trainingsdaten haben sich seit diesem Bericht geändert.</p>}
        <p>{latest.summary}</p>
        <p className="coach-strategy"><strong>Ausblick · {latest.strategy.direction}</strong><br />{latest.strategy.nextWeek}</p>
        {!latest.stale && latest.strategy.followUp && <p><strong>Beim nächsten Review prüfen</strong> · {latest.strategy.followUp}</p>}
        <button onClick={() => onReview(latest.week)}>Zum Bericht</button>
      </> : <p className="coach-muted">Nach deinem ersten Wochenreview findest du hier das Fazit und die Strategie für die nächste Woche.</p>}
    </section>
    <section className="coach-card coach-review-date" aria-label="Nächstes Wochenreview">
      <span className="coach-eyebrow">Nächstes Wochenreview</span>
      <h2>Sonntag, {dateLabel(nextReviewDate, true)}</h2>
      <p className="coach-muted">Vorschlag für die Claude-Aufgabe · 20 Uhr, Berlin. Die Vorlage für die automatische Wochenplanung findest du im Wochenreview.</p>
      {reviewOpen && <p><strong>{reviewWeek} ist noch offen.</strong></p>}
      <div className="coach-actions"><button className={reviewOpen ? 'coach-primary' : ''} onClick={() => onReview(reviewWeek)}>
        {reviewOpen ? 'Woche prüfen' : 'Zum Wochenreview'}</button>
        <button onClick={onRefresh}>Aktualisieren</button></div>
    </section>
  </div>;
}
