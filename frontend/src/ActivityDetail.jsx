import React, { useCallback, useMemo, useRef, useState } from 'react';
import './ActivityDetail.css';
import ActivityStart from './ActivityStart';
import ActivityMenu from './ActivityMenu';
import ActivityPhone from './ActivityPhone';
import { StravaUpload } from './Strava';
import RouteMap from './RouteMap';
import { Replay } from './plenum/Recording';
import { PhoneTimeline, Timeline, chartLanes } from './ActivityCharts';
import { Intervals, LapTable, PhoneLaps, PhoneZones, Zones } from './ActivitySections';
import { nearestPoint, readLaps, timeline } from './activityChart';
import { activityDate, averageSpeed, clock, fixed, number, speedStyle, timerSeconds } from './activityFormat';
import { Icon } from './icons';
import { SportMark, sportLabels } from './sports';

const EMPTY = [];
const NO_DETAILS = {};
const sectionLabels = { ...sportLabels, transition: 'Wechsel', unknown: 'Unbekannte Sportart' };

/** The figures athletes look for first, then the rest. What was not recorded is left out; zero is a recorded value. */
export function keyFigures(activity) {
  const { analysis } = activity;
  const seconds = timerSeconds(activity);
  const paused = activity.fitDetails?.elapsedSeconds - seconds;
  const speed = speedStyle(activity.sport);
  const average = averageSpeed(activity);
  const np = activity.sport === 'ride' ? analysis?.np : null;
  const figure = (label, value, text, unit = '', note = '') => ({ label, value, text, unit, note });
  const time = figure('Zeit', seconds, clock(seconds), '', paused >= 60 ? `${clock(paused)} ${paused >= 3600 ? 'h' : 'min'} Pause` : '');
  const distance = figure('Distanz', activity.distance || null, fixed(activity.distance, activity.sport === 'ride' ? 1 : 2), 'km', average && !speed.metres ? `Ø ${fixed(average)} km/h` : '');
  const pace = figure('Ø Tempo', average, speed.format(average), speed.unit, speed.metres === 1000 && average ? `${fixed(average)} km/h` : '');
  const normalized = figure('Norm. Leistung', np, number(np), 'W', np && analysis.ftp ? `${Math.round(np / analysis.ftp * 100)} % der FTP` : '');
  const load = figure('Belastung', analysis?.load, number(analysis?.load), 'TSS', { power: 'aus Leistung', hr: 'aus Puls', mixed: 'Leistung und Puls' }[analysis?.loadSource] || '');
  const hr = figure('Ø Puls', activity.hrAvg, number(activity.hrAvg), 'bpm');
  const rest = [
    figure('Ø Leistung', activity.power, number(activity.power), 'W'), hr,
    figure('Ø Kadenz', activity.cadence, number(activity.cadence), 'U/min'),
    figure('Max. Puls', activity.hrMax, number(activity.hrMax), 'bpm'),
    figure('Anstieg', activity.elevation, number(activity.elevation), 'm'),
    figure('Energie', activity.calories, number(activity.calories), 'kcal'),
  ];
  const present = list => list.filter(item => Number.isFinite(item.value));
  const main = speed.metres ? pace : np != null ? normalized : hr;
  return { big: present([time, distance, main, load]), small: present(rest).filter(item => item !== main), pace, main, load, time, distance, present };
}

const missingSettings = (activity, analysis) => {
  if (!analysis) return '';
  const recorded = key => activity.timeSeries?.some(point => point[key] > 0);
  const missing = [activity.sport === 'ride' && !analysis.ftp && recorded('power') && 'FTP', !analysis.maxHr && recorded('hr') && 'HFmax'].filter(Boolean);
  return missing.length ? `Für ${missing.length > 1 ? 'deine Zonen' : missing[0] === 'FTP' ? 'die Leistungszonen' : 'die Pulszonen'} fehlt noch deine ${missing.join(' und ')}. Du trägst sie oben rechts unter „Profil und Leistungswerte“ ein.` : '';
};

export default function ActivityDetail({ activity: a, onBack, onSaveStart, onDelete, onPrevious, onNext, apiBase, phone = false, recovery, backLabel }) {
  const details = a.fitDetails || NO_DETAILS;
  const data = a.timeSeries || EMPTY;
  const { analysis } = a;
  const ftp = a.sport === 'ride' ? analysis?.ftp : null;
  const series = useMemo(() => timeline(data, details), [data, details]);
  const fine = useMemo(() => timeline(data, details, 2000), [data, details]);
  const lanes = useMemo(() => chartLanes(series, a, ftp), [series, a, ftp]);
  const laps = useMemo(() => readLaps(details.laps, a.sport), [details, a.sport]);
  const [selection, setSelection] = useState(null);
  const selectedRecord = selection?.data === data ? selection.record : null;
  const selectRecord = useCallback(record => setSelection(previous => previous?.data === data && previous.record === record ? previous : { data, record }), [data]);
  const index = selectedRecord && Number.isFinite(selectedRecord.time) && series.points.length ? nearestPoint(series.points, selectedRecord.time, point => point.record.time) : null;
  const selectIndex = position => selectRecord(series.points[position].record);

  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const deletePending = useRef(false);
  const menuButton = useRef(null);
  const cancelDelete = () => {
    if (deletePending.current) return;
    setConfirmDelete(false);
    setDeleteError('');
    menuButton.current?.focus();
  };
  const removeActivity = async () => {
    if (deletePending.current) return;
    deletePending.current = true;
    setDeleting(true);
    setDeleteError('');
    try {
      await onDelete(a.id);
    } catch (error) {
      setDeleteError('Aktivität konnte nicht gelöscht werden. Bitte versuche es erneut.');
    } finally {
      deletePending.current = false;
      setDeleting(false);
    }
  };
  const askDelete = onDelete && !deleting && !editing ? () => { setConfirmDelete(true); setDeleteError(''); } : null;
  const confirmation = editing ? <ActivityStart activity={a} onSave={onSaveStart}
    onClose={() => { setEditing(false); menuButton.current?.focus(); }} /> : confirmDelete && <section id="activity-delete-confirmation" className="activity-delete-confirmation"
      role="group" aria-labelledby="activity-delete-title" aria-busy={deleting}
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); cancelDelete(); } }}>
      <h2 id="activity-delete-title">Aktivität wirklich löschen?</h2>
      <p><strong>{a.title}</strong> · {new Date(a.date).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}</p>
      <p>Die Aktivität wird aus deinem Kalender, deinen Listen und Auswertungen entfernt. Das lässt sich nicht rückgängig machen.</p>
      {deleteError && <p role="alert" className="activity-delete-error">{deleteError}</p>}
      <div className="activity-confirm-actions">
        <button type="button" autoFocus disabled={deleting} onClick={cancelDelete}>Abbrechen</button>
        <button type="button" className="activity-delete-confirm" disabled={deleting} onClick={removeActivity}>
          {deleting ? 'Wird gelöscht…' : 'Endgültig löschen'}
        </button>
      </div>
    </section>;

  const figures = keyFigures(a);
  const missing = missingSettings(a, analysis);
  const menu = {
    fileUrl: a.originalFileUrl && apiBase + a.originalFileUrl,
    exportUrl: a.exportUrl && apiBase + a.exportUrl,
    onEdit: onSaveStart && !confirmDelete && !editing ? () => setEditing(true) : null,
    onDelete: askDelete, buttonRef: menuButton,
  };
  const card = phone ? 'phone-section' : 'activity-card';
  const sessions = details.sessions?.length > 1 && <section className={card}><h2>Sportabschnitte</h2><div className="activity-table-scroll"><table>
    <thead><tr><th scope="col">Sport</th><th scope="col">Start</th><th scope="col">Zeit</th><th scope="col">Distanz</th></tr></thead>
    <tbody>{details.sessions.map((session, i) => <tr key={i}><th scope="row">{sectionLabels[session.sport] || session.sport}</th><td>{session.startTime ? new Date(session.startTime).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '—'}</td><td>{clock(session.timerSeconds)}</td><td>{fixed(session.distanceKm, 2)} km</td></tr>)}</tbody></table></div></section>;
  const notes = a.notes && <section className={card}><h2>Notizen</h2><p className="activity-notes">{a.notes}</p></section>;
  const replay = !confirmation && <Replay key={a.id} data={data} details={details} record={selectedRecord} onSelect={selectRecord} />;
  const nothing = !lanes.length && <p className="activity-note">Zu dieser Aktivität gibt es keine einzelnen Messpunkte.</p>;

  if (phone) {
    const { present, distance, time, main, load, pace, small } = figures;
    const speed = main === pace ? [] : [pace];
    return <ActivityPhone activity={a} data={data} big={present([distance, time, main])} small={[...present([...speed, load]), ...small]} selectedRecord={selectedRecord} onSelectRecord={selectRecord}
      onBack={onBack} backLabel={backLabel} menu={menu} confirmation={confirmation} recovery={recovery}>
      {replay}
      {laps.intervals && <PhoneLaps laps={laps} sport={a.sport} ftp={ftp} />}
      {!!lanes.length && <PhoneTimeline series={series} lanes={lanes} index={index} onIndex={selectIndex} />}
      {!laps.intervals && laps.rows.length > 1 && <PhoneLaps laps={laps} sport={a.sport} ftp={ftp} />}
      <PhoneZones analysis={analysis} missing={missing} />
      {sessions}{notes}{nothing}
      <StravaUpload key={a.date} activity={a} apiBase={apiBase} />
    </ActivityPhone>;
  }
  return <article className="activity-detail">
    <header className="activity-heading">
      <div><p><SportMark sport={a.sport} suffix={activityDate(a.date)} /></p><h1>{a.title}</h1></div>
      <div className="activity-actions">
        {recovery}
        <button type="button" className="activity-button" aria-label="Vorherige Aktivität" title="Vorherige Aktivität" disabled={!onPrevious} onClick={onPrevious}><Icon name="links" size={18} /></button>
        <button type="button" className="activity-button" aria-label="Nächste Aktivität" title="Nächste Aktivität" disabled={!onNext} onClick={onNext}><Icon name="chevron" size={18} /></button>
        <ActivityMenu className="activity-button" {...menu} />
      </div>
    </header>
    {confirmation}
    <div className="activity-overview">
      <RouteMap key={a.id} data={data} selectedRecord={selectedRecord} onSelectRecord={selectRecord} />
      <section className="activity-card activity-figures" aria-label="Kennzahlen">
        <dl className="figures-big">{figures.big.map(item => <div key={item.label}><dt>{item.label}</dt><dd><strong>{item.text}{item.unit && <small> {item.unit}</small>}</strong>{item.note && <span>{item.note}</span>}</dd></div>)}</dl>
        {!!figures.small.length && <dl className="figures-small">{figures.small.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.text} {item.unit}</dd></div>)}</dl>}
      </section>
    </div>
    {replay}
    {!!lanes.length && <Timeline series={series} lanes={lanes} laps={laps} index={index} onIndex={selectIndex} />}
    {laps.intervals && <Intervals laps={laps} points={fine.points} sport={a.sport} ftp={ftp} />}
    <div className="activity-columns">
      {laps.rows.length > 1 && <LapTable laps={laps} sport={a.sport} ftp={ftp} />}
      <Zones analysis={analysis} missing={missing} />
    </div>
    {sessions}{notes}{nothing}
    <StravaUpload key={a.date} activity={a} apiBase={apiBase} />
  </article>;
}
