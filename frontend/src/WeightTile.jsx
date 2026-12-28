import React, { useEffect, useId, useState } from 'react';
import { request } from './request';
import { localDate } from './workoutModel';
import './WeightTile.css';

const number = value => value.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const time = (date, seconds = false) => date.toLocaleTimeString('de-DE', { timeStyle: seconds ? 'medium' : 'short' });
const shortDate = date => date.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
const label = date => (localDate(date) === localDate() ? 'Heute' : shortDate(date)) + ', ' + time(date) + ' Uhr';

// Each local date is a calendar step, even across a daylight-saving change. The API sends oldest first.
function series(rows, period) {
  const values = rows.map(row => {
    const date = new Date(row.at);
    return { date, weight: Math.round(row.weight * 10) / 10, day: Date.parse(localDate(date)) / 86400000 };
  });
  const last = values[values.length - 1];
  const recent = values.filter(item => last.day - item.day < period);
  const daily = new Map(recent.map(item => [item.day, item]));
  const singleDay = daily.size === 1;
  const points = singleDay ? recent : [...daily.values()];
  const first = points[0];
  const seconds = singleDay && time(first.date) === time(last.date);
  const position = item => singleDay ? item.date.getTime() : item.day;
  const span = position(last) - position(first);
  return {
    singleDay, selectable: values[0].day !== last.day,
    points: points.map(item => ({
      ...item, x: span ? (position(item) - position(first)) / span : 0.5,
      tick: singleDay ? time(item.date, seconds) : shortDate(item.date),
    })),
  };
}

function Trend({ points, singleDay }) {
  const fill = useId();
  const [picked, setPicked] = useState(null);
  const end = points.length - 1;
  const index = picked === null ? end : Math.min(end, picked);
  const current = points[index];
  const delta = Math.round((current.weight - points[0].weight) * 10) / 10;
  const weights = points.map(item => item.weight);
  const low = Math.min(...weights), high = Math.max(...weights);
  const middle = Math.round((low + high) * 5) / 10;
  const half = Math.max(0.5, Math.ceil((high - low) * 6) / 10);
  const y = weight => 50 - (weight - middle) * 50 / half;
  const line = points.map(item => (item.x * 300) + ',' + y(item.weight)).join(' ');
  function select(event) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    setPicked(points.reduce((best, item, i) => Math.abs(item.x - x) < Math.abs(points[best].x - x) ? i : best, 0));
  }
  function keys(event) {
    const next = { ArrowRight: index + 1, ArrowUp: index + 1, ArrowLeft: index - 1, ArrowDown: index - 1, Home: 0, End: end }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setPicked(Math.max(0, Math.min(end, next)));
  }
  return <>
    <div className="weight-figures">
      <div><strong>{number(current.weight)} <small>kg</small></strong><time dateTime={current.date.toISOString()}>{label(current.date)}</time></div>
      {index > 0 && <div className="weight-change">
        <b>{delta > 0 ? '+' : ''}{number(delta)} kg</b><span>seit {points[0].tick}{singleDay ? ' Uhr' : ''}</span>
      </div>}
    </div>
    {!end ? <p className="weight-note">Ab der zweiten Messung siehst du hier den Verlauf.</p> : <>
      <div className="weight-chart">
        <div className="weight-axis" aria-hidden="true">{[middle + half, middle, middle - half].map(value =>
          <span key={value}>{number(value)}</span>)}</div>
        <div className="weight-plot" role="slider" tabIndex={0} aria-label="Gewichtsverlauf" aria-valuemin={1}
          aria-valuemax={points.length} aria-valuenow={index + 1} aria-valuetext={label(current.date) + ', ' + number(current.weight) + ' kg'}
          onPointerDown={select} onPointerMove={select} onPointerLeave={event => { if (event.pointerType !== 'touch') setPicked(null); }}
          onBlur={() => setPicked(null)} onKeyDown={keys}>
          <svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".16" /><stop offset="1" stopColor="currentColor" stopOpacity=".015" />
            </linearGradient></defs>
            <path d="M0 0H300 M0 50H300 M0 100H300" stroke="var(--line)" fill="none" strokeDasharray="3 3" />
            <polygon points={'0,100 ' + line + ' 300,100'} fill={'url(#' + fill + ')'} />
            <polyline points={line} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" strokeWidth="2.2" strokeLinejoin="round" />
          </svg>
          {points.map(({ x, weight }, i) => (points.length <= 31 || i === index) && <i key={i} className={index === i ? 'selected' : ''}
            style={{ left: (x * 100) + '%', top: y(weight) + '%' }} />)}
        </div>
        <div className="weight-dates"><span>{points[0].tick}</span><span>{points[end].tick}</span></div>
      </div>
      <p className="weight-note">{singleDay ? 'Tagesverlauf · ' + points.length + ' Messungen' : 'Letzte Messung je Tag · ' + points.length + ' Messtage'}</p>
    </>}
  </>;
}

export default function WeightTile({ apiBase, onOpenScale }) {
  const [data, setData] = useState(null);
  const [period, setPeriod] = useState(30);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let active = true;
    let loading = false;
    async function load() {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const next = await request(apiBase, '/api/scale/weight');
        if (active && Array.isArray(next.measurements)) { setData(next); setStale(false); }
      } catch {
        if (active) setStale(true);
      } finally { loading = false; }
    }
    load();
    const timer = setInterval(load, 30000);
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', load);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [apiBase]);
  if (!data?.linked && !data?.measurements.length) return null;
  const trend = data.measurements.length ? series(data.measurements, period) : null;
  return <section className="home-card home-block weight-tile" aria-labelledby="home-weight">
    <div className="home-block-head"><h2 id="home-weight">Gewicht</h2>
      {onOpenScale && <button className="home-link" type="button" onClick={onOpenScale}>Waage</button>}</div>
    {trend ? <>
      <Trend points={trend.points} singleDay={trend.singleDay} key={period} />
      {trend.selectable && <div className="analysis-toggle" role="group" aria-label="Zeitraum für den Gewichtsverlauf">
        {[7, 30, 90].map(days => <button key={days} type="button" aria-pressed={period === days} onClick={() => setPeriod(days)}>{days} Tage</button>)}
      </div>}
    </> : <p className="home-muted">Deine erste Messung erscheint hier automatisch.</p>}
    {stale && <p className="weight-note" role="status">Die Messungen konnten nicht aktualisiert werden.</p>}
  </section>;
}
