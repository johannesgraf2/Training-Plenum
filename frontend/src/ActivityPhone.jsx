import React, { useEffect, useMemo, useRef, useState } from 'react';
import './ActivityPhone.css';
import RouteMap from './RouteMap';
import { Icon } from './icons';
import { validPosition } from './routeGeometry';
import { SportMark } from './sports';

const BAR = 56;

/** An activity on the phone: the map behind, a sheet with the stats over it. Scrolling moves the sheet over the
    map, its handle pulls it down to show more of the map. Without GPS there is only the sheet. */
export default function ActivityPhone({ activity: a, data, metrics, selectedRecord, onSelectRecord, onBack, onDelete, menuButton, apiBase, confirmation, children }) {
  const hasRoute = useMemo(() => data.some(validPosition), [data]);
  const [full, setFull] = useState(false);
  const [fitRequest, setFitRequest] = useState(0);
  const [menu, setMenu] = useState(false);
  // The bar floats over the map; once the sheet reaches it, it turns solid, and it names the activity
  // when the title has scrolled away.
  const [covered, setCovered] = useState(false);
  const [titleGone, setTitleGone] = useState(false);
  const sheet = useRef(null);
  const title = useRef(null);
  const touchY = useRef(null);
  const menuBox = useRef(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    const update = () => {
      setCovered(sheet.current.getBoundingClientRect().top < BAR);
      setTitleGone(title.current.getBoundingClientRect().bottom < BAR);
    };
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  // The question whether to delete stands at the top of the sheet.
  const asking = !!confirmation;
  useEffect(() => { if (asking) { setFull(false); window.scrollTo(0, 0); } }, [asking]);
  useEffect(() => {
    if (!menu) return undefined;
    const outside = event => { if (!menuBox.current?.contains(event.target)) setMenu(false); };
    const escape = event => { if (event.key === 'Escape') { setMenu(false); menuButton.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [menu, menuButton]);

  const swipe = event => {
    const moved = touchY.current == null ? 0 : event.changedTouches[0].clientY - touchY.current;
    touchY.current = null;
    if (Math.abs(moved) > 24) setFull(moved > 0);
  };

  return <article className={`activity-detail activity-phone${hasRoute ? '' : ' activity-phone-no-map'}${full ? ' activity-phone-full' : ''}`}>
    <div className={`phone-bar${covered || !hasRoute ? ' solid' : ''}`}>
      <button type="button" className="phone-bar-button" aria-label="Zurück" onClick={onBack}><Icon name="links" size={20} /></button>
      <strong aria-hidden="true">{titleGone ? a.title : ''}</strong>
      {hasRoute && !covered && <button type="button" className="phone-bar-button" aria-label="Gesamte Strecke zeigen" onClick={() => setFitRequest(n => n + 1)}><Icon name="fit" size={18} /></button>}
      {(a.originalFileUrl || onDelete) && <div className="phone-bar-menu" ref={menuBox}>
        <button type="button" className="phone-bar-button" ref={menuButton} aria-label="Weitere Aktionen" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="more" size={20} /></button>
        {menu && <div className="phone-bar-panel">
          {a.originalFileUrl && <a href={`${apiBase}${a.originalFileUrl}`} onClick={() => setMenu(false)}><Icon name="download" size={18} />Originaldatei herunterladen</a>}
          {onDelete && <button type="button" className="danger" onClick={() => { setMenu(false); onDelete(); }}><Icon name="trash" size={18} />Aktivität löschen</button>}
        </div>}
      </div>}
    </div>
    {hasRoute && <RouteMap phone full={full} fitRequest={fitRequest} data={data} selectedRecord={selectedRecord} onSelectRecord={onSelectRecord} />}
    <div className="phone-sheet" ref={sheet}>
      {hasRoute && <button type="button" className="phone-sheet-handle" aria-label={full ? 'Karte verkleinern' : 'Karte vergrößern'} aria-expanded={full}
        onClick={() => setFull(!full)} onTouchStart={event => { touchY.current = event.touches[0].clientY; }} onTouchEnd={swipe}><i /></button>}
      {confirmation}
      <header className="phone-heading">
        <p><SportMark sport={a.sport} /><span>{new Date(a.date).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short' })}</span></p>
        <h1 ref={title}>{a.title}</h1>
      </header>
      <dl className="phone-metrics">{metrics.map(({ label, value, unit }) => <div key={label}><dt>{label}</dt><dd>{value}{unit && <small> {unit}</small>}</dd></div>)}</dl>
      {children}
    </div>
  </article>;
}
