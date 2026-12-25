import React, { useEffect, useState } from 'react';
import { Icon } from './icons';
import { sportColor, sportLabels } from './sports';
import './Shell.css';

const NAV = [['home', 'Startseite', 'home'], ['calendar', 'Kalender', 'calendar'], ['activities', 'Aktivitäten', 'list'], ['routes', 'Routen', 'route'], ['dashboard', 'Dashboard', 'chart'], ['coach', 'AI Coach', 'coach']];
const remoteName = ai => (ai ? 'Claude & Fernzugriff' : 'Fernzugriff');
const shortDay = date => new Date(date).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
const hm = minutes => { const total = Math.round(minutes || 0); return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} h`; };

export function Marke() {
  return <svg className="marke" viewBox="0 0 64 64" aria-hidden="true"><rect x="17" y="12" width="30" height="7" /><path d="M6 52 L23 27 L31 38 L42 22 L58 52 Z" /></svg>;
}

/** Seitenleiste: Hauptbereiche, zuletzt absolvierte Einheiten und die Datenquellen. */
export function Sidebar({ page, selectedId, activities, garminChip, whoop, coachStatus, ai = true, open, narrow, onNarrow, onClose, onPage, onOpenActivity, onOpenHub, onOpenWhoop, onOpenRemote }) {
  const [recentOpen, setRecentOpen] = useState(true);
  useEffect(() => {
    if (!open) return undefined;
    const key = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open, onClose]);
  const go = action => () => { onClose(); action(); };
  return <>
    {open && <div className="leiste-grund" onClick={onClose} />}
    <aside className={`leiste${open ? ' offen' : ''}${narrow ? ' schmal' : ''}`} aria-label="Seitenleiste">
      <div className="leiste-kopf"><Marke /><span>Training Plēnum</span>
        <button type="button" className="icon-knopf leiste-zu" aria-label="Menü schließen" onClick={onClose}><Icon name="close" size={16} /></button></div>
      <div className="leiste-inhalt">
        <nav aria-label="Hauptnavigation"><ul>{NAV.filter(([id]) => ai || id !== 'coach').map(([id, label, icon]) => <li key={id}>
          <button type="button" title={narrow ? label : undefined} aria-current={page === id && !selectedId ? 'page' : undefined} onClick={go(() => onPage(id))}>
            <Icon name={icon} size={16} /><span>{label}</span>{id === 'coach' && coachStatus && <small className={`leiste-status ${coachStatus.tone}`} title={coachStatus.title}>{coachStatus.text}</small>}</button></li>)}</ul></nav>
        <div className="leiste-gruppe">
          <button type="button" className="leiste-titel" aria-expanded={recentOpen} onClick={() => setRecentOpen(v => !v)}><span>Zuletzt</span><Icon name={recentOpen ? 'down' : 'chevron'} size={14} /></button>
          {recentOpen && <ul className="leiste-zuletzt">{activities.slice(0, 3).map(a => <li key={a.id}>
            <button type="button" aria-current={selectedId === a.id ? 'page' : undefined} onClick={go(() => onOpenActivity(a))}>
              <i aria-hidden="true" style={{ background: sportColor(a.sport) }} /><span><strong>{a.title}</strong><small>{shortDay(a.date)} · {sportLabels[a.sport] || a.sport} · {hm(a.duration)}</small></span></button></li>)}
            {!activities.length && <li className="leiste-leer">Noch keine Aktivität</li>}</ul>}
        </div>
        <div className="leiste-gruppe"><p className="leiste-titel">Daten</p><ul>
          <li><button type="button" title={narrow ? 'Import und Export' : undefined} onClick={go(() => onOpenHub())}><Icon name="activity" size={16} /><span>Import und Export</span></button></li>
          <li><button type="button" title={narrow ? 'Garmin Connect' : undefined} onClick={go(() => onOpenHub('garmin'))}><Icon name="watch" size={16} /><span>Garmin Connect</span>{garminChip && <small className={garminChip.tone || ''}>{garminChip.text}</small>}</button></li>
          <li><button type="button" title={narrow ? 'WHOOP' : undefined} onClick={go(onOpenWhoop)}><Icon name="band" size={16} /><span>WHOOP</span>{whoop && <small>{whoop}</small>}</button></li>
          <li><button type="button" title={narrow ? remoteName(ai) : undefined} onClick={go(onOpenRemote)}><Icon name="link" size={16} /><span>{remoteName(ai)}</span></button></li>
        </ul></div>
      </div>
      <div className="leiste-fuss"><button type="button" className="icon-knopf" aria-label={narrow ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'} title={narrow ? 'Ausklappen' : 'Einklappen'} onClick={() => onNarrow(!narrow)}><Icon name="leiste" size={16} /></button></div>
    </aside>
  </>;
}

export function Topbar({ title, parent, onParent, onMenu, navigation, children }) {
  return <header className="kopfleiste">
    <button type="button" className="icon-knopf kopf-menue" aria-label="Menü öffnen" onClick={onMenu}><Icon name="menu" size={18} /></button>
    <nav aria-label="Pfad" className="pfad">{parent && <><button type="button" onClick={onParent}>{parent}</button><Icon name="chevron" size={14} /></>}<strong>{title}</strong></nav>
    {navigation}
    <div className="kopf-ende">{children}</div>
  </header>;
}
