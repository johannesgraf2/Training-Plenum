import React from 'react';
import { ClaudePrompt } from './ClaudePrompt';

const finish = 'Bearbeite nur diesen Auftrag mit next_coach_request (jobId aus job.id) und answer_coach_request bis idle. ' +
  'Bei processing erneut abrufen. Prüfe den Abschluss und get_coach_briefing. Fasse Zielstand, die Entscheidung für ' +
  'die Folgewoche und neue Wochen kurz zusammen. Nenne offene Fragen und die nächste Erfolgskontrolle. ' +
  'Bestätige nichts. Alle Kalenderänderungen gebe ich selbst in Plēnum frei.';

export const weeklyPrompt = week => 'Werte in Training Plēnum über MCP ' + week + ' aus, prüfe die direkt folgende Woche ' +
  'und schlage fällige neue Wochen vor. Nutze plan_training_week (confirm=true, week="' + week + '"). ' + finish;

export const weeklyTask = 'Aktualisiere meine Wochenaufgabe für Training Plēnum oder richte sie neu ein, falls sie fehlt. ' +
  'Wiederhole sie jeden Sonntag um 20 Uhr (Europe/Berlin). ' +
  'Rufe bei jeder Ausführung in Training Plēnum über MCP plan_training_week (confirm=true) ohne feste Woche auf. ' +
  'Lass unsichere Zuordnungen offen. Falls bereits erledigt oder blockiert, melde den Stand und beende die Aufgabe. ' + finish;

const status = { confirmed: 'Übernommen', pending: 'Freigabe offen', discarded: 'Verworfen', expired: 'Abgelaufen',
  unchanged: 'Keine Änderung nötig' };

export function WeeklyPlanning({ overview, manual, onStart, onReview }) {
  const { reviewWeek, weeklyPlan, proposals, reviewOpen, job } = overview;
  const result = reviewOpen ? null : weeklyPlan;
  const blocked = proposals.length > 0;
  const retry = job?.kind === 'weekly' && ['stopped', 'failed'].includes(job.status);
  const ready = !result || ['expired', 'discarded'].includes(result.status);
  const stale = result && proposals.some(p => p.proposalId === result.proposalId && p.stale);
  return <section className="coach-card weekly-planning" aria-label="Wochenplanung">
    <div>
      <span className="coach-eyebrow">Wochenplanung · Rückblick auf {reviewWeek}</span>
      <h2>{result ? (stale ? 'Erneute Prüfung nötig' : status[result.status]) : 'Passt die nächste Woche noch?'}</h2>
      {ready && <p>Claude bewertet dein Training und prüft die Folgewoche. {manual
        ? 'Neue Wochen planst du im manuellen Modus separat.'
        : 'Fällige neue Wochen kommen in dieselbe Vorschau.'} Erst deine Freigabe ändert den Kalender.</p>}
      {!ready && !stale && <>
        {result.checkedWeek && <p><strong>{result.checkedWeek} · {result.changedWeeks.length ? 'Anpassung' : 'Passt wie geplant'}</strong> {result.reason}</p>}
        {!!result.newWeeks.length && <p><strong>Neu</strong> · {result.newWeeks.join(', ')}</p>}
        {result.status === 'pending' && <p className="coach-muted">Prüfe den Vorschlag unten. Dein Kalender ist noch unverändert.</p>}
      </>}
      {ready && blocked && <p className="coach-muted">Entscheide zuerst über die offene Planänderung.</p>}
    </div>
    <div className="coach-actions">
      {ready && !blocked && <button className="coach-primary" onClick={onStart}>
        {retry ? 'Wochenplanung fortsetzen' : 'Woche mit Claude planen'}</button>}
      <button onClick={() => onReview(reviewWeek)}>{reviewOpen ? 'Zuordnungen prüfen' : 'Zum Wochenreview'}</button>
    </div>
  </section>;
}

export function WeeklyProgress({ job, stopping, onStop }) {
  const state = { running: 'Läuft', done: 'Fertig', pending: 'Offen' };
  const waiting = job.claude?.status === 'waiting';
  return <section className="coach-card weekly-progress" aria-label="Laufende Wochenplanung">
    <div className="coach-section-heading">
      <h2>Wochenplanung</h2>
      <button type="button" disabled={stopping} onClick={onStop}>{stopping ? 'Wird gestoppt …' : 'Stoppen'}</button>
    </div>
    <ol aria-live="polite">
      {job.steps.map(step => <li key={step.id} className={step.status}><span>{step.label}</span>
        <strong>{step.status === 'running' && waiting ? 'Wartet auf Claude' : state[step.status]}</strong></li>)}
    </ol>
    {job.claude && <details><summary>Gespräch unterbrochen? In Claude fortsetzen</summary>
      <ClaudePrompt prompt={'Setze in Training Plēnum die Wochenplanung mit job.id=' + job.id + ' fort. ' + finish} />
    </details>}
  </section>;
}
