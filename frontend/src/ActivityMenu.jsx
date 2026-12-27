import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';

export default function ActivityMenu({ fileUrl, exportUrl, onEdit, onDelete, buttonRef, className }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = event => { if (!box.current?.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open, buttonRef]);
  if (!fileUrl && !onEdit && !onDelete) return null;
  return <div className="activity-menu" ref={box}>
    <button type="button" className={className} ref={buttonRef} aria-label="Weitere Aktionen" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="more" size={20} /></button>
    {open && <div className="activity-menu-panel">
      {onEdit && <button type="button" onClick={() => { setOpen(false); onEdit(); }}><Icon name="clock" size={18} />Startzeit ändern</button>}
      {exportUrl && <a href={exportUrl} onClick={() => setOpen(false)}><Icon name="download" size={18} />Mit aktueller Startzeit laden</a>}
      {fileUrl && <a href={fileUrl} onClick={() => setOpen(false)}><Icon name="download" size={18} />Originaldatei herunterladen</a>}
      {onDelete && <button type="button" className="danger" onClick={() => { setOpen(false); onDelete(); }}><Icon name="trash" size={18} />Aktivität löschen</button>}
    </div>}
  </div>;
}
