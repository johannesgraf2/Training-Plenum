import React, { useState } from 'react';
import { HR_ZONES, POWER_ZONES, excerpt, intervalTitle, linePath, powerZone, restText, x, zoneColor } from './activityChart';
import { clock, fixed, number, speedStyle } from './activityFormat';
import { sportColor } from './sports';

const LAPS_SHOWN = 20;
const sum = values => values.reduce((total, value) => total + value, 0);

/** How a lap is measured: watts in zone colours on the bike, pace or speed in the colour of the sport otherwise. */
export function lapMeasure({ measure }, sport, ftp) {
  if (measure === 'power') return { key: 'power', label: 'Ø Leistung', unit: 'W', format: value => number(value), color: value => zoneColor(ftp ? powerZone(value, ftp) : 3) };
  const speed = speedStyle(sport);
  return { key: 'speed', label: 'Ø Tempo', unit: speed.unit, format: speed.format, color: () => sportColor(sport) };
}

const aboutFtp = (watts, ftp) => ftp ? `${Math.round(watts / ftp * 100)} % deiner FTP` : '';
function intervalText(laps, sport, ftp) {
  const measure = lapMeasure(laps, sport, ftp), { intervals } = laps;
  return { measure, title: `${intervalTitle(intervals, sport)} bei ${measure.format(intervals.average)} ${measure.unit}`,
    text: [measure.key === 'power' && aboutFtp(intervals.average, ftp), restText(intervals)].filter(Boolean).join(', ') };
}

/** The work intervals side by side on one scale, so fading or getting stronger is easy to see. */
export function Intervals({ laps, points, sport, ftp }) {
  const { measure, title, text } = intervalText(laps, sport, ftp);
  const rows = laps.intervals.laps;
  const curves = rows.length > 12 ? [] : rows.map(row => excerpt(points, measure.key, row.start, row.start + row.seconds));
  const values = curves.flat();
  const reference = measure.key === 'power' ? ftp || laps.intervals.average : laps.intervals.average;
  // An even effort should look even, not like its own noise.
  const low = Math.min(reference * .97, ...values), high = Math.max(reference * 1.03, ...values), room = (high - low) * .1;
  const range = [low - room, high + room];
  const line = 41 - (reference - range[0]) / (range[1] - range[0]) * 38;
  const columns = rows.length <= 6 ? rows.length : Math.ceil(rows.length / 2);
  return <section className="activity-card" aria-labelledby="intervals-title">
    <div className="intervals-head"><h2 id="intervals-title">{title}</h2>{text && <p>{text}</p>}</div>
    {!!curves.length && <div className="intervals" style={{ '--columns': columns }}>{rows.map((row, index) => <div key={row.index}>
      <div className="interval-name"><span>{row.name}</span>{row.hrAvg > 0 && <span>Ø {row.hrAvg} bpm</span>}</div>
      <strong>{measure.format(row[measure.key])}<small> {measure.unit}</small></strong>
      {curves[index].length > 1 && <svg viewBox="0 0 1000 44" preserveAspectRatio="none" role="img" aria-label={`Verlauf in ${row.name}`}>
        <line x1="0" x2="1000" y1={line} y2={line} className="interval-reference" />
        <path d={linePath({ points: curves[index].map((value, at) => ({ at, value })), total: curves[index].length - 1 }, 'value', range, 44)} className="plot-line" style={{ stroke: measure.key === 'power' ? 'var(--accent)' : measure.color() }} />
      </svg>}
    </div>)}</div>}
  </section>;
}

export function LapTable({ laps, sport, ftp }) {
  const [all, setAll] = useState(false);
  const measure = lapMeasure(laps, sport, ftp);
  const speed = speedStyle(sport);
  const peak = Math.max(1e-9, ...laps.rows.map(row => row[measure.key] || 0));
  const has = key => laps.rows.some(row => row[key] > 0);
  const columns = [
    ['Dauer', row => clock(row.seconds)],
    has('distanceKm') && ['km', row => fixed(row.distanceKm, 2)],
    [measure.label, null],
    has('hrAvg') && ['Ø Puls', row => number(row.hrAvg)],
    has('hrMax') && ['Max.', row => number(row.hrMax)],
    measure.key !== 'speed' && has('speed') && [speed.unit, row => speed.format(row.speed)],
  ].filter(Boolean);
  const rows = all ? laps.rows : laps.rows.slice(0, LAPS_SHOWN);
  return <section className="activity-card activity-laps" aria-labelledby="laps-title"><h2 id="laps-title">Runden</h2>
    <div className="activity-table-scroll"><table>
      <thead><tr><th scope="col">Abschnitt</th>{columns.map(([label, read]) => <th scope="col" key={label} className={read ? undefined : 'lap-bar'}>{label}</th>)}</tr></thead>
      <tbody className={measure.key === 'speed' ? 'speed' : undefined}>{rows.map(row => <tr key={row.index} className={row.hard ? 'hard' : laps.intervals ? 'easy' : undefined}><th scope="row">{row.name}</th>
        {columns.map(([label, read]) => read ? <td key={label}>{read(row)}</td> : <td key={label} className="lap-bar"><div>
          <span>{row[measure.key] > 0 ? `${measure.format(row[measure.key])} ${measure.unit}` : '—'}</span>
          <i><b style={{ width: `${(row[measure.key] || 0) / peak * 100}%`, background: measure.color(row[measure.key] || 0) }} /></i></div></td>)}</tr>)}</tbody>
    </table></div>
    {laps.rows.length > rows.length && <button type="button" className="knopf" onClick={() => setAll(true)}>Alle {laps.rows.length} Runden anzeigen</button>}
  </section>;
}

/** The zone sets of an activity; power counts on the bike only. */
export const zoneSets = analysis => [
  analysis?.powerZones && { label: 'Leistung', names: POWER_ZONES, seconds: analysis.powerZones },
  analysis?.hrZones && { label: 'Puls', names: HR_ZONES, seconds: analysis.hrZones },
].filter(Boolean).filter(set => sum(set.seconds) > 0);
const zoneRows = set => set.names.map((name, index) => ({ name, index, seconds: set.seconds[index] })).filter(row => row.index < 5 || row.seconds > 0);

export function Zones({ analysis, missing }) {
  const sets = zoneSets(analysis);
  if (!sets.length && !missing) return null;
  const basis = [analysis?.powerZones && `FTP ${number(analysis.ftp)} W`, analysis?.hrZones && `HFmax ${number(analysis.maxHr)} bpm`].filter(Boolean).join(' und ');
  return <section className="activity-card activity-zones" aria-labelledby="zones-title"><h2 id="zones-title">Zeit in Zonen</h2>
    <div className="zone-sets">{sets.map(set => {
      const most = Math.max(...set.seconds);
      return <div key={set.label} className="zone-set"><h3>{set.label}</h3>{zoneRows(set).map(row => <div key={row.name} className="zone-row"><b>Z{row.index + 1}</b><span>{row.name}</span>
        <i>{row.seconds > 0 && <i style={{ width: `${row.seconds / most * 100}%`, background: zoneColor(row.index) }} />}</i><span>{clock(row.seconds)}</span></div>)}</div>;
    })}</div>
    {missing && <p className="activity-note">{missing}</p>}
    {basis && <p className="activity-note">Berechnet mit {basis}.</p>}
  </section>;
}

// ─── Phone ───
/** Laps as rows of number, value, bar and heart rate; for intervals with the profile of the whole session above them. */
export function PhoneLaps({ laps, sport, ftp }) {
  const [all, setAll] = useState(false);
  const { intervals } = laps;
  const measure = lapMeasure(laps, sport, ftp);
  const list = intervals ? intervals.laps : laps.rows;
  const rows = all || intervals ? list : list.slice(0, LAPS_SHOWN);
  const peak = Math.max(1e-9, ...laps.rows.map(row => row[measure.key] || 0));
  const total = sum(laps.rows.map(row => row.seconds));
  const reference = measure.key === 'power' && ftp;
  const top = Math.max(peak, reference || 0) * 1.12, height = 110;
  const heading = intervals && intervalText(laps, sport, ftp);
  return <section className="phone-section" aria-labelledby="laps-title"><h2 id="laps-title">{heading ? heading.title : 'Runden'}</h2>
    {heading?.text && <p className="phone-section-text">{heading.text}</p>}
    {intervals && <div className="plot phone-profile"><svg viewBox={`0 0 1000 ${height}`} preserveAspectRatio="none" role="img" aria-label="Profil nach Abschnitten" style={{ height }}>
      {laps.rows.map(row => { const value = row[measure.key] || 0; return <rect key={row.index} x={x(row.start, total)} width={x(row.seconds, total)} y={height - value / top * height} height={value / top * height} style={{ fill: measure.color(value) }} opacity={measure.key === 'power' || row.hard ? 1 : .5} />; })}
      {reference > 0 && <line x1="0" x2="1000" y1={height - reference / top * height} y2={height - reference / top * height} className="plot-ftp" />}
    </svg>{reference > 0 && <span className="phone-profile-label" style={{ bottom: reference / top * height + 2 }}>FTP {number(ftp)} W</span>}</div>}
    <div className="phone-laps">{rows.map((row, index) => <div key={row.index} className={row.strong ? undefined : 'easy'}>
      <span>{index + 1}</span><b>{row[measure.key] > 0 ? measure.format(row[measure.key]) : '—'}{measure.key === 'power' && ' W'}</b>
      <i><b style={{ width: `${(row[measure.key] || 0) / peak * 100}%`, background: measure.color(row[measure.key] || 0) }} /></i>
      <span>{row.hrAvg > 0 ? `${row.hrAvg} bpm` : ''}</span></div>)}</div>
    {list.length > rows.length && <button type="button" className="knopf" onClick={() => setAll(true)}>Alle {list.length} Runden anzeigen</button>}
  </section>;
}

export function PhoneZones({ analysis, missing }) {
  const sets = zoneSets(analysis);
  if (!sets.length && !missing) return null;
  return <section className="phone-section" aria-labelledby="zones-title"><h2 id="zones-title">Zeit in Zonen</h2>
    {sets.map(set => <div key={set.label} className="phone-zones">{sets.length > 1 && <h3>{set.label}</h3>}
      <div className="phone-zone-bar" aria-hidden="true">{zoneRows(set).filter(row => row.seconds > 0).map(row => <i key={row.name} style={{ flexGrow: row.seconds, background: zoneColor(row.index) }} />)}</div>
      <ul>{zoneRows(set).map(row => <li key={row.name}><i aria-hidden="true" style={{ background: zoneColor(row.index) }} /><b>Z{row.index + 1}</b><span>{row.name}</span><span>{clock(row.seconds)}</span></li>)}</ul></div>)}
    {missing && <p className="activity-note">{missing}</p>}
  </section>;
}
