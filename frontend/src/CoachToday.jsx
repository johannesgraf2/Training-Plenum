import React, { useCallback, useEffect, useState } from 'react';
import { sportLabels } from './sports';
import { Icon } from './icons';
import './CoachToday.css';

// Morning check-in, the daily traffic light and where the day sits in the season.
// The traffic light comes from fixed rules on the server (backend/coach_wellness.py), not from the AI.

export const SCALES = [
  ['wellbeing', 'Wohlbefinden', ['sehr schlecht', 'schlecht', 'ok', 'gut', 'ausgezeichnet']],
  ['recovery', 'Erholung', ['erschöpft', 'müde', 'normal', 'erholt', 'frisch']],
  ['stress', 'Stress', ['entspannt', 'eher ruhig', 'mittel', 'hoch', 'sehr gestresst']],
  ['soreness', 'Muskelkater', ['keiner', 'leicht', 'mittel', 'stark', 'extrem']],
  ['mood', 'Stimmung', ['negativ', 'gedrückt', 'neutral', 'gut', 'euphorisch']],
  ['nutrition', 'Ernährung gestern', ['zu wenig', 'etwas wenig', 'passend', 'etwas viel', 'zu viel']],
];
export const ALCOHOL = ['nein', '1–2 Getränke', 'mehr'];
const REGIONS = [['foot', 'Fuß'], ['ankle', 'Knöchel'], ['shin', 'Schienbein'], ['calf', 'Wade'], ['knee', 'Knie'], ['thigh', 'Oberschenkel'],
  ['hip', 'Hüfte'], ['back', 'Rücken'], ['shoulder', 'Schulter'], ['arm', 'Ellbogen/Hand']];
const INJURY_FIELDS = [
  ['region', 'Wo?', REGIONS],
  ['side', 'Seite', [['left', 'links'], ['right', 'rechts'], ['both', 'beide']]],
  ['timing', 'Wann tut es weh?', [['during', 'während Belastung'], ['outside', 'außerhalb'], ['both', 'beides']]],
  ['onset', 'Beginn', [['immediate', 'sofort beim Start'], ['during', 'im Verlauf'], ['after', 'erst danach']]],
  ['impact', 'Auswirkung aufs Training', [['normal', 'normal trainieren'], ['adjust', 'anpassen'], ['pause', 'pausieren']]],
];
const TIMING = { during: 'während der Belastung', outside: 'außerhalb der Belastung', both: 'während und außerhalb der Belastung' };
const ONSET = { immediate: 'sofort beim Start', during: 'im Verlauf', after: 'erst danach' };
const TRENDS = [['better', 'besser'], ['same', 'gleich'], ['worse', 'schlechter']];
export const LEVELS = { green: 'Grün – alles im Plan', yellow: 'Gelb – etwas zurücknehmen', red: 'Rot – heute schonen' };
const SPORT_NOUNS = { run: 'Laufen', ride: 'Radfahren', swim: 'Schwimmen' };
const SESSION_SPORTS = { ...sportLabels, strength: 'Krafttraining' };

const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const tzQuery = () => `timezone=${encodeURIComponent(timezone())}`;
const hm = minutes => minutes == null ? '—' : minutes >= 60 ? `${Math.floor(minutes / 60)}:${String(Math.round(minutes % 60)).padStart(2, '0')} h` : `${Math.round(minutes)} min`;
const shortDate = date => new Date(`${date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });

async function send(apiBase, path, method, body) {
  const response = await fetch(`${apiBase}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Anfrage fehlgeschlagen (${response.status}).`);
  return data;
}

/** The view of one day: GET /api/coach/today. */
export function loadToday(apiBase = '') {
  return fetch(`${apiBase}/api/coach/today?${tzQuery()}`).then(response => {
    if (!response.ok) throw new Error(`Anfrage fehlgeschlagen (${response.status}).`);
    return response.json();
  });
}
export const healInjury = (apiBase, identity) => send(apiBase, `/api/coach/injuries/${encodeURIComponent(identity)}?${tzQuery()}`, 'PUT', { status: 'healed' });

// Closing skips today on this device. The permanent preference lives in the athlete profile.
const DISMISSED = 'trainingPlenum.checkInDismissed';
export const checkInDismissed = date => { try { return window.localStorage.getItem(DISMISSED) === date; } catch (_) { return false; } };
export const dismissCheckIn = date => { try { window.localStorage.setItem(DISMISSED, date); } catch (_) { /* private mode */ } };
// The check-in asks only after the onboarding (sports, goals, background); before it the onboarding comes first.
export const shouldAskCheckIn = today => !!today && today.onboarded !== false && !today.checkIn && today.dailyCheckIn !== false && !checkInDismissed(today.date);

export function ReadinessCard({ readiness, time, children }) {
  return <section className={`coach-card today-readiness ${readiness.level}`} aria-label="Tagesampel">
    <span className={`today-light ${readiness.level}`} aria-hidden="true" />
    <div>
      <h3>{LEVELS[readiness.level]}</h3><span className="coach-eyebrow">Tagesampel{time ? ` · ${time}` : ''} · aus Check-in, Beschwerden und WHOOP · feste Regeln, keine KI</span>
      {readiness.reasons.length > 0 ? <ul className="today-reasons">{readiness.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
        : <p className="coach-muted">Keine Warnsignale. Viel Spaß beim Training!</p>}
      {readiness.notes?.length > 0 && <p className="coach-muted">{readiness.notes.join(' ')}</p>}
      {children}
    </div>
  </section>;
}

export function TodaySessions({ sessions }) {
  if (!sessions?.length) return <p className="coach-muted">Heute ist nichts geplant.</p>;
  return <ul className="today-sessions">{sessions.map(session => <li key={session.id} className={`sport-${session.sport}`}>
    <span className="today-session-tag">{SESSION_SPORTS[session.sport] || session.sport}{session.hard ? <b> · hart</b> : ''}</span>
    <strong>{session.name}</strong>
    <small>{hm(session.durationMin)} · {session.source === 'coach' ? 'vom Coach' : 'eigenes Workout'}{session.locked ? ' · wird behalten' : ''}</small>
  </li>)}</ul>;
}

export function InjuryList({ injuries, busy, onHeal }) {
  if (!injuries?.length) return null;
  return <section className="coach-card" aria-label="Aktive Beschwerden"><h2>Aktive Beschwerden</h2>
    {injuries.map(injury => <div key={injury.id} className="today-injury">
      <div><h3>{injury.label} · {injury.pain}/10{injury.severe ? ' · schont' : ''}</h3>
        <p className="coach-muted">Seit {shortDate(injury.startDate)} · {TIMING[injury.timing]}, {ONSET[injury.onset]} · Verlauf {injury.history.map(h => h.pain).join(' → ')}
          {injury.affectedSports.length > 0 && <><br />{injury.severe ? 'Der Coach plant gerade kein' : 'Der Coach hält es locker beim'} {injury.affectedSports.map(sport => SPORT_NOUNS[sport]).join(' und ')}.</>}</p></div>
      {onHeal && <button type="button" disabled={busy} onClick={() => onHeal(injury)}>Ist ausgeheilt</button>}
    </div>)}
  </section>;
}

function Chips({ label, hint, options, value, onPick }) {
  return <fieldset className="checkin-question"><legend>{label}{hint && <span>{hint}</span>}</legend>
    <div className={`checkin-chips${options.length > 5 ? ' wrap' : ''}`}>{options.map(([key, text]) => <button key={key} type="button" className="checkin-chip" aria-pressed={value === key} onClick={() => onPick(key)}>{text}</button>)}</div>
  </fieldset>;
}

function PainSlider({ label, value, onChange }) {
  return <label className="checkin-question checkin-pain"><span>{label}<small>0 = keine, 10 = stärkste</small></span>
    <span className="checkin-range"><input type="range" min="0" max="10" value={value} aria-label={label} onChange={e => onChange(Number(e.target.value))} /><output>{value}/10</output></span>
  </label>;
}

const answersOf = checkIn => checkIn ? Object.fromEntries([...SCALES.map(([key]) => key), 'alcohol'].map(key => [key, checkIn[key]])) : {};

/** The morning check-in. Saves through POST /api/coach/check-ins and then shows the traffic light of the day. */
export function CheckInDialog({ apiBase = '', today, onClose, onSaved, onAdjust, onDailyCheckInChange }) {
  const own = injury => injury.startDate === today.date;
  const [answers, setAnswers] = useState(() => answersOf(today.checkIn));
  // Editing today's check-in starts without a new complaint; the one entered earlier is listed below.
  const [pain, setPain] = useState(today.checkIn ? false : null);
  const [injury, setInjury] = useState({ pain: 3 });
  const [updates, setUpdates] = useState(() => Object.fromEntries((today.injuries || []).map(item => [item.id, { pain: item.pain, trend: null, healed: false }])));
  const [notes, setNotes] = useState(today.checkIn?.notes || '');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const close = useCallback(() => {
    if (busy) return;
    if (!today.checkIn && !result) dismissCheckIn(today.date);
    onClose();
  }, [busy, today.checkIn, today.date, result, onClose]);
  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  const injuries = today.injuries || [];
  const missing = [...SCALES.map(([key]) => key), 'alcohol'].filter(key => answers[key] == null).length
    + injuries.filter(item => !own(item) && !updates[item.id].healed && !updates[item.id].trend).length
    + (pain == null ? 1 : 0)
    + (pain ? INJURY_FIELDS.filter(([key]) => injury[key] == null).length : 0);
  const set = (key, value) => setAnswers(current => ({ ...current, [key]: value }));
  const update = (identity, patch) => setUpdates(current => ({ ...current, [identity]: { ...current[identity], ...patch } }));

  async function disableAutoOpen() {
    const started = Object.keys(answers).length > 0 || pain !== null || notes.length > 0 || injuries.some(item => {
      const current = updates[item.id];
      return current.trend || current.healed || current.pain !== item.pain;
    });
    setBusy('disable'); setError('');
    try {
      await send(apiBase, '/api/athlete-profile', 'PUT', { preferences: { dailyCheckIn: false } });
      onDailyCheckInChange?.(false);
      if (!started) onClose();
    } catch {
      setError('Automatisches Öffnen konnte nicht deaktiviert werden. Bitte versuche es erneut.');
    } finally { setBusy(''); }
  }

  async function save() {
    setTried(true);
    if (missing) return;
    setBusy('save'); setError('');
    try {
      const view = await send(apiBase, `/api/coach/check-ins?${tzQuery()}`, 'POST', {
        date: today.date, ...answers, notes: notes.trim(), newInjury: pain ? injury : null,
        injuryUpdates: injuries.map(item => ({ id: item.id, pain: updates[item.id].healed ? 0 : updates[item.id].pain, trend: updates[item.id].trend, healed: updates[item.id].healed })),
      });
      setResult(view); onSaved?.(view);
    } catch (e) { setError(e.message); } finally { setBusy(''); }
  }

  const previous = today.previousCheckIn;
  const body = result ? <>
    <ReadinessCard readiness={result.readiness} />
    <section className="coach-card"><h2>Heute</h2><TodaySessions sessions={result.sessions} /></section>
    {result.readiness.level !== 'green' && (result.weekPlanned
      ? <p className="coach-muted">Der Coach kann deine Woche an den Check-in anpassen. Du siehst vorher, was sich ändert, und übernimmst nur, was passt.</p>
      : <p className="coach-muted">Für diese Woche hat der Coach keinen Plan. Halte geplante Einheiten heute locker.</p>)}
  </> : <>
    <div className="checkin-intro"><span className="coach-muted">Etwa 20 Sekunden. Tippe einfach an.</span>
      {previous && !today.checkIn && <button type="button" className="checkin-link" onClick={() => setAnswers(answersOf(previous))}>Wie am {shortDate(previous.date)}</button>}</div>
    {SCALES.map(([key, label, options]) => <Chips key={key} label={label} options={options.map((text, i) => [i + 1, text])} value={answers[key]} onPick={value => set(key, value)} />)}
    <Chips label="Alkohol gestern" options={ALCOHOL.map((text, i) => [i, text])} value={answers.alcohol} onPick={value => set('alcohol', value)} />
    {injuries.map(item => <div key={item.id} className="checkin-injury">
      <Chips label={item.label} hint={own(item) ? `heute eingetragen · ${item.pain}/10` : `seit ${shortDate(item.startDate)} · zuletzt ${item.pain}/10`}
        options={own(item) ? [] : TRENDS} value={updates[item.id].trend} onPick={value => update(item.id, { trend: value, healed: false })} />
      {!updates[item.id].healed && <PainSlider label="Schmerz heute" value={updates[item.id].pain} onChange={value => update(item.id, { pain: value })} />}
      <button type="button" className="checkin-chip checkin-healed" aria-pressed={updates[item.id].healed} onClick={() => update(item.id, { healed: !updates[item.id].healed })}>{updates[item.id].healed ? <><Icon name="haken" size={14} /> ausgeheilt</> : 'Ist ausgeheilt'}</button>
    </div>)}
    <Chips label={injuries.length ? 'Neue Schmerzen oder Verletzung?' : 'Schmerzen oder Verletzung?'} options={[[false, 'nein'], [true, 'ja']]} value={pain} onPick={setPain} />
    {pain && <div className="checkin-injury">
      {INJURY_FIELDS.map(([key, label, options]) => <Chips key={key} label={label} options={options} value={injury[key]} onPick={value => setInjury(current => ({ ...current, [key]: value }))} />)}
      <PainSlider label="Wie stark?" value={injury.pain} onChange={value => setInjury(current => ({ ...current, pain: value }))} />
    </div>}
    <label className="checkin-question checkin-notes"><span>Notiz (optional)</span><textarea maxLength={1000} value={notes} onChange={e => setNotes(e.target.value)} /></label>
  </>;

  return <div className="checkin-overlay" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="checkin-dialog" role="dialog" aria-modal="true" aria-label="Morgen-Check-in">
      <div className="checkin-head"><h2>{result ? 'Check-in gespeichert' : 'Morgen-Check-in'}</h2><button type="button" className="icon-knopf" aria-label="Schließen" disabled={!!busy} onClick={close}><Icon name="close" size={16} /></button></div>
      <div className="checkin-body" inert={busy ? '' : undefined}>{body}</div>
      <div className="checkin-foot">
        {error && <div role="alert" className="coach-message error">{error}</div>}
        {result ? <>
          <span />
          <div className="checkin-actions">{result.readiness.level !== 'green' && result.weekPlanned && onAdjust && <button type="button" className="coach-primary" onClick={() => onAdjust(result)}>Woche anpassen lassen</button>}
            <button type="button" className={result.readiness.level === 'green' || !result.weekPlanned || !onAdjust ? 'coach-primary' : ''} onClick={onClose}>{result.readiness.level === 'green' ? 'Los geht’s' : 'Wie geplant weiter'}</button></div>
        </> : <>
          {!today.checkIn && (today.dailyCheckIn === false
            ? <span className="coach-muted" role="status">Automatisches Öffnen ist aus.</span>
            : <button type="button" className="checkin-link" disabled={!!busy} onClick={disableAutoOpen}>
              {busy === 'disable' ? 'Wird deaktiviert …' : 'Nicht mehr automatisch öffnen'}
            </button>)}
          <div className="checkin-actions">
            {tried && missing > 0 && <span className="checkin-missing">Noch {missing} offen</span>}
            <button type="button" disabled={!!busy} onClick={close}>Später</button>
            <button type="button" className="coach-primary" disabled={!!busy} onClick={save}>{busy === 'save' ? 'Wird gespeichert …' : 'Fertig'}</button>
          </div>
        </>}
      </div>
    </div>
  </div>;
}

const ROWS = [...SCALES.slice(0, 5), ['nutrition', 'Ernährung', SCALES[5][2]]];

/** The check-ins of the last four weeks and the complaints in that time. */
export function CheckInHistory({ apiBase = '', version = 0 }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    fetch(`${apiBase}/api/coach/check-ins?${tzQuery()}`).then(response => response.ok ? response.json() : Promise.reject(new Error(`Anfrage fehlgeschlagen (${response.status}).`)))
      .then(value => { if (active) setData(value); }, e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [apiBase, version]);
  const checkIns = (data?.checkIns || []).filter(c => c.version === 2).reverse();
  return <>
    <section className="coach-card" aria-label="Check-in-Verlauf"><h2>Wie ging es dir?</h2><span className="coach-eyebrow">Morgen-Check-ins · letzte 4 Wochen</span>
      {error && <div role="alert" className="coach-message error">{error}</div>}
      {data && !checkIns.length && <p className="coach-muted">Noch keine Morgen-Check-ins in diesem Zeitraum.</p>}
      {checkIns.length > 0 && <div className="today-table-wrap"><table className="today-table">
        <thead><tr><th>Tag</th><th>Ampel</th>{ROWS.map(([key, label]) => <th key={key}>{label}</th>)}<th>Alkohol</th></tr></thead>
        <tbody>{checkIns.map(c => <tr key={c.date}><td>{shortDate(c.date)}</td>
          <td>{c.readiness ? <span className={`today-dot ${c.readiness.level}`} title={LEVELS[c.readiness.level]} aria-label={LEVELS[c.readiness.level]} /> : '—'}</td>
          {ROWS.map(([key, , options]) => <td key={key}>{options[c[key] - 1] || '—'}</td>)}<td>{ALCOHOL[c.alcohol] || '—'}</td></tr>)}</tbody>
      </table></div>}
    </section>
    {data?.injuries?.length > 0 && <section className="coach-card" aria-label="Beschwerden"><h2>Beschwerden der letzten 4 Wochen</h2>
      {data.injuries.map(injury => <p key={injury.id} className="today-injury-line"><strong>{injury.label}</strong> · {injury.status === 'healed' ? `ausgeheilt am ${shortDate(injury.endDate)}` : 'aktiv'} · Verlauf {injury.history.map(h => `${shortDate(h.date)} ${h.pain}`).join(' → ')}</p>)}
    </section>}
  </>;
}

/** Compact line for the start page: open check-in or the traffic light of the day. */
export function CheckInStrip({ today, onOpen, onOpenCoach, onStartOnboarding, compact = false }) {
  if (!today) return null;
  if (today.onboarded === false) return <div className="today-strip open"><span><strong>Erst dein Profil einrichten.</strong> Sportarten, Ziele und dein bisheriges Training; danach fragt der Coach jeden Morgen, wie es dir geht.</span>
    <button type="button" onClick={onStartOnboarding || onOpenCoach}>Jetzt einrichten</button></div>;
  if (!today.checkIn && today.dailyCheckIn === false) return <button type="button" className="home-link checkin-manual" onClick={onOpen}>
    <span>Morgen-Check-in<span className="checkin-verb"> starten</span></span><Icon name="arrow" size={14} /></button>;
  if (!today.checkIn) return <div className="today-strip open"><span><strong>Morgen-Check-in offen.</strong> Wie geht es dir heute?</span><button type="button" onClick={onOpen}>{compact ? 'Check-in' : 'Jetzt ausfüllen'}</button></div>;
  const level = today.readiness.level;
  return <div className={`today-strip ${level}`}><span className={`today-dot ${level}`} aria-hidden="true" /><span><strong>{LEVELS[level]}</strong>{today.readiness.reasons.length ? ` · ${today.readiness.reasons[0]}` : ''}</span>
    <button type="button" onClick={onOpen}>Check-in ändern</button></div>;
}
