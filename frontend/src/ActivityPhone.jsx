import React, { useEffect, useMemo, useRef, useState } from 'react';
import './ActivityPhone.css';
import ActivityMenu from './ActivityMenu';
import RouteMap from './RouteMap';
import { activityDate } from './activityFormat';
import { Icon } from './icons';
import { validPosition } from './routeGeometry';
import { SportMark } from './sports';

const BAR = 56;

/** An activity on the phone: the map behind, a sheet with the stats over it. Scrolling moves the sheet over the
    map, its handle pulls it down to show more of the map. Without GPS there is only the sheet. */
export default function ActivityPhone({ activity: a, data, big, small, selectedRecord, onSelectRecord, onBack, backLabel, menu, confirmation, recovery, children }) {
  const hasRoute = useMemo(() => data.some(validPosition), [data]);
  const [full, setFull] = useState(false);
  const [fitRequest, setFitRequest] = useState(0);
  // The bar floats over the map; once the sheet reaches it, it turns solid, and it names the activity
  // when the title has scrolled away.
  const [covered, setCovered] = useState(false);
  const [titleGone, setTitleGone] = useState(false);
  const sheet = useRef(null);
  const title = useRef(null);
  const touchY = useRef(null);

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

  const swipe = event => {
    const moved = touchY.current == null ? 0 : event.changedTouches[0].clientY - touchY.current;
    touchY.current = null;
    if (Math.abs(moved) > 24) setFull(moved > 0);
  };

  return <article className={`activity-detail activity-phone${hasRoute ? '' : ' activity-phone-no-map'}${full ? ' activity-phone-full' : ''}`}>
    <div className={`phone-bar${covered || !hasRoute ? ' solid' : ''}`}>
      <button type="button" className="phone-bar-button" aria-label={backLabel ? `Zurück zu ${backLabel}` : 'Zurück'} onClick={onBack}>
        <Icon name="links" size={20} />{backLabel && !titleGone && <span>{backLabel}</span>}
      </button>
      <strong aria-hidden="true">{titleGone ? a.title : ''}</strong>
      {hasRoute && !covered && <button type="button" className="phone-bar-button" aria-label="Gesamte Strecke zeigen" onClick={() => setFitRequest(n => n + 1)}><Icon name="fit" size={18} /></button>}
      <ActivityMenu className="phone-bar-button" {...menu} />
    </div>
    {hasRoute && <RouteMap phone full={full} fitRequest={fitRequest} data={data} selectedRecord={selectedRecord} onSelectRecord={onSelectRecord} />}
    <div className="phone-sheet" ref={sheet}>
      {hasRoute && <button type="button" className="phone-sheet-handle" aria-label={full ? 'Karte verkleinern' : 'Karte vergrößern'} aria-expanded={full}
        onClick={() => setFull(!full)} onTouchStart={event => { touchY.current = event.touches[0].clientY; }} onTouchEnd={swipe}><i /></button>}
      {confirmation}
      <header className="phone-heading">
        <p><SportMark sport={a.sport} suffix={activityDate(a.date)} /></p>
        <h1 ref={title}>{a.title}</h1>
        {recovery}
      </header>
      <dl className="phone-figures">{big.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.text}{item.unit && <small> {item.unit}</small>}</dd></div>)}</dl>
      {!!small.length && <dl className="phone-figures-small">{small.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.text}{item.unit !== 'TSS' && ` ${item.unit}`}</dd></div>)}</dl>}
      {children}
    </div>
  </article>;
}
