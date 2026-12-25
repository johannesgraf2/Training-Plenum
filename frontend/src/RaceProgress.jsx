import React from 'react';
import { dateLabel } from './coachOnboarding';

const value = (n, unit) => n.toLocaleString('de-DE', { maximumFractionDigits: unit === 'km' ? 2 : 1 }) + ' ' + unit;
const duration = seconds => [Math.floor(seconds / 3600) || null, Math.floor(seconds / 60) % 60, seconds % 60]
  .filter(n => n !== null).map(n => String(n).padStart(2, '0')).join(':');
const gap = seconds => seconds === 0 ? 'Zielzeit erreicht' : duration(Math.abs(seconds)) + (seconds > 0 ? ' über Zielzeit' : ' unter Zielzeit');

function Metric({ label, actual, target, unit, children }) {
  const ratio = actual != null && target > 0 ? Math.round(actual / target * 100) : null;
  return <div className="race-metric">
    <strong>{label}</strong>
    <div>{actual == null ? 'Keine Aufzeichnung' : value(actual, unit)}{target > 0 && ' von ' + value(target, unit)}</div>
    {ratio != null && <div className="race-gauge"><progress value={Math.min(ratio, 100)} max={100} aria-label={label} /><span>{ratio} %</span></div>}
    <small>{children}</small>
  </div>;
}

function Peak({ label, values, target, unit }) {
  const { recent, previous } = values;
  if (!recent && !target) return null;
  return <Metric label={label} actual={recent?.value} target={target} unit={unit}>
    {recent && dateLabel(recent.date)}
    {recent && previous && ' · zuvor ' + value(previous.value, unit)}
    {!recent && 'Kein aktueller Vergleichswert'}
  </Metric>;
}

export default function RaceProgress({ event, latest, onEdit }) {
  const { timeline, volume, time, targetSeconds, distanceKm, elevationM } = event;
  const assessment = !latest?.stale && latest?.raceAssessment;
  const recent = time?.recent;
  const raceDetails = [distanceKm && value(distanceKm, 'km'), elevationM && value(elevationM, 'hm'),
    targetSeconds ? 'Zielzeit ' + duration(targetSeconds) : 'Ziel · Ankommen'].filter(Boolean).join(' · ');
  return <section className="coach-card race-progress" aria-label="Trainingsstand zum Wettkampf">
    <div className="coach-section-heading">
      <div><span className="coach-eyebrow">Trainingsstand zum Wettkampf</span><h2>{raceDetails}</h2></div>
      <div className="coach-actions">
        {assessment && <span className="coach-badge">{latest.week} · {assessment.status}</span>}
        <button onClick={onEdit}>{distanceKm ? 'Wettkampf bearbeiten' : 'Zielwerte ergänzen'}</button>
      </div>
    </div>
    <div className="race-metrics">
      {timeline && <Metric label="Vorbereitungszeit" actual={timeline.elapsed} target={timeline.total} unit="Tage">
        {dateLabel(timeline.start)} bis {dateLabel(event.startDate)}
      </Metric>}
      {volume && <Metric label="Trainingsumfang im Plan" actual={volume.recorded == null ? null : volume.recorded / 60}
        target={volume.planned / 60} unit="h">{dateLabel(volume.start)} bis {dateLabel(volume.end)} · Wettkampfsportarten</Metric>}
      {event.km && <Peak label="Längste Einheit" values={event.km} target={distanceKm} unit="km" />}
      {event.power?.map(item => <Peak key={item.minutes} label={item.minutes + '-Minuten-Leistung'} values={item} unit="W" />)}
      {event.climb && elevationM > 0 && <Peak label="Meiste Höhenmeter" values={event.climb} target={elevationM} unit="hm" />}
    </div>
    {!distanceKm && <p className="coach-muted">Ergänze die Wettkampfdistanz für den Streckenvergleich und bei Bedarf deine Zielzeit.</p>}
    {targetSeconds > 0 && <div className="race-result">
      {recent ? <>
        <strong>{gap(recent.gapSeconds)}</strong>
        <span>{duration(recent.seconds)} über {value(recent.km, 'km')} am {dateLabel(recent.date)}
          {time.previous && ' · zuvor ' + duration(time.previous.seconds)}</span>
      </> : <span>Für die Zielzeit fehlt eine vergleichbare Zeit über die Wettkampfdistanz.</span>}
    </div>}
    {assessment && <div className="race-assessment">
      <p><strong>Stand in dieser Phase</strong><br />{assessment.gap}</p>
      <p><strong>Nächster Test</strong><br />{assessment.nextTest}</p>
    </div>}
    {!assessment && <p className="coach-muted">{latest?.sameGoal && !latest.stale ? latest.strategy.goalAssessment :
      'Im Wochenreview kann Claude einschätzen, ob du mit der verbleibenden Zeit im Soll liegst.'}</p>}
    <small>Der Umfang vergleicht aufgezeichnete Stunden mit ausgearbeiteten Planwochen bis gestern.
      {(event.km || event.power) && ' Bestwerte stammen aus den letzten 42 Tagen, „zuvor“ aus den 42 Tagen davor. Strecke und Bedingungen können abweichen.'}
      {' '}Die Prozentwerte beschreiben einzelne Messgrößen. Sie sagen keine Wettkampfleistung voraus.</small>
  </section>;
}
