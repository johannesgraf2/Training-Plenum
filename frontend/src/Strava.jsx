import React, { useEffect, useRef, useState } from 'react';
import { request } from './request';
import './Strava.css';

export function StravaConnection({ apiBase }) {
  const [account, setAccount] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () => request(apiBase, '/api/strava').then(data => {
      if (active) { setAccount(data); setError(''); }
    }, e => { if (active) setError(e.message); });
    load();
    window.addEventListener('focus', load);
    return () => { active = false; window.removeEventListener('focus', load); };
  }, [apiBase]);
  async function disconnect() {
    setBusy(true);
    try {
      await request(apiBase, '/api/strava', 'DELETE');
      setAccount({ ...account, connected: false });
      setError('');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <div className="batch-content strava">
    {error && <p role="alert">{error}</p>}
    {!account && !error && <p>Verbindung wird geprüft…</p>}
    {account && (account.connected ? <>
      <p>Verbunden mit Strava-Konto {account.athleteId}. Öffne eine Aktivität und wähle „Zu Strava hochladen“.</p>
      <button type="button" disabled={busy} onClick={disconnect}>Strava trennen</button>
    </> : account.connectUrl ? <>
      <p>Erlaube das Lesen auch privater Aktivitäten für die Duplikatprüfung und das Hochladen einzelner Aufzeichnungen.</p>
      <a href={account.connectUrl} target="_blank" rel="noreferrer">Mit Strava verbinden ↗</a>
    </> : <p>Hinterlege die Client-ID und das Client-Secret deiner Strava-App am Server. Die Einrichtung steht im Abschnitt „Strava“ der README.</p>)}
  </div>;
}

export function StravaUpload({ activity, apiBase }) {
  const [result, setResult] = useState({});
  const [busy, setBusy] = useState(false);
  const [checks, setChecks] = useState(0);
  const pending = useRef(false);
  const path = '/api/strava/activities/' + activity.id;
  const failed = e => setResult({ error: e.message, activityId: e.data?.activityId, retry: e.data?.retry });
  useEffect(() => {
    if (!result.pending || checks >= 15) return undefined;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const status = await request(apiBase, path);
        if (active) { setResult(status); setChecks(count => count + 1); }
      } catch (e) { if (active) failed(e); }
    }, 2000);
    return () => { active = false; clearTimeout(timer); };
  }, [apiBase, path, result.pending, checks]);
  if (!activity.originalFileUrl || !['.fit', '.fit.gz', '.tcx', '.gpx'].includes(activity.source)) return null;
  async function upload() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      setResult(await request(apiBase, path, 'POST', { retry: !!result.retry }));
      setChecks(0);
    } catch (e) { failed(e); }
    finally { pending.current = false; setBusy(false); }
  }
  return <section className="activity-card strava" aria-label="Strava">
    <h2>Strava</h2>
    <div aria-live="polite">
      {result.error && <p role="alert">{result.error}</p>}
      {result.activityId && <>
        {!result.error && <p>{result.alreadyUploaded ? 'Schon hochgeladen.' : 'Upload abgeschlossen.'}</p>}
        <a href={`https://www.strava.com/activities/${result.activityId}`} target="_blank" rel="noreferrer">Auf Strava ansehen ↗</a>
      </>}
      {result.pending && <p>Strava verarbeitet die Datei…</p>}
    </div>
    {result.pending && checks >= 15 && <button type="button" onClick={() => setChecks(0)}>Status prüfen</button>}
    {!result.activityId && !result.pending && <>
      <p>Start am {new Date(activity.date).toLocaleString('de-DE')}. Nach der Duplikatprüfung wird die Datei mit Strecke und Messwerten gesendet.</p>
      <p>Wer die Aktivität sehen kann, hängt von deinen <a href="https://www.strava.com/settings/privacy" target="_blank" rel="noreferrer">Privatsphäre-Einstellungen bei Strava</a> ab.</p>
      {activity.canRepairClockJump ? <p>Bitte zuerst den Uhrsprung unter „Startzeit ändern“ prüfen.</p> :
        <button type="button" disabled={busy} onClick={upload}>{busy ? 'Wird geprüft und gesendet…' :
          result.retry ? 'Auf Strava geprüft, erneut senden' : 'Zu Strava hochladen'}</button>}
      <p>Konto unter „Import und Export → Strava“ verbinden oder trennen.</p>
    </>}
  </section>;
}
