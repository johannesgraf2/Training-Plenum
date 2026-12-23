import React, { useMemo, useState } from 'react';
import { PLOT, axis, linePath, nearestPoint, powerBars, ticks, x } from './activityChart';
import { averageSpeed, clock, number, speedStyle } from './activityFormat';
import { sportColor } from './sports';

const LAPS_IN_STRIP = 60;

/** The curves of a recording in reading order, only those that were measured. */
export function chartLanes(series, activity, ftp) {
  const { sport } = activity;
  const speed = speedStyle(sport);
  const whole = value => number(value);
  const all = {
    power: { label: 'Leistung', unit: 'W', format: whole, average: activity.power, ftp: sport === 'ride' ? ftp : null },
    hr: { label: 'Puls', unit: 'bpm', format: whole, average: activity.hrAvg, color: 'var(--ink-2)' },
    speed: { label: 'Tempo', unit: speed.unit, format: speed.format, average: averageSpeed(activity), color: sportColor(sport), metres: speed.metres },
    cadence: { label: 'Kadenz', unit: 'U/min', format: whole, average: activity.cadence, color: 'var(--teal)' },
    elevation: { label: 'Höhe', unit: 'm', format: whole, color: 'var(--line-strong)', area: true },
  };
  const order = sport === 'ride' ? ['power', 'hr', 'speed', 'cadence', 'elevation'] : ['speed', 'hr', 'cadence', 'elevation', 'power'];
  return order.filter(key => series.points.some(point => point[key])).map(key => {
    const range = axis(series.points, key, all[key].metres);
    const ends = key === 'speed' && !speed.metres ? range.map(whole) : range.map(all[key].format);
    return { key, ...all[key], range, low: ends[0], high: ends[1] };
  });
}

/** The curve itself; labels stay outside, because the drawing stretches to the width of its box. */
export function LanePlot({ lane, series, height }) {
  const content = useMemo(() => {
    const [, top] = lane.range;
    if (lane.key === 'power') {
      const line = height - lane.ftp / top * height;
      return <>
        {powerBars(series, top, height, lane.ftp).map(({ zone, d }) => <path key={zone} d={d} style={{ fill: `var(--z${zone + 1})` }} />)}
        {lane.ftp > 0 && lane.ftp <= top && <line x1="0" x2={PLOT} y1={line} y2={line} className="plot-ftp" />}
      </>;
    }
    if (lane.area) return <path d={linePath(series, lane.key, lane.range, height, { area: true })} style={{ fill: lane.color }} />;
    return <path d={linePath(series, lane.key, lane.range, height)} className="plot-line" style={{ stroke: lane.color }} />;
  }, [lane, series, height]);
  return <div className="plot">
    <svg viewBox={`0 0 ${PLOT} ${height}`} preserveAspectRatio="none" role="img" aria-label={`${lane.label} im Verlauf`} style={{ height }}>
      {!lane.area && [1, height / 2, height - 1].map(y => <line key={y} x1="0" x2={PLOT} y1={y} y2={y} className="plot-grid" />)}
      {content}
    </svg>
    {lane.ftp > 0 && lane.ftp <= lane.range[1] && <span className="plot-ftp-label" style={{ top: height - lane.ftp / lane.range[1] * height + 3 }}>FTP {number(lane.ftp)} W</span>}
  </div>;
}

/** The area over the curves that picks a moment (or the place `label` names), by pointer or arrow keys, with one line through all of them. */
export function Scrubber({ series, index, onIndex, text, label = 'Zeitpunkt im Verlauf' }) {
  const { points, total } = series;
  const pick = event => {
    const box = event.currentTarget.getBoundingClientRect();
    onIndex(nearestPoint(points, Math.max(0, Math.min(1, (event.clientX - box.left) / (box.width || 1))) * total));
  };
  const key = event => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10, Home: -Infinity, End: Infinity }[event.key];
    if (!step) return;
    event.preventDefault();
    onIndex(Math.max(0, Math.min(points.length - 1, (index ?? 0) + step)));
  };
  const at = index == null ? 0 : points[index].at;
  return <div className="scrubber" role="slider" tabIndex="0" aria-label={label} aria-valuemin="0" aria-valuemax={Math.round(total)} aria-valuenow={Math.round(at)} aria-valuetext={text}
    onPointerMove={pick} onPointerDown={pick} onKeyDown={key}>
    {index != null && <i style={{ left: `${x(at, total) / PLOT * 100}%` }} />}
  </div>;
}

function LapStrip({ laps, total }) {
  const sum = laps.rows.reduce((seconds, row) => seconds + row.seconds, 0);
  // Laps that do not cover the recording would sit at the wrong time.
  if (laps.rows.length < 2 || laps.rows.length > LAPS_IN_STRIP || Math.abs(sum - total) > total * .05) return <span />;
  return <div className="lap-strip">{laps.rows.filter(row => row.seconds > 0).map(row => {
    const short = row.hard ? row.name.split(' ')[1] : laps.intervals ? '' : row.index + 1;
    return <span key={row.index} className={row.hard ? 'hard' : undefined} style={{ flexGrow: row.seconds }} title={`${row.name} · ${clock(row.seconds)}`}>
      {laps.intervals && row.name !== 'Pause' && <span className="long">{row.name}</span>}<span className="short">{short}</span></span>;
  })}</div>;
}

const HEIGHTS = { hr: 62, speed: 48, cadence: 48, elevation: 44, power: 62 };
const valueText = (lane, point) => {
  if (point) return Number.isFinite(point[lane.key]) ? lane.format(point[lane.key]) : '—';
  return lane.key === 'elevation' ? null : lane.average > 0 ? `Ø ${lane.format(lane.average)}` : null;
};
const describe = (lanes, point) => point ? `${clock(point.at, true)}: ${lanes.map(lane => `${lane.label} ${valueText(lane, point)} ${lane.unit}`).join(', ')}` : 'Kein Zeitpunkt gewählt';

/** PC: every curve in its own lane over one time axis. */
export function Timeline({ series, lanes, laps, index, onIndex }) {
  const [hidden, setHidden] = useState(() => new Set(lanes[0]?.key === 'power' ? ['cadence'] : ['cadence', 'power']));
  const shown = lanes.filter(lane => !hidden.has(lane.key));
  const point = index == null ? null : series.points[index];
  const toggle = key => setHidden(current => { const next = new Set(current); if (!next.delete(key)) next.add(key); return next; });
  return <section className="activity-card timeline" aria-labelledby="timeline-title">
    <div className="activity-card-head"><h2 id="timeline-title">Verlauf</h2>
      {lanes.length > 1 && <div role="group" aria-label="Angezeigte Werte" className="timeline-chips">{lanes.map(lane => <button type="button" key={lane.key} aria-pressed={!hidden.has(lane.key)} onClick={() => toggle(lane.key)}>{lane.label}</button>)}</div>}
    </div>
    <div className="timeline-body">
      <div className="timeline-grid timeline-top"><strong>{point ? clock(point.at, true) : ''}</strong><LapStrip laps={laps} total={series.total} /><span /></div>
      {shown.map(lane => {
        const value = valueText(lane, point);
        return <div key={lane.key} className="timeline-grid timeline-lane">
          <div className="timeline-value"><span>{lane.label}</span>{value && <strong>{value}<small> {lane.unit}</small></strong>}</div>
          <LanePlot lane={lane} series={series} height={lane === lanes[0] ? 100 : HEIGHTS[lane.key]} />
          <div className="timeline-scale"><span>{lane.high}</span><span>{lane.low}</span></div>
        </div>;
      })}
      <div className="timeline-ticks" aria-hidden="true">{ticks(series.total).map(({ at, label }) => <span key={at} style={{ left: `${at / (series.total || 1) * 100}%` }}>{label}</span>)}</div>
      {!!shown.length && <Scrubber series={series} index={index} onIndex={onIndex} text={describe(shown, point)} />}
    </div>
  </section>;
}

/** Phone: one curve at a time, large enough for a finger. */
export function PhoneTimeline({ series, lanes, index, onIndex }) {
  const [chosen, setChosen] = useState(lanes[0].key);
  const lane = lanes.find(item => item.key === chosen) || lanes[0];
  const point = index == null ? null : series.points[index];
  const value = valueText(lane, point);
  return <section className="phone-section" aria-labelledby="timeline-title">
    <div className="phone-section-head"><h2 id="timeline-title">Verlauf</h2>{value && <span><strong>{value} {lane.unit}</strong>{point && ` bei ${clock(point.at, series.total >= 3600)}`}</span>}</div>
    {lanes.length > 1 && <div role="group" aria-label="Wert im Diagramm" className="phone-tabs">{lanes.map(item => <button type="button" key={item.key} aria-pressed={item === lane} onClick={() => setChosen(item.key)}>{item.label}</button>)}</div>}
    <div className="phone-plot"><LanePlot lane={lane} series={series} height={150} />
      <span className="phone-plot-high">{lane.high}</span><span className="phone-plot-low">{lane.low}</span>
      <Scrubber series={series} index={index} onIndex={onIndex} text={describe([lane], point)} /></div>
    <div className="phone-plot-ends" aria-hidden="true"><span>0:00</span><span>{clock(series.total)}</span></div>
  </section>;
}
