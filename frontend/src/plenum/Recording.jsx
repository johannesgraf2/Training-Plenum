import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, sportIcon } from '../icons';
import { sportLabels } from '../sports';
import { averageSpeed, clock, fixed, hours, number, speedStyle, timerSeconds } from '../activityFormat';
import { activeTimes } from '../activityChart';
import { validPosition } from '../routeGeometry';
import useActivityPreviews from '../useActivityPreviews';
import RouteMap from '../RouteMap';
import { localDate } from '../workoutModel';
import { dateText, shift } from '../WhoopDashboard';

// The home preview is local. Only opening the full map requests background tiles.
function Trace({ path }) {
  const points = path.slice(1).trim().split(/\s+/).map(pair => pair.split(',').map(Number));
  const ys = points.map(p => p[1]);
  const top = Math.min(...ys);
  const height = Math.max(37, Math.max(...ys) - top);
  return <div className="os-trace">
    <svg viewBox={`-5 ${50 - height / 2 - 5} 110 ${height + 10}`} aria-hidden="true">
      <path d={path} fill="none" stroke="#90ffea42" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <path d={path} className="os-track os-draw" style={{ strokeWidth: (height + 10) / 80 }} pathLength="100" strokeDasharray="100" />
      {points.filter((_, i) => i % 20 === 0).map(([x, y], i) => <circle key={i} cx={x} cy={y} r=".82" stroke="#71ffe0" strokeWidth=".55" fill="#152c42" />)}
      <circle r="1.8" className="os-runner" stroke="white" fill="#13edbc" strokeWidth=".65">
        <animateMotion path={path} dur="3.6s" begin="0s" fill="freeze" />
      </circle>
    </svg>
    <span><Icon name="hoch" size={14} />N</span>
  </div>;
}

function Curve({ curve, activity }) {
  const values = curve?.values;
  if (!values?.length) return <div className="os-no-route">
    <Icon name={sportIcon(activity.sport)} size={42} />
    <div>{sportLabels[activity.sport] || 'Training'}<small>{[activity.hrAvg && `Ø ${number(activity.hrAvg)} bpm`, activity.power && `Ø ${number(activity.power)} W`,
      activity.calories && `${number(activity.calories)} kcal`].filter(Boolean).join(' · ') || 'Ohne Strecke aufgezeichnet'}</small></div>
  </div>;
  const min = Math.min(...values), span = Math.max(1, Math.max(...values) - min);
  const line = values.map((value, i) => `${i * 600 / Math.max(1, values.length - 1)},${128 - (value - min) / span * 110}`).join(' ');
  return <svg className="os-curve" viewBox="0 0 600 156" preserveAspectRatio="none" aria-hidden="true">
    <polygon points={`0,156 ${line} 600,156`} fill="#64f5d225" />
    <polyline points={line} className="os-track os-draw" pathLength="100" strokeDasharray="100" />
  </svg>;
}

function MapReplay({ apiBase, activity, onClose }) {
  const [detail, setDetail] = useState(activity.timeSeries ? activity : null);
  const [failed, setFailed] = useState(false);
  const [point, setPoint] = useState(null);
  useEffect(() => {
    if (activity.timeSeries) return undefined;
    const controller = new AbortController();
    fetch(`${apiBase}/api/activities/${encodeURIComponent(activity.id)}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const recording = await response.json();
        if (!controller.signal.aborted) setDetail(recording);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [apiBase, activity]);
  const available = useMemo(() => detail?.timeSeries?.some(validPosition), [detail]);
  return <div className="os-preview-map">
    <button type="button" className="os-map-close" onClick={onClose} aria-label="Kartenvorschau schließen"><Icon name="close" size={16} /></button>
    {available ? <>
      <RouteMap compact data={detail.timeSeries} selectedRecord={point} onSelectRecord={setPoint} />
      <Replay data={detail.timeSeries} details={detail.fitDetails || undefined} record={point} onSelect={setPoint} />
    </> : <p role="status">{failed || detail ? 'Keine GPS-Punkte verfügbar.' : 'Strecke wird geladen …'}</p>}
  </div>;
}

export function LastSession({ apiBase, activity, onOpen, onImport, user, today, loading, featured = false }) {
  const card = useRef(null);
  const [mapId, setMapId] = useState(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    // On small screens the recording may be several cards below the fold.
    if (!window.IntersectionObserver) {
      const frame = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); setVisible(true); }
    }, { rootMargin: '120px' });
    observer.observe(card.current);
    return () => observer.disconnect();
  }, []);
  const previews = useActivityPreviews(apiBase, visible && activity ? [activity] : [], user);
  const preview = previews[activity?.id];
  const key = activity && localDate(new Date(activity.date));
  const date = !activity ? '' : key === today ? 'Heute' : key === shift(today, -1) ? 'Gestern' : dateText(key, { day: 'numeric', month: 'short' });
  const speed = activity && averageSpeed(activity);
  const style = speedStyle(activity?.sport);
  const distance = activity?.distance > 0;
  const detail = preview?.route ? 'GPS-Strecke' : { power: 'Leistung', speed: 'Geschwindigkeit', hr: 'Herzfrequenz' }[preview?.curve?.key];
  return <section ref={card} className="os-card os-last">
    <button className="os-cap" type="button" onClick={activity ? () => onOpen(activity) : onImport}>
      <Icon name={sportIcon(activity?.sport)} />{featured ? 'Aufzeichnung' : 'Letzte Einheit'}
      <small>{featured && speed ? `Ø ${style.format(speed)} ${style.unit}` : date}<Icon name="chevron" size={15} /></small>
    </button>
    {activity ? <div className="os-recording">
      {!featured && <button className="os-record-total" type="button" onClick={() => onOpen(activity)} aria-label={`${activity.title} öffnen`}>
        <b>{distance ? fixed(activity.distance, activity.sport === 'ride' ? 1 : 2) : hours(timerSeconds(activity)).replace(' h', '')}<small> {distance ? 'km' : 'h'}</small></b>
        <div><strong>{activity.title}</strong><span>{[distance ? hours(timerSeconds(activity)) : sportLabels[activity.sport],
          speed && `${style.format(speed)} ${style.unit}`, activity.hrAvg && `${number(activity.hrAvg)} bpm`].filter(Boolean).join(' · ')}</span></div>
      </button>}
      {mapId === activity.id ? <MapReplay key={mapId} apiBase={apiBase} activity={activity} onClose={() => setMapId(null)} /> :
        <button type="button" className="os-record-visual" key={activity.id} aria-label={preview?.route ? 'Karte mit Streckenwiedergabe öffnen' : 'Aufzeichnung öffnen'}
          onClick={() => preview?.route ? setMapId(activity.id) : onOpen(activity)}>
          {preview?.route ? <><Trace path={preview.route} /><span className="os-map-tag"><Icon name="pin" size={14} />Karte</span></> : <Curve curve={preview?.curve} activity={activity} />}
        </button>}
      <button type="button" className="os-split" onClick={() => onOpen(activity)}><span>{detail || sportLabels[activity.sport] || 'Training'}</span><span>Details öffnen <Icon name="arrow" size={14} /></span></button>
    </div> : <div className="os-first"><Icon name="route" size={46} /><h3>{loading ? 'Aktivitäten werden geladen …' : 'Deine erste Einheit'}</h3>
      {!loading && <button className="os-button primary" type="button" onClick={onImport}>Training importieren<Icon name="arrow" size={16} /></button>}</div>}
  </section>;
}

// Use the original GPS samples and the same active clock as the charts, including pauses.
export function Replay({ data, details, record, onSelect }) {
  const points = useMemo(() => activeTimes(data, details).filter(point => validPosition(point.record)), [data, details]);
  const [playing, setPlaying] = useState(false);
  const cursor = useRef(0);
  const start = points[0]?.at, end = points[points.length - 1]?.at;
  const current = useMemo(() => new Map(points.map(p => [p.record, p.at])), [points]);
  const at = current.get(record) ?? start;
  const seek = useMemo(() => seconds => {
    let lo = 0, hi = points.length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (points[mid].at < seconds) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && seconds - points[lo - 1].at < points[lo].at - seconds) lo--;
    onSelect(points[lo].record);
  }, [points, onSelect]);

  useEffect(() => {
    if (!playing || !(end > start)) return undefined;
    let frame, last = 0;
    const stop = () => setPlaying(false);
    const tick = time => {
      if (!last || time - last >= 40) {
        cursor.current += Math.min(100, last ? time - last : 0) * (end - start) / 21000;
        last = time;
        seek(cursor.current);
      }
      if (cursor.current < end) frame = requestAnimationFrame(tick);
      else stop();
    };
    frame = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', stop);
    document.addEventListener('pointerdown', stop);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', stop);
      document.removeEventListener('pointerdown', stop);
    };
  }, [playing, start, end, seek]);

  if (!(end > start)) return null;
  return <div className="os-replay" role="group" aria-label="Streckenwiedergabe">
    <button type="button" className="activity-button" onPointerDown={e => e.stopPropagation()}
      onClick={() => { cursor.current = at >= end ? start : at; setPlaying(!playing); }}>
      <Icon name={playing ? 'pause' : 'play'} size={14} />{playing ? 'Pause' : 'Strecke abspielen'}
    </button>
    <input type="range" min={start} max={end} step="any" value={at} aria-label="Position auf der Strecke" aria-valuetext={clock(at)}
      onChange={event => { setPlaying(false); seek(Number(event.target.value)); }} />
    <span>{clock(at)}{Number.isFinite(record?.distance) && ` · ${fixed(record.distance / 1000, 2)} km`}</span>
  </div>;
}
