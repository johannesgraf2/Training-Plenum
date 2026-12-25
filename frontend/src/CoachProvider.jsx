import React from 'react';

export default function CoachConnection({ provider, request, run, disabled, onRefresh }) {
  const { claude, configured } = provider;
  return <>
    <p>Claude holt deine Anfragen über den MCP-Server von Training Plēnum ab. Starte die Auswertung in Claude mit dem Auftrag aus der App.</p>
    <div className="coach-message">
      <strong>{configured ? 'Coaching freigegeben' : claude?.connected ? 'Claude hat nur Lesezugriff' : 'Noch kein Claude-Zugang'}</strong>
      {claude?.lastUsedAt && <span>Letzter Zugriff am {new Date(claude.lastUsedAt).toLocaleString('de-DE')}</span>}
    </div>
    {!configured && <p>Öffne „Claude & Fernzugriff“, verbinde Claude mit Training Plēnum und wähle „Coaching“. Prüfe danach hier den Status.</p>}
    <p className="coach-muted">Beim Wochenreview kann Claude Trainingsdaten und dein lokales Gedächtnis lesen. Die Datei kannst du im Wochenreview einsehen und bearbeiten.</p>
    <div className="coach-actions"><button type="button" disabled={disabled}
      onClick={() => run('Zugang wird geprüft …', async () => onRefresh(await request('/api/coach/connection')))}>Status aktualisieren</button></div>
  </>;
}
