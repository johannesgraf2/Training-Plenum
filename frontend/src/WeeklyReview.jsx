import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ClaudePrompt } from './ClaudePrompt';
import { WeekReview } from './CoachPlan';
import './WeeklyReview.css';

const STATUS = { matched: 'Passende Aufzeichnung', completed: 'Erledigt', missed: 'Ausgelassen', replaced: 'Ersetzt',
  ambiguous: 'Zuordnung offen', unrecorded: 'Keine Aufzeichnung', upcoming: 'Geplant', removed: 'Aus Plan entfernt' };
const RESULT = { in: 'Im Ziel', below: 'Darunter', above: 'Darüber', unknown: 'Offen' };
const UNIT = { heart_rate: 'bpm', power: 'W', speed: 'km/h', cadence: 'U/min', pace: 'min/km' };
const day = date => new Date(date + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
const number = n => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
const minutes = n => n == null ? '—' : number(n) + ' min';
const clock = seconds => Math.floor(Math.round(seconds) / 60) + ':' + String(Math.round(seconds) % 60).padStart(2, '0');
const metric = (n, kind) => n == null ? '—' : kind === 'pace' ? clock(n) : number(n);
const target = t => UNIT[t.type] ? metric(t.low, t.type) + '–' + metric(t.high, t.type) + ' ' + UNIT[t.type] : 'Frei';

function actual(row) {
  if (row.actual != null) return metric(row.actual, row.target.type);
  if (row.target.type !== 'none') return '—';
  if (row.power != null) return number(row.power) + ' W';
  return row.pace != null ? clock(row.pace) + ' min/km' : '—';
}

function Execution({ data }) {
  if (!data) return null;
  return <div className="review-execution">
    {data.planned > 0 && <p><strong>{data.inTarget} von {data.assessed} bewertbaren Intervallen im Ziel</strong> · {data.planned} geplant
      {data.method === 'laps' && ' · FIT-Runden'}
      {!!data.shortened && <> · {data.shortened} verkürzt</>}
      {data.firstToLastPct != null && <> · Messwert im letzten gegenüber dem ersten Intervall {number(data.firstToLastPct)} %</>}
      {data.firstToLastHr != null && <> · Pulsänderung {number(data.firstToLastHr)} bpm</>}</p>}
    {data.reason && <p className="coach-muted">{data.reason}</p>}
    {!!data.intervals.length && <div className="review-scroll"><table className="coach-table"><thead><tr>
      <th>Nr.</th><th>Vorgabe</th><th>Dauer</th><th>Ziel</th><th>Ø Ist</th><th>Ø Puls</th><th>Zeit im Ziel</th><th>Abdeckung</th><th>Ø im Ziel</th>
    </tr></thead><tbody>{data.intervals.map(row => <tr key={row.number}>
      <td>{row.number}</td><td>{row.duration.type === 'time' ? clock(row.duration.value) : row.duration.type === 'distance' ? row.duration.value + ' m' : 'Offen'}</td>
      <td>{row.actualSeconds != null ? clock(row.actualSeconds) : '—'}{row.shortened && ' · verkürzt'}</td>
      <td>{target(row.target)}</td><td>{actual(row)}</td><td>{metric(row.hrAvg)}</td>
      <td>{row.inZonePct != null ? row.inZonePct + ' %' : '—'}</td>
      <td>{row.coveragePct != null ? row.coveragePct + ' %' : '—'}</td>
      <td><span className={'coach-badge ' + (row.result === 'in' ? 'athlete' : '')}>{RESULT[row.result]}</span></td>
    </tr>)}</tbody></table></div>}
  </div>;
}

function Feedback({ session, activities, save }) {
  const [status, setStatus] = useState(session.feedback.status || (session.status === 'missed' ? 'missed' : 'completed'));
  const [activityId, setActivity] = useState(session.activityId || '');
  const [effort, setEffort] = useState(session.feedback.effort || '');
  const [note, setNote] = useState(session.feedback.note || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setSaving(true); setError('');
    try {
      await save({ workoutId: session.id, status, activityId: ['completed', 'replaced'].includes(status) && activityId ? activityId : null,
        effort: effort ? Number(effort) : null, note: note.trim() });
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  }
  return <details className="review-edit"><summary>Zuordnung und Feedback</summary>
    <form onSubmit={submit} className="review-grid">
      <label className="coach-field">Ergebnis<select value={status} onChange={e => setStatus(e.target.value)}>
        <option value="completed">Erledigt</option><option value="missed">Ausgelassen</option>
        <option value="replaced">Ersetzt</option><option value="auto">Automatisch zuordnen und Feedback löschen</option>
      </select></label>
      {['completed', 'replaced'].includes(status) && <label className="coach-field">Aufzeichnung<select value={activityId} onChange={e => setActivity(e.target.value)}>
        <option value="">Ohne Aufzeichnung</option>
        {activities.map(a => <option key={a.id} value={a.id} disabled={status === 'completed' && a.sport !== session.sport}>
          {day(a.date)} · {a.title || a.sport} · {minutes(a.minutes)}{a.assigned && a.id !== session.activityId ? ' · zugeordnet' : ''}
        </option>)}
      </select></label>}
      {status !== 'auto' && <><label className="coach-field">Anstrengung (1–10)<input type="number" min="1" max="10" value={effort} onChange={e => setEffort(e.target.value)} /></label>
        <label className="coach-field">Notiz<input maxLength={400} value={note} onChange={e => setNote(e.target.value)} /></label></>}
      <div><button type="submit" disabled={saving}>Feedback speichern</button></div>
      {error && <span role="alert">{error}</span>}
    </form>
  </details>;
}

const TOPICS = ['Erkenntnis', 'Stärke', 'Schwäche', 'Belastungsreaktion'];

export function Notebook({ request, onDirty }) {
  const editor = useRef(null);
  const [memory, setMemory] = useState(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const syncMemory = useCallback(async body => {
    setBusy(true); setError(''); setSaved(false);
    try {
      const result = await request('/api/coach/memory', body ? 'PUT' : 'GET', body);
      setMemory(result); setDraft(result.markdown); setSaved(!!body);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }, [request]);
  useEffect(() => { syncMemory(); }, [syncMemory]);
  const dirty = !!memory && draft !== memory.markdown;
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);
  function add(topic) {
    setDraft(text => text.trimEnd() + '\n- [' + topic + '] ');
    setSaved(false);
    editor.current.focus();
  }
  return <section className="coach-card review-memory">
    <h2>Coach-Gedächtnis</h2>
    <p>Hier sammelt Claude Erkenntnisse mit Beleg und Kalenderwoche. Du kannst sie jederzeit korrigieren oder entfernen.
      Die Datei <code>{memory?.file || 'coach-memory.md'}</code> liegt bei deinen Trainingsdaten und ist über MCP lesbar.</p>
    {memory && <div className="coach-actions memory-topics"><strong>Eintrag ergänzen</strong>
      {TOPICS.map(topic => <button key={topic} disabled={busy} onClick={() => add(topic)}>+ {topic}</button>)}
    </div>}
    {memory && <textarea ref={editor} aria-label="Gedächtnis als Markdown" spellCheck="false" rows="14" maxLength={56000}
      disabled={busy} value={draft} onChange={e => { setDraft(e.target.value); setSaved(false); }} />}
    {error && <p role="alert">{error}</p>}
    <div className="coach-actions">
      <button type="button" className="coach-primary" disabled={busy || !dirty} onClick={() => syncMemory({ markdown: draft, revision: memory.revision })}>Gedächtnis speichern</button>
      <button type="button" disabled={busy} onClick={() => syncMemory()}>{dirty ? 'Entwurf verwerfen und neu laden' : 'Neu laden'}</button>
      {saved && <span role="status">Lokal gespeichert</span>}
    </div>
  </section>;
}

const WEEKLY_TASK = 'Erstelle eine wiederkehrende Aufgabe für Sonntag um 20 Uhr (Europe/Berlin). ' +
  'Rufe in Training Plēnum über MCP get_weekly_review auf. Überspringe die Woche bei einem aktuellen Bericht. ' +
  'Lies get_training_plan, get_training_progress und get_coach_memory. Vergleiche ursprünglichen Plan, Änderungen und tatsächliches Training. ' +
  'Lass unsichere Zuordnungen offen. Prüfe jede Schlüsseleinheit, besonders VO₂max und Schwelle, nach Wiederholungen, Dauer, Zielbereich, Verlauf und Datenqualität. ' +
  'Bewerte für das nächste Event mit raceAssessment den Stand relativ zur Phase und zum Renntag, die belegte Lücke und einen messbaren nächsten Test. Bei fehlenden Daten bleibt der Stand offen. ' +
  'Begründe die Strategie für nächste Woche und nächsten Block. Speichere Bericht und belegte Erkenntnisse mit Kategorie nur in Plēnum über save_weekly_review. ' +
  'Prüfe für jeden Block Rhythmus, Erholung, Wochenstunden, Schwerpunkt und Intervallformen. Nutze für Einheiten propose_plan_change und für die Periodisierung get_training_phases und propose_phase_change. ' +
  'Bestätige nichts und ändere den Kalender nicht.';

export default function WeeklyReview({ request, apiBase, week, plan, onWeek, onChanged, onOverview, onSettings, connected }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [watch, setWatch] = useState(false);
  const changed = useRef(onChanged);
  changed.current = onChanged;
  const reload = () => setRefresh(n => n + 1);
  useEffect(() => {
    let active = true;
    const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    request('/api/coach/weekly-review?timezone=' + tz + (week ? '&week=' + encodeURIComponent(week) : ''))
      .then(review => {
        if (!active) return;
        setError(''); setData(review);
        if (watch && review.report && !review.stale && review.revision !== watch) {
          setWatch(false); changed.current();
        }
      }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [week, refresh, request, watch]);
  useEffect(() => {
    window.addEventListener('focus', reload);
    const timer = watch && setInterval(reload, 10000);
    const stop = watch && setTimeout(() => setWatch(false), 30 * 60 * 1000);
    return () => { window.removeEventListener('focus', reload); clearInterval(timer); clearTimeout(stop); };
  }, [watch]);
  function select(key) {
    setFeedback(false); setWatch(false); setError(''); setData(null); onWeek(key); reload();
  }
  async function save(item) {
    await request('/api/coach/session-feedback', 'PUT', { ...item, week: data.week });
    reload(); changed.current();
  }
  const report = data?.report;
  const strategy = report?.strategy;
  const worked = plan?.weeks?.[data?.week];
  const extra = data?.activities.filter(a => !a.assigned) || [];
  const count = key => data.counts[key] || 0;
  return <div className="weekly-review">
    <details className="coach-card review-task">
      <summary>Wochenaufgabe in Claude einrichten</summary>
      <p>Vorschlag für eine wiederkehrende Aufgabe am Sonntag um 20 Uhr (Europe/Berlin).
        Kopiere den Auftrag in Claude und prüfe dort Zeitplan und Connector. Plēnum kann den Aufgabenstatus nicht abfragen.</p>
      {connected ? <ClaudePrompt prompt={WEEKLY_TASK} /> : <button onClick={onSettings}>Claude verbinden</button>}
    </details>
      {error && <div role="alert" className="coach-message error">{error}<button onClick={reload}>Erneut versuchen</button></div>}
      {!data && !error && <p role="status">Trainings werden ausgewertet …</p>}
      {data && <>
        <section className="coach-card">
          <div className="review-heading">
            <div><span className="coach-eyebrow">{day(data.start)} – {day(data.end)}</span><h2>{data.week}{data.partial ? ' · Zwischenstand' : ''}</h2></div>
            <div className="coach-actions">
              <button type="button" disabled={!data.previous} onClick={() => select(data.previous)}>← Vorige</button>
              <button type="button" disabled={!data.next} onClick={() => select(data.next)}>Nächste →</button>
              <button type="button" onClick={() => { reload(); changed.current(); }}>Aktualisieren</button>
            </div>
          </div>
          {data.focus && <p>{data.focus}</p>}
          <div className="coach-stats">
            <div><small>Ursprünglicher Plan</small><strong>{minutes(data.originalMinutes)}</strong></div>
            <div><small>Aktueller Plan</small><strong>{minutes(data.plannedMinutes)}</strong></div>
            <div><small>Aufgezeichnet</small><strong>{minutes(data.recordedMinutes)}</strong></div>
            <div><small>Schlüsseleinheiten</small><strong>{data.sessions.filter(s => s.keyType).length}</strong></div>
          </div>
          <p>{count('completed')} bestätigt · {count('matched')} automatisch zugeordnet · {count('missed')} ausgelassen · {count('replaced')} ersetzt · {count('unrecorded') + count('ambiguous')} offen</p>
          {worked && <button type="button" onClick={() => setFeedback(!feedback)}>{data.athleteReview ? 'Wochenfeedback bearbeiten' : 'Mein Wochenfeedback'}</button>}
        </section>
        {feedback && worked && <WeekReview key={data.week} apiBase={apiBase} week={{ week: data.week, plan: worked, number: data.week.slice(-2), state: data.partial ? 'current' : 'past' }}
          completedHours={data.recordedMinutes == null ? null : data.recordedMinutes / 60} onClose={() => setFeedback(false)}
          onSaved={() => { setFeedback(false); reload(); changed.current(); }} />}
        <section className="coach-card">
          <div className="review-heading"><h2>Wochenfazit & Strategie</h2>
            <span className={'coach-badge ' + (report && !data.stale ? 'athlete' : '')}>{data.stale ? 'Daten geändert' : report ? 'Gespeichert' : 'Offen'}</span>
          </div>
          {data.stale && <p role="alert">Seit dem Bericht haben sich Trainingsdaten geändert. Lass Claude die Woche neu bewerten.</p>}
          {report && <>
            <p>{report.summary}</p><p><strong>Zielerreichung</strong> · {strategy.goalAssessment}</p>
            {report.raceAssessment && <div className="coach-strategy">
              <strong>{report.raceGoal?.title} · {report.raceAssessment.status}</strong>
              <p>{report.raceAssessment.gap}</p><p>Nächster Test · {report.raceAssessment.nextTest}</p>
            </div>}
            <div className="review-grid"><div><h3>Nächste Woche · {strategy.direction}</h3><p>{strategy.nextWeek}</p></div>
              <div><h3>Nächster Block</h3><p>{strategy.nextBlock}</p></div></div>
            {plan?.frame?.status === 'active' && <button onClick={onOverview}>Zur Übersicht und Planfreigabe</button>}
          </>}
          {data.partial ? <p>Ab Sonntag kannst du den Wochenbericht abschließen. Du kannst schon jetzt Einheiten zuordnen.</p>
            : !connected ? <p>Wähle unter „Claude & Fernzugriff“ die Berechtigung „Coaching“. <button onClick={onSettings}>Claude verbinden</button></p>
            : <details className="review-start" open={!report || data.stale}><summary>{report ? 'Review wiederholen' : 'Review in Claude starten'}</summary>
              <p>Prüfe zuerst die offenen Einheiten. Schicke dann den Auftrag in Claude mit aktiviertem Training-Plēnum-Connector ab. Kalenderänderungen gibst du separat frei.</p>
              <ClaudePrompt prompt={data.prompt} onStart={() => setWatch(data.revision)} />
              {watch && <p role="status">Automatische Aktualisierung aktiv. <button onClick={() => setWatch(false)}>Aktualisierung pausieren</button></p>}
            </details>}
        </section>
        <section className="coach-card">
          <h2>Einheiten im Detail</h2>
          {!data.sessions.length && <p>In dieser Woche sind keine Einheiten geplant.</p>}
          {data.sessions.map(s => {
            const assessment = report?.keySessions.find(k => k.workoutId === s.id)?.assessment;
            const activity = data.activities.find(a => a.id === s.activityId);
            return <article className="review-session" key={s.id}>
              <div className="review-heading"><div>{s.keyType && <span className="coach-badge recommendation">{s.keyType}</span>}
                <h3>{day(s.date)} · {s.name}</h3></div><span className="coach-badge">{STATUS[s.status]}</span></div>
              <p>{s.originalDate && (s.date !== s.originalDate || s.minutes !== s.originalMinutes || s.originalName !== s.name || s.removed) && <>Ursprünglich {s.originalName !== s.name && s.originalName} {day(s.originalDate)} · {minutes(s.originalMinutes)} · </>}
                {s.removed ? 'Entfernt' : 'Soll ' + minutes(s.minutes)} · Ist {minutes(s.actualMinutes)} {activity && <>· {activity.title || activity.sport} {activity.date !== s.date && day(activity.date)}</>}</p>
              <Execution data={s.execution} />
              {assessment && <p className="review-note"><strong>Claude</strong> · {assessment}</p>}
              {(s.feedback.effort || s.feedback.note) && <p>Mein Feedback · {s.feedback.effort && s.feedback.effort + '/10 '}{s.feedback.note}</p>}
              {s.date <= data.today && <Feedback key={JSON.stringify([s.feedback, s.activityId, s.status])} session={s} activities={data.activities} save={save} />}
            </article>;
          })}
          {!!extra.length && <><h3>Ohne Zuordnung</h3>{extra.map(a => <p key={a.id}>{day(a.date)} · {a.title || a.sport} · {minutes(a.minutes)}</p>)}</>}
        </section>
        {data.history.length > 0 && <div className="coach-actions"><strong>Gespeicherte Berichte</strong>
          {data.history.map(key => <button key={key} disabled={key === data.week} onClick={() => select(key)}>{key}</button>)}</div>}
      </>}
  </div>;
}
