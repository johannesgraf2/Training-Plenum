import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { aiOn } from './aiFeatures';
import { saveTheme, storedTheme } from './theme';
import { IMAGE_TYPES, removeImage, setBackground, uploadImage, useAppearance } from './appearance';
import './UserMenu.css';

const FIELDS = [
  ['age', 'Alter', 'Jahre', { min: 1, max: 120, step: 1 }],
  ['weight', 'Gewicht', 'kg', { min: 20, max: 300, step: 0.1 }],
  ['ftp', 'FTP', 'W', { min: 1, max: 1000, step: 1 }],
  ['maxHr', 'HFmax', 'bpm', { min: 60, max: 250, step: 1 }],
];

const THEMES = [['light', 'Hell'], ['dark', 'Dunkel'], ['system', 'System']];
const draftFrom = user => ({ name: user?.name || '', ...Object.fromEntries(FIELDS.map(([key]) => [key, user?.[key] ?? ''])) });

const BACKGROUNDS = [['default', 'Landschaft'], ['custom', 'Foto'], ['none', 'Aus']];

// The start-page background: bundled landscape, the athlete's own photo, or none.
function BackgroundSetting({ apiBase, plenum }) {
  const appearance = useAppearance(apiBase);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);
  async function run(action) {
    setBusy(true); setError('');
    try { await action(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const choose = mode => (mode === 'custom' && !appearance.backgroundImage ? input.current?.click() : run(() => setBackground(apiBase, mode)));
  return <div className="user-menu-background">
    <div className="user-menu-theme" role="radiogroup" aria-label={plenum ? 'Hintergrund in Plēnum OS' : 'Hintergrund der Startseite'}>
      <span>{plenum ? 'Hintergrund in Plēnum OS' : 'Bild auf der Startseite'}</span>
      <div>{BACKGROUNDS.map(([value, label]) => <button type="button" key={value} role="radio" aria-checked={appearance.background === value}
        disabled={busy} onClick={() => choose(value)}>{label}</button>)}</div>
    </div>
    <div className="user-menu-background-actions">
      <button type="button" disabled={busy} onClick={() => input.current?.click()}>{appearance.backgroundImage ? 'Anderes Foto wählen' : 'Foto hochladen'}</button>
      {appearance.backgroundImage && <button type="button" disabled={busy} onClick={() => run(() => removeImage(apiBase, 'background'))}>Foto entfernen</button>}
    </div>
    <input ref={input} type="file" accept={IMAGE_TYPES.join(',')} hidden aria-label="Hintergrundbild auswählen"
      onChange={event => { const file = event.target.files[0]; event.target.value = ''; if (file) run(() => uploadImage(apiBase, 'background', file)); }} />
    {error && <p role="alert" className="user-menu-error">{error}</p>}
    <p className="user-menu-note">Das Foto bleibt lokal auf diesem Rechner. JPEG, PNG oder WebP bis 10 MB.</p>
  </div>;
}

/** One switch for everything with AI: the coach, its check-ins and suggestions, and the access for Claude. */
function AiSetting({ apiBase, user, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function change(event) {
    const aiEnabled = event.target.checked;
    setBusy(true); setError('');
    try {
      const response = await fetch(`${apiBase}/api/user`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aiEnabled }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Die Einstellung konnte nicht gespeichert werden.');
      onSaved?.(data, false);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <div className="user-menu-gruppe">
    <label className="user-menu-ai"><span>AI-Features<small>Coach, Check-ins, Vorschläge und Zugang für Claude</small></span>
      <input type="checkbox" role="switch" className="schalter" checked={aiOn(user)} disabled={busy || !user} onChange={change} /></label>
    {error && <p role="alert" className="user-menu-error">{error}</p>}
  </div>;
}

export default function UserMenu({ apiBase = '', user, onSaved, onOpenCoachProfile, onOpenWhoop, onOpenGarmin, onOpenScale, onOpenRemote, plenum, onLayout }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => draftFrom(user));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [theme, setTheme] = useState(storedTheme);
  const [edit, setEdit] = useState(false);
  const root = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (event.type === 'keydown' ? event.key === 'Escape' : !root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  async function toggle() {
    if (open) { setOpen(false); return; }
    setDraft(draftFrom(user)); setError(''); setEdit(false); setOpen(true);
    // FTP/HFmax can also be set from the dashboard cards; show the stored values.
    try {
      const response = await fetch(`${apiBase}/api/user`);
      if (response.ok) { const fresh = await response.json(); setDraft(draftFrom(fresh)); onSaved?.(fresh, false); }
    } catch { /* The last known profile stays editable. */ }
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true); setError('');
    try {
      const body = { name: draft.name.trim(), ...Object.fromEntries(FIELDS.map(([key]) => [key, draft[key] === '' ? null : Number(draft[key])])) };
      const response = await fetch(`${apiBase}/api/user`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Profil konnte nicht gespeichert werden.');
      onSaved?.(data, true); setOpen(false);
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  }

  return <div className="user-menu" ref={root}>
    <button type="button" className="user-menu-trigger" aria-haspopup="dialog" aria-label="Profil-Menü" aria-expanded={open} onClick={toggle}>
      <Icon name="user" size={16} /><span className="user-menu-name">{user?.name || 'Profil'}</span><Icon name="auswahl" size={14} />
    </button>
    {open && <div className="user-menu-panel" role="dialog" aria-label={edit ? 'Profil bearbeiten' : 'Profil-Menü'}>
      <div className="user-menu-head"><strong>{user?.name || 'Dein Profil'}</strong>{user?.email && <small>{user.email}</small>}</div>
      {edit ? <form onSubmit={save}>
        <fieldset disabled={saving}>
          <label className="user-menu-field wide"><span>Name</span><input required maxLength={100} value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} /></label>
          <div className="user-menu-grid">{FIELDS.map(([key, label, unit, limits]) =>
            <label className="user-menu-field" key={key}><span>{label} <em>{unit}</em></span><input type="number" {...limits} value={draft[key]} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))} /></label>)}
          </div>
          <p className="user-menu-note">FTP und HFmax bestimmen deine Leistungs- und Herzfrequenzzonen, TSS und die Zielbereiche geplanter Workouts.</p>
          {error && <p role="alert" className="user-menu-error">{error}</p>}
          <div className="user-menu-actions">
            <button type="submit" className="primary">{saving ? 'Speichert …' : 'Speichern'}</button>
            <button type="button" onClick={() => { setDraft(draftFrom(user)); setError(''); setEdit(false); }}>Zurück</button>
          </div>
        </fieldset>
      </form> : <>
        <div className="user-menu-gruppe">
          <button type="button" className="user-menu-link" onClick={() => setEdit(true)}>Profil und Leistungswerte <Icon name="chevron" size={14} /></button>
          {onOpenCoachProfile && <button type="button" className="user-menu-link" onClick={() => { setOpen(false); onOpenCoachProfile(); }}>{aiOn(user) ? 'Ziele und Verfügbarkeit' : 'Wettkämpfe und Ziele'} <Icon name="chevron" size={14} /></button>}
        </div>
        <AiSetting apiBase={apiBase} user={user} onSaved={onSaved} />
        <div className="user-menu-gruppe">
          {onLayout && <div className="user-menu-theme" role="radiogroup" aria-label="Oberfläche">
            <span>Oberfläche</span><div>{[[true, 'Plēnum OS'], [false, 'Klassisch']].map(([value, name]) =>
              <button type="button" key={name} role="radio" aria-checked={plenum === value}
                onClick={() => { setOpen(false); onLayout(value); }}>{name}</button>)}</div>
          </div>}
          {!plenum && <div className="user-menu-theme" role="radiogroup" aria-label="Darstellung">
            <span>Darstellung</span>
            <div>{THEMES.map(([value, label]) => <button type="button" key={value} role="radio" aria-checked={theme === value}
              onClick={() => { saveTheme(value); setTheme(value); }}>{label}</button>)}</div>
          </div>}
          <BackgroundSetting apiBase={apiBase} plenum={plenum} />
        </div>
        <div className="user-menu-gruppe">
          {onOpenGarmin && <button type="button" className="user-menu-link" onClick={() => { setOpen(false); onOpenGarmin(); }}>Garmin Connect <Icon name="chevron" size={14} /></button>}
          {onOpenScale && <button type="button" className="user-menu-link" onClick={() => { setOpen(false); onOpenScale(); }}>Waage <Icon name="chevron" size={14} /></button>}
          {onOpenWhoop && <button type="button" className="user-menu-link" onClick={() => { setOpen(false); onOpenWhoop(); }}>WHOOP <Icon name="chevron" size={14} /></button>}
          {onOpenRemote && <button type="button" className="user-menu-link" onClick={() => { setOpen(false); onOpenRemote(); }}>{aiOn(user) ? 'Claude & Fernzugriff' : 'Fernzugriff'} <Icon name="chevron" size={14} /></button>}
        </div>
      </>}
    </div>}
  </div>;
}
