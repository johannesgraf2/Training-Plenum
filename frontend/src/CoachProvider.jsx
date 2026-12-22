import React, { useState } from 'react';
import Select from './Select';
import { ClaudePrompt } from './ClaudeWait';

export const MODEL_PRESETS = ['gpt-6-astra', 'gpt-6.1-sol', 'gpt-6-sol', 'gpt-6-luna', 'gpt-5-mini', 'gpt-5', 'gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini'];
const REASONING_LEVELS = [['', 'Standard des Modells'], ['low', 'Niedrig'], ['medium', 'Mittel'], ['high', 'Hoch']];
// Rough costs per model from docs/coach-umsetzung.md: creating a plan, then a typical month.
const COSTS = {
  'gpt-6-astra': ['ca. 2 $', 'ca. 6–8 $'],
  'gpt-6.1-sol': ['ca. 0,40 $', 'ca. 1–1,50 $'],
  'gpt-6-luna': ['ca. 0,02 $', 'ca. 0,10 $'],
};

export function costEstimate(model) {
  const cost = COSTS[model];
  return cost ? `Grobe Kosten über deinen Zugang: Plan erstellen ${cost[0]}, danach ${cost[1]} im Monat (${model}).` : null;
}

function Field({ label, children, hint }) {
  return <label className="coach-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function KeyNotice({ provider }) {
  const { encryptionKeySource: source, encryptionKeyFile: file } = provider;
  if (!provider.encryptionConfigured) {
    const reason = source === 'invalid' ? `Die Schlüsseldatei ${file} enthält keinen gültigen Schlüssel. TrainHub überschreibt sie nicht, damit kein vorhandener Schlüssel verloren geht.`
      : source === 'unavailable' ? `TrainHub konnte die Schlüsseldatei ${file} nicht anlegen oder lesen.` : 'Dem Server fehlt der Schlüssel, mit dem API-Keys verschlüsselt werden.';
    return <div className="coach-message" role="note"><div><strong>API-Keys lassen sich gerade nicht speichern.</strong> {reason} Normalerweise legt TrainHub diesen Schlüssel beim ersten Start selbst an. Wie du das behebst, steht in AI-COACH.md unter „Einrichtung und erster Plan“.</div></div>;
  }
  return <p className="coach-muted coach-key-note">Dein API-Key wird verschlüsselt gespeichert. {source === 'environment' ? 'Den Schlüssel dafür liefert die Umgebungsvariable TRAINHUB_AI_ENCRYPTION_KEY.'
    : <>Der Schlüssel dafür liegt in <code>{file}</code>{source === 'created' ? ' und wurde beim letzten Start angelegt' : ''}. Sichere diese Datei getrennt von der Datenbank. Geht sie verloren, gibst du den API-Key einfach neu ein; deine Trainingsdaten brauchen sie nicht.</>}</p>;
}

export const testedText = result => result?.provider === 'claude' ? result.message : 'Verbindung zum Provider erfolgreich.';

// Claude answers over MCP with the athlete's own Claude access: no key and no model to choose here.
function ClaudeNotice({ claude }) {
  const used = claude?.lastUsedAt && new Date(claude.lastUsedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
  return <div className="claude-notice">
    <p>Claude übernimmt den Coach über die MCP-Verbindung zu Training Plēnum. Du brauchst keinen API-Key, die Anfragen laufen über deinen Claude-Zugang.</p>
    <p className="coach-muted">{claude?.connected ? `Claude ist verbunden${used ? `, zuletzt aktiv ${used}` : ', hat sich aber noch nicht gemeldet'}.`
      : 'Claude ist noch nicht verbunden. Die Verbindung richtest du in der Seitenleiste unter „Claude & Fernzugriff“ ein.'}</p>
    <p>Claude antwortet nicht von selbst: Wenn der Coach etwas planen oder beantworten soll, schickst du Claude diesen Satz.</p>
    {claude?.prompt && <ClaudePrompt prompt={claude.prompt} />}
    <p className="coach-muted">Dabei gehen dieselben kompakten Trainingsdaten an Claude wie sonst an OpenAI: keine GPS-Positionen, Sensorverläufe oder FIT-Dateien.</p>
  </div>;
}

// Provider, model, reasoning and key; used by the provider tab and onboarding step A4.
// request and run come from the host, which shows busy states and errors; children go below the buttons.
export function ProviderForm({ provider, disabled, request, run, onSaved, onRemoved, onEdit, onTested, dirty, showCost, children }) {
  const [kind, setKind] = useState(provider.provider || 'openai');
  const claude = kind === 'claude';
  const [model, setModel] = useState(provider.provider === 'claude' ? 'gpt-4.1-mini' : provider.model || 'gpt-4.1-mini');
  const [customModel, setCustomModel] = useState(false);
  const [reasoningEffort, setReasoningEffort] = useState(provider.reasoningEffort || '');
  const [apiKey, setApiKey] = useState('');
  const custom = customModel || !MODEL_PRESETS.includes(model);
  const cost = showCost && costEstimate(model.trim());
  const edit = () => onEdit?.();
  const save = event => {
    event.preventDefault();
    const key = apiKey.trim();
    setApiKey('');
    run('Provider wird gespeichert …', async () => {
      if (claude) { onSaved(await request('/api/ai-provider', 'PUT', { provider: 'claude', model: 'claude' })); return; }
      const saved = await request('/api/ai-provider', 'PUT', { provider: 'openai', model: model.trim(), reasoningEffort: reasoningEffort || null, ...(key ? { apiKey: key } : {}) });
      setModel(saved.model || model); setReasoningEffort(saved.reasoningEffort || '');
      onSaved(saved);
    });
  };
  return <form onSubmit={save}>
    <fieldset disabled={disabled}><div className="coach-form-grid"><Field label="Provider"><Select value={kind} onChange={e => { edit(); setKind(e.target.value); }}><option value="openai">OpenAI (eigener API-Key)</option><option value="claude">Claude (über MCP, ohne API-Key)</option></Select></Field>
      {!claude && <><Field label="Modell"><Select value={custom ? 'custom' : model} onChange={e => { edit(); const chosen = e.target.value === 'custom'; setCustomModel(chosen); if (!chosen) setModel(e.target.value); }}>{MODEL_PRESETS.map(m => <option key={m} value={m}>{m}</option>)}<option value="custom">Anderes Modell …</option></Select></Field>{custom && <Field label="Modell-ID" hint="Beliebige OpenAI-Modell-ID mit Unterstützung für strukturierte Responses."><input required spellCheck="false" value={model} onChange={e => { edit(); setModel(e.target.value); }} /></Field>}<Field label="Reasoning" hint="Nur für Reasoning-Modelle. Höhere Stufen denken länger und kosten mehr."><Select value={reasoningEffort} onChange={e => { edit(); setReasoningEffort(e.target.value); }}>{REASONING_LEVELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field></>}</div>
      {claude ? <ClaudeNotice claude={provider.claude} /> : <>
      <KeyNotice provider={provider} />
      {cost && <p className="coach-muted coach-cost">{cost} Mit gpt-6-astra etwa fünfmal so viel wie mit gpt-6.1-sol, mit gpt-6-luna fast nichts.</p>}
      <Field label={provider.keyLast4 ? `API Key ersetzen (gespeichert: ••••${provider.keyLast4 || ''})` : 'API Key'} hint="Das Feld wird nach dem Absenden geleert. Der Key bleibt nur verschlüsselt im Backend."><input type="password" autoComplete="new-password" spellCheck="false" value={apiKey} placeholder={provider.keyLast4 ? 'Leer lassen, um den vorhandenen Key zu behalten' : 'API Key eingeben'} onChange={e => { edit(); setApiKey(e.target.value); }} /></Field>
      </>}
      <div className="coach-actions"><button className="coach-primary" type="submit" disabled={!claude && !provider.encryptionConfigured}>Provider speichern</button><button type="button" disabled={!provider.configured || dirty} onClick={() => run('Verbindung wird geprüft …', async () => { onTested(await request('/api/ai-provider/test', 'POST', {})); })}>Verbindung testen</button>{provider.configured && <button type="button" className="coach-danger" onClick={() => run('Provider wird entfernt …', async () => { const saved = await request('/api/ai-provider', 'DELETE'); setApiKey(''); onRemoved(saved); })}>{provider.provider !== 'claude' ? 'Gespeicherten Key entfernen' : provider.keyLast4 ? 'Claude und gespeicherten Key entfernen' : 'Claude als Provider entfernen'}</button>}</div>
      {children}
    </fieldset>
  </form>;
}
