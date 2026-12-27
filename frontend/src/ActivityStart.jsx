import React, { useState } from 'react';

// datetime-local uses wall time. Derive the offset at the activity date, including summer time.
function wallTime(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}

export default function ActivityStart({ activity, onSave, onClose }) {
  const [value, setValue] = useState(() => wallTime(new Date(activity.date)));
  const [error, setError] = useState('');
  const [repair, setRepair] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const date = new Date(value);
    const local = value.length === 16 ? value + ':00' : value;
    if (!Number.isFinite(date.getTime()) || wallTime(date) !== local) {
      setError('Diese Uhrzeit gibt es in deiner Zeitzone nicht.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave(activity.id, activity.date.endsWith('Z') ? date.toISOString() : local, repair);
      onClose();
    } catch (e) {
      setError(e.message || 'Die Startzeit konnte nicht gespeichert werden.');
      setBusy(false);
    }
  }
  return <form className="activity-card activity-start" onSubmit={submit}
    onKeyDown={e => { if (e.key === 'Escape' && !busy) onClose(); }}>
    <label>Startzeit ({Intl.DateTimeFormat().resolvedOptions().timeZone})
      <input type="datetime-local" autoFocus required step="1" value={value} disabled={busy}
        onChange={event => setValue(event.target.value)} />
    </label>
    {activity.canRepairClockJump && <label className="activity-clock-jump">
      <input type="checkbox" checked={repair} disabled={busy} onChange={event => setRepair(event.target.checked)} />
      Uhrsprung während der Aufnahme entfernen. Der letzte Messpunkt wird auf das Ende der aufgezeichneten Gesamtzeit gesetzt.
    </label>}
    <p>Runden und Messpunkte verschieben sich mit. Die Originaldatei bleibt unverändert.</p>
    {error && <p role="alert" className="activity-delete-error">{error}</p>}
    <div className="activity-confirm-actions">
      <button type="button" disabled={busy} onClick={onClose}>Abbrechen</button>
      <button type="submit" disabled={busy}>{busy ? 'Speichert…' : 'Startzeit speichern'}</button>
    </div>
  </form>;
}
