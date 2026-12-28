import React, { useEffect, useRef, useState } from 'react';
import { request } from './request';
import './Scale.css';

const setup = 'bash sanitas-bridge/install-mac.sh';
const message = {
  off: 'Bluetooth ist am Mac ausgeschaltet.',
  permission: 'Erlaube „Plēnum Waage“ am Mac unter Systemeinstellungen → Datenschutz & Sicherheit → Bluetooth.',
  connecting: 'Verbindung läuft. Bestätige eine eventuelle Bluetooth-Kopplung am Mac.',
  pin: 'Lies den vierstelligen Code auf dem Waagendisplay ab.',
  denied: 'Die Waage hat den Code abgelehnt. Prüfe deinen Speicherplatz und gib den angezeigten Code erneut ein.',
  ready: 'Verbunden. Die Waage hat deinen Speicherplatz bestätigt.',
  error: 'Die Bluetooth-Verbindung ist fehlgeschlagen. Der Mac versucht es automatisch erneut.',
  invalid: 'Eine Messung war unvollständig oder ungültig. Prüfe Uhrzeit und Speicherplatz der Waage.',
};

const radioIssue = {
  connect: 'Der Verbindungsaufbau ist fehlgeschlagen. Der Mac sucht weiter.',
  setup: 'Die Waage war erreichbar, die Einrichtung der Übertragung ist fehlgeschlagen. Der Mac versucht es erneut.',
  request: 'Die Waage hat die Messanforderung nicht angenommen.',
  slot: 'Die letzte Messung gehörte nicht zum verknüpften Speicherplatz.',
  invalid: message.invalid,
};

function connection(data) {
  if (!data.installed) return 'Mac-Dienst einrichten';
  if (!data.online) return 'Mac-Dienst offline';
  const radio = data.radio;
  if (['scanning', 'ready'].includes(data.state) && radioIssue[radio?.issue]) return radioIssue[radio.issue];
  if (message[data.state]) return message[data.state];
  if (data.device && data.state === 'scanning' && radio?.scans) {
    const lastContact = Math.max(Date.parse(radio.seenAt) || 0, Date.parse(radio.connectedAt) || 0);
    if (Date.parse(radio.otherAt) > Math.max(lastContact, Date.now() - 180000)) {
      return 'Der Mac hat eine SBF 72 mit anderer Gerätekennung erkannt. Er sucht weiter nach deiner Waage.';
    }
    if (!lastContact) return 'Der Mac sucht nach deiner SBF 72. Seit dem Start der Suche hat er noch kein Signal von ihr empfangen.';
    if (radio.connectedAt && (!radio.receivedAt || radio.connectedAt > radio.receivedAt)) {
      return 'Bei der letzten Verbindung kam kein Gewicht an. Der Mac sucht weiter nach deiner Waage.';
    }
    return 'Der Mac sucht automatisch nach deiner Waage.';
  }
  if (data.verified) return 'Automatische Übernahme aktiv. Der Mac wartet auf die nächste Messung.';
  if (data.device) return 'Wecke die Waage durch kurzes Antippen.';
  if (data.searching && data.state === 'idle') return 'Die Suche startet. Erlaube „Plēnum Waage“ bei der ersten Anfrage Bluetooth am Mac.';
  if (data.searching) return data.devices.length ? 'Waage gefunden' : 'Suche läuft. Tippe die Waage kurz an.';
  return 'Mac-Dienst bereit';
}

const number = (value, digits = 1) => value.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const when = at => new Date(at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const fields = [['fat', 'Körperfett', ' %'], ['water', 'Wasser', ' %'], ['muscle', 'Muskeln', ' %'], ['bmi', 'BMI', ''], ['bmr', 'Grundumsatz', ' kcal']];

function RadioDetails({ radio }) {
  if (!radio) return null;
  const events = [['seenAt', 'Signal'], ['connectedAt', 'Verbindung'], ['receivedAt', 'Gewicht empfangen']]
    .filter(([key]) => radio[key]);
  if (!events.length) return null;
  return <dl className="scale-radio" aria-label="Letzter Bluetooth-Kontakt">
    {events.map(([key, title]) => <div key={key}>
      <dt>{title}</dt>
      <dd><time dateTime={radio[key]}>{new Date(radio[key]).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'medium' })}</time></dd>
    </div>)}
  </dl>;
}

function History({ rows }) {
  if (!rows.length) return <p>Noch keine Messungen gespeichert.</p>;
  const [last, ...older] = rows;
  return <section aria-label="Messverlauf" className="scale-history">
    <div className="scale-latest">
      <div><h3>Letzte Messung</h3><time dateTime={last.at}>{when(last.at)}</time></div>
      <strong>{number(last.weight)} <small>kg</small></strong>
    </div>
    <dl>{fields.map(([key, title, unit]) => last[key] != null && <div key={key}>
      <dt>{title}</dt><dd>{number(last[key], key === 'bmr' ? 0 : 1)}{unit}</dd>
    </div>)}</dl>
    {!!older.length && <details>
      <summary>Frühere Messungen ({older.length})</summary>
      <ul>{older.map(row => <li key={row.at}>
        <time dateTime={row.at}>{when(row.at)}</time>
        <span>{row.fat != null && <small>{number(row.fat)} % Fett</small>} <b>{number(row.weight)} kg</b></span>
      </li>)}</ul>
    </details>}
  </section>;
}

export default function Scale({ apiBase }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState('');
  const [slot, setSlot] = useState('');
  const [pin, setPin] = useState('');
  const [update, setUpdate] = useState(true);
  const version = useRef(0);

  useEffect(() => {
    let active = true;
    let timer;
    async function poll() {
      const current = version.current;
      let delay = 4000;
      try {
        const status = await request(apiBase, '/api/scale');
        if (active && current === version.current) {
          setData(status);
          setOffline('');
          if (status.searching || (status.device && !status.verified)) delay = 1500;
        }
      } catch (e) { if (active) setOffline(e.message); }
      if (active) timer = setTimeout(poll, delay);
    }
    poll();
    return () => { active = false; clearTimeout(timer); };
  }, [apiBase]);

  async function change(method, body, path = '') {
    version.current++;
    setBusy(true);
    setError('');
    try {
      const result = await request(apiBase, '/api/scale' + path, method, body);
      setData(result);
      setOffline('');
      if (method === 'DELETE') setSlot('');
    } catch (e) { setError(e.message); }
    finally { version.current++; setPin(''); setBusy(false); }
  }

  return <div className="batch-content scale">
    {(error || offline) && <p role="alert" className="batch-error">{error || offline}</p>}
    {!data && !offline && <p>Verbindung wird geprüft …</p>}
    {data && <>
      <History rows={data.measurements} />
      <section aria-label="Verbindung" className="scale-connection">
        <h3>{data.device ? 'Speicherplatz U:' + data.slot : 'Verbindung zum Mac'}</h3>
        <p role="status">{connection(data)}</p>
        {data.device && <RadioDetails radio={data.radio} />}
        {!data.online && <p>{data.installed && 'Prüfe, ob der Mac wach und dein Benutzer angemeldet ist. '}
          Im Projektordner auf dem Mac kannst du den Dienst installieren oder neu starten.<code>{setup}</code></p>}
        {data.online && !data.device && <>
          <p>Richte deinen Speicherplatz einmal in Sanitas HealthCoach ein. Merke dir die Nummer auf dem Display und schließe die App danach vollständig.</p>
          {!data.searching && <button className="batch-primary" type="button" disabled={busy}
            onClick={() => change('POST', {}, '/search')}>Waage suchen</button>}
          {data.searching && !!data.devices.length && <>
            <label>Mein Speicherplatz <select value={slot} onChange={event => setSlot(event.target.value)} disabled={busy}>
              <option value="">Bitte wählen</option>
              {Array.from({ length: 8 }, (_, i) => <option key={i} value={i + 1}>U:{i + 1}</option>)}
            </select></label>
            <label><input type="checkbox" checked={update} disabled={busy} onChange={event => setUpdate(event.target.checked)} />
              Neue Messungen als Profilgewicht übernehmen</label>
            {data.devices.map(device => <button key={device} type="button" className="batch-primary" disabled={busy || !slot}
              onClick={() => change('POST', { device, slot: Number(slot), updateProfile: update })}>
              SBF 72 · {device.slice(-6)} verbinden</button>)}
          </>}
        </>}
        {data.device && <>
          {data.online && data.needsPin && <form onSubmit={event => { event.preventDefault(); change('PUT', { pin }); }}>
            <label>Code der Waage <input type="password" inputMode="numeric" pattern="[0-9]{4}" required maxLength={4} autoComplete="off"
              value={pin} onChange={event => setPin(event.target.value)} disabled={busy} /></label>
            <button type="submit" className="batch-primary" disabled={busy || !/^[0-9]{4}$/.test(pin)}>Code bestätigen</button>
          </form>}
          {data.verified && <label><input type="checkbox" checked={data.updateProfile} disabled={busy}
            onChange={event => change('PUT', { updateProfile: event.target.checked })} />
            Neue Messungen als Profilgewicht übernehmen</label>}
          <div className="scale-actions">
            <button type="button" disabled={busy} onClick={() => change('DELETE')}>Waage trennen</button>
            <small>Gespeicherte Messungen bleiben erhalten.</small>
          </div>
        </>}
      </section>
    </>}
  </div>;
}
