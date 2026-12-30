import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import useNoopVersion, { NOOP_PAGE } from './useNoopVersion';
import { usePlenum } from './plenum/Layout';
import './WhoopDashboard.css';

const number = (v, unit = '', digits = 0) => Number.isFinite(v)
  ? v.toLocaleString('de-DE', { maximumFractionDigits: digits }) + unit : '–';
const duration = value => Number.isFinite(value)
  ? `${Math.floor(Math.round(value) / 60)}:${String(Math.round(value) % 60).padStart(2, '0')} h` : '–';
const dateText = (key, options = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Date(key + 'T12:00:00').toLocaleDateString('de-DE', options);
const shift = (key, delta) => new Date(Date.parse(key + 'T12:00:00Z') + delta * 86400000).toISOString().slice(0, 10);
const time = (stamp, zone, date = false) => stamp ? new Date(typeof stamp === 'number' ? stamp * 1000 : stamp)
  .toLocaleString('de-DE', { timeZone: zone, hour: '2-digit', minute: '2-digit', ...(date ? { day: '2-digit', month: '2-digit' } : {}) }) : '–';
const scoreColor = v => v == null ? '#8294ae' : v < 34 ? '#ff7885' : v < 67 ? '#ffd46d' : '#58df9f';
const percent = v => number(v, ' %');
const ranges = [['wake', 'Wach', 'awake_min', '#ffb987'], ['rem', 'REM', 'remMin', '#bc9cff'],
  ['light', 'Leicht', 'lightMin', '#76c4ff'], ['deep', 'Tief', 'deepMin', '#527afa']];

function Ring({ metric, selected, onClick }) {
  const { title, value, max, color, rows, key } = metric;
  const amount = value == null ? 0 : Math.min(100, Math.max(0, 100 * value / max));
  return <button type="button" className="wd-ring" aria-expanded={selected} onClick={onClick}
    style={{ '--tone': color }} aria-label={`${title} · ${metric.format(value)}${key === 'recovery' ? ' · ' + metric.caption : ''} · Verlauf`}>
    <span className="wd-gauge">
      <svg viewBox="0 0 110 110" aria-hidden="true">
        <circle cx="55" cy="55" r="48" stroke="#ffffff18" />
        {amount > 0 && <circle cx="55" cy="55" r="48" pathLength="100" stroke={color} strokeLinecap="round"
          strokeDasharray={`${amount} 100`} transform="rotate(-90 55 55)" />}
      </svg>
      <strong>{number(value, '', key === 'strain' ? 1 : 0)}{value != null && metric.percent && <small>%</small>}</strong>
    </span>
    <span className="wd-facts">
      <span className="wd-ring-title">{title}<Icon name={selected ? 'up' : 'chevron'} size={15} /></span>
      <small className="wd-compact">{metric.caption}</small>
      {rows.map(([name, text]) => <span className="wd-pair" key={name}><span>{name}</span><b>{text}</b></span>)}
    </span>
  </button>;
}

function metricsFor(day, m, history, date) {
  const sleep = day?.sleep;
  const useReadiness = day?.noopRecovery == null && (day?.readiness != null || !history.some(d => d.noopRecovery != null));
  const score = useReadiness ? day?.readiness : day?.noopRecovery;
  const strain = d => d?.strain?.strain;
  const strainMean = length => {
    const first = shift(date, 1 - length);
    const values = history.filter(d => d.date >= first).map(strain).filter(Number.isFinite);
    return values.length ? number(values.reduce((a, b) => a + b) / values.length, '', 1) : '–';
  };
  return [
    { key: 'sleep', title: 'Schlaf', max: 100, percent: true, color: '#91bdfb', value: day?.sleepPerformance,
      read: d => d?.sleepPerformance, format: percent, caption: duration(sleep?.minutes),
      rows: [['Geschlafen', duration(sleep?.minutes)], ['Effizienz', percent(sleep?.efficiency != null ? sleep.efficiency * 100 : null)],
        m.sleep_need_min != null ? ['Bedarf', duration(m.sleep_need_min)] : ['Schlafschuld', duration(day?.sleepDebtMinutes)]] },
    { key: 'recovery', title: useReadiness ? 'Readiness' : 'Erholung', max: 100, percent: !useReadiness, color: scoreColor(score),
      value: score, read: d => useReadiness ? d?.readiness : d?.noopRecovery, format: useReadiness ? v => number(v) : percent,
      caption: 'HFV ' + number(day?.hrv, ' ms'),
      rows: [['HFV', number(day?.hrv, ' ms')], ['Quelle', useReadiness ? 'Plēnum' : 'NOOP'], ['Ruhepuls', number(day?.rhr, ' bpm')]] },
    { key: 'strain', title: 'Belastung', max: 21, color: '#38b9ff', value: day?.strain?.strain,
      read: strain, format: v => number(v, '', 1), caption: 'Skala 0–21',
      rows: [['Skala', '0–21'], ['Ø 7 Tage', strainMean(7)], ['Ø 30 Tage', strainMean(30)]] },
  ];
}

function Trend({ metric, history, date, select, initialLength = 7, children }) {
  const [length, setLength] = useState(initialLength);
  const values = new Map(history.map(d => [d.date, metric.read(d)]));
  const dates = Array.from({ length }, (_, i) => shift(date, i + 1 - length));
  const known = dates.map(d => values.get(d)).filter(Number.isFinite);
  const maximum = metric.max || Math.max(1, ...known);
  return <section className="wd-panel wd-trend">
    <div className="wd-heading"><h3>{children || metric.title} <small>{known.length ? `Ø ${metric.format(known.reduce((a, b) => a + b) / known.length)}` : 'Keine Werte im Zeitraum'}</small></h3>
      <div className="wd-switch">{[7, 14, 30].map(n => <button key={n} type="button" aria-pressed={length === n} onClick={() => setLength(n)}>{n} Tage</button>)}</div>
    </div>
    <div className="wd-bars" key={metric.key} data-length={length}>{dates.map((d, i) => {
      const value = values.get(d);
      const label = dateText(d) + ' · ' + metric.format(value);
      return <button type="button" key={d} title={label} aria-label={label} disabled={value == null} onClick={() => select(d)}>
        <span style={{ '--i': i, height: value == null ? 0 : Math.max(2, 100 * value / maximum) + '%', background: metric.key === 'recovery' ? scoreColor(value) : metric.color }}>
          {length === 7 && <b>{metric.format(value)}</b>}
        </span>
        <small>{length === 7 ? dateText(d, { weekday: 'short' }) : (length - 1 - i) % 7 === 0 ? dateText(d, { day: 'numeric', month: 'numeric' }) : ''}</small>
      </button>;
    })}</div>
  </section>;
}

function Pulse({ pulse, zone, periods }) {
  const [hover, setHover] = useState(null);
  if (!pulse?.points?.length) return <section className="wd-panel"><h3><Icon name="activity" />Herzfrequenz</h3>
    <p className="wd-empty">Für diesen Tag liegen keine einzelnen Pulsmessungen vor.</p></section>;
  const { start, end, points, mean } = pulse;
  const low = Math.min(...points.map(p => p[1])), high = Math.max(...points.map(p => p[3]));
  const floor = Math.max(0, Math.floor((low - 5) / 10) * 10);
  const step = Math.max(5, Math.ceil((high - floor) / 20) * 5);
  const x = t => Math.max(0, Math.min(1000, (t - start) / (end - start) * 1000));
  const y = v => 180 - (v - floor) / (step * 4) * 180;
  const path = points.map(([t, , v], i) => (i && t - points[i - 1][0] === 600 ? 'L' : 'M') + x(t + 300) + ' ' + y(v)).join(' ');
  const p = points[hover];
  const move = e => {
    const rect = e.currentTarget.getBoundingClientRect();
    const bucket = Math.floor((e.clientX - rect.left) / rect.width * (end - start) / 600);
    setHover(points.findIndex(item => item[0] === start + bucket * 600));
  };
  return <section className="wd-panel wd-pulse">
    <div className="wd-heading"><h3><Icon name="activity" />Herzfrequenz</h3><small>10-Minuten-Mittel</small></div>
    <p className="wd-readout" aria-live="polite">{p ? <><b>{time(p[0], zone)} Uhr</b> · Ø {number(p[2])} bpm · {p[1]}–{p[3]} bpm</>
      : <><b>Ø {mean} bpm</b> <span>Min. {low}</span> <span>Max. {high}</span></>}</p>
    <div className="wd-plot" role="group" aria-label="Pulsverlauf, mit Pfeiltasten erkunden" tabIndex={0} onPointerMove={move}
      onPointerDown={move} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}
      onKeyDown={e => { if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault(); setHover(Math.max(0, Math.min(points.length - 1, (hover ?? points.length) + (e.key === 'ArrowLeft' ? -1 : 1))));
      } }}>
      {[0, 1, 2, 3, 4].map(i => <div key={i} className="wd-gridline" style={{ bottom: i * 25 + '%' }}><span>{floor + i * step}</span></div>)}
      <svg viewBox="0 0 1000 180" preserveAspectRatio="none" aria-hidden="true">
        {periods.map(([a, b]) => <rect key={a} x={x(a)} width={x(b) - x(a)} height="180" fill="#8bbfff12" />)}
        {points.map(([t, l, , h]) => <line key={t} x1={x(t + 300)} x2={x(t + 300)} y1={y(l)} y2={y(h)} stroke="#ff809448" strokeWidth="4" strokeLinecap="round" />)}
        <path d={path} fill="none" stroke="#ff8296" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      {p && <i className="wd-cursor" style={{ left: x(p[0] + 300) / 10 + '%' }}><b style={{ top: y(p[2]) / 1.8 + '%' }} /></i>}
      <div className="wd-axis">{Array.from({ length: 7 }, (_, i) => <span key={i}>{i === 6 ? '24:00' : time(start + (end - start) * i / 6, zone)}</span>)}</div>
    </div>
  </section>;
}

function Night({ metrics, periods, phases, zone, sleep }) {
  const first = periods[0]?.[0], last = periods.at(-1)?.[1];
  const totals = ranges.filter(([, , key]) => metrics[key] != null);
  const left = t => (t - first) / (last - first) * 100;
  return <section className="wd-panel wd-night">
    <div className="wd-heading"><h3><Icon name="moon" />Schlafphasen</h3><small>{duration(sleep?.minutes)} Schlaf</small></div>
    {phases.length > 0 && last > first ? <div className="wd-hypno">
      {ranges.map(([key, title, , color]) => <div className="wd-lane" key={key}><label>{title}</label>
        {phases.filter(p => p[2] === key).map(([a, b]) => <i key={a} title={`${title} · ${time(a, zone)}–${time(b, zone)}`}
          style={{ left: left(a) + '%', width: left(b) - left(a) + '%', background: color }} />)}</div>)}
      <div className="wd-axis">{[0, 1, 2, 3, 4].map(i => <span key={i}>{time(first + (last - first) * i / 4, zone)}</span>)}</div>
    </div> : totals.length ? <div className="wd-stack">{totals.map(([, title, key, color]) =>
      <span key={key} style={{ flex: metrics[key], background: color }} title={title} />)}</div>
      : <p className="wd-empty">Keine Schlafphasen erfasst.</p>}
    <div className="wd-legend">{totals.map(([, title, key, color]) => <span key={key}><i style={{ background: color }} />{title} <b>{duration(metrics[key])}</b></span>)}</div>
  </section>;
}

function Vitals({ day, metrics }) {
  const values = [['Herzfrequenzvariabilität', day?.hrv, ' ms', day?.hrvBaseline], ['Ruhepuls', day?.rhr, ' bpm', day?.rhrBaseline],
    ['Atemfrequenz', metrics.respRateBpm, ' /min'], ['Hauttemperatur', metrics.skinTempC, ' °C'], ['Sauerstoffsättigung', metrics.spo2Pct, ' %']];
  if (metrics.stress != null) values.push(['Stress', metrics.stress, ' / 3']);
  return <section className="wd-panel wd-vitals"><h3><Icon name="band" />Gesundheitsmonitor</h3>
    {values.map(([label, value, unit, base]) => {
      const position = base && value != null && base.high > base.low ? 25 + 50 * (value - base.low) / (base.high - base.low) : null;
      return <div key={label} className="wd-vital"><div className="wd-pair"><span>{label}</span><b>{number(value, unit, 1)}</b></div>
        {position != null && <><div className="wd-band"><i style={{ left: Math.max(1, Math.min(99, position)) + '%',
          background: position < 25 || position > 75 ? '#ffc672' : '#58df9f' }} /></div>
          <small>Dein Bereich · {number(base.low, '', 1)}–{number(base.high, unit, 1)}</small></>}
      </div>;
    })}
  </section>;
}

function Activities({ periods, workouts, zone, steps, energy }) {
  const entries = [...periods.map(([startTs, endTs]) => ({ startTs, endTs, sport: 'Schlaf', sleep: true })), ...workouts]
    .sort((a, b) => a.startTs - b.startTs);
  return <section className="wd-panel wd-activities"><h3><Icon name="clock" />Mein Tag</h3>
    {(steps != null || energy != null) && <div className="wd-totals">
      <div><small>Schritte</small><b>{number(steps)}</b></div>
      <div><small>Aktive Energie</small><b>{number(energy, ' kcal')}</b></div>
    </div>}
    {!entries.length && <p className="wd-empty">Keine Aktivitäten in NOOP erfasst.</p>}
    {entries.map((item, index) => <div key={index} className="wd-entry">
      <span><Icon name={item.sleep ? 'moon' : 'activity'} /></span>
      <div><b>{item.sport || 'Aktivität'}</b><small>{time(item.startTs, zone)} – {time(item.endTs, zone)} Uhr</small></div>
      <div><b>{duration((item.durationS ?? (item.endTs - item.startTs)) / 60)}</b>
        {item.sleep ? <small>im Bett</small> : item.avgHr != null && <small>Ø {item.avgHr} bpm</small>}</div>
    </div>)}
  </section>;
}

export function useWhoopDetail(apiBase, date, snapshotAt) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!date || !snapshotAt) return;
    const controller = new AbortController();
    setFailed(false);
    fetch(`${apiBase}/api/whoop/dashboard?date=${date}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const value = await response.json();
        if (value.date !== date) throw new Error();
        if (!controller.signal.aborted) setData({ snapshotAt, value });
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [apiBase, date, snapshotAt, retry]);

  return { detail: snapshotAt && data?.snapshotAt === snapshotAt && data.value.date === date ? data.value : null, failed, setRetry };
}

// The inline view and the connection dialog use the same live dashboard and outage fallback.
export function useNoopView({ enabled = true, date, today, onPick, onClose, onInteract }) {
  const frame = useRef(null);
  const { version, offline, unavailable } = useNoopVersion(frame, enabled);
  const [snapshot, setSnapshot] = useState(false);
  const live = enabled && Boolean(version) && !snapshot;
  const loading = enabled && !snapshot && version === undefined;

  // The same-origin frame reads the initial date when its data is ready, including after login.
  // Subsequent changes from either calendar should not reload the frame.
  useLayoutEffect(() => {
    const node = frame.current;
    if (!node || !onPick) return;
    const pick = ({ detail: day }) => {
      if (/^\d{4}-\d\d-\d\d$/.test(day) && day >= '1970-01-01' && day <= today) onPick(day === today ? null : day);
    };
    node.addEventListener('noop:day', pick);
    return () => node.removeEventListener('noop:day', pick);
  }, [live, version, today, onPick]);
  useEffect(() => {
    if (date) frame.current?.contentDocument?.dispatchEvent(new Event('plenum:day'));
  }, [date]);

  function frameLoaded(event) {
    const doc = event.currentTarget.contentDocument;
    // NOOP could have gone offline between the version check and the navigation.
    if (!doc?.getElementById('app')) { unavailable(); return; }
    // Interactions inside a frame do not reach the tour's listeners in the parent.
    if (onInteract) for (const type of ['pointerdown', 'keydown', 'wheel']) {
      doc.addEventListener(type, onInteract, { once: true, capture: true, passive: true });
    }
    if (onClose) doc.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !doc.querySelector('dialog[open], #overlay:not([hidden]), #mark:not([hidden])')) onClose();
    }, true);
  }

  const dashboard = loading ? <p className="wd-empty" role="status">NOOP wird geladen …</p> : live &&
    <iframe ref={frame} key={version} title="NOOP-Dashboard" src={NOOP_PAGE} data-plenum-date={date}
      data-plenum-dialog={onClose && date !== undefined ? 'true' : undefined} onLoad={frameLoaded} onError={unavailable} />;
  const notice = enabled && offline && <p role="status" className="wd-notice">NOOP ist gerade nicht erreichbar. Plēnum zeigt die lokale Kopie und versucht es automatisch erneut.</p>;
  return { live, loading, canSwitch: enabled && Boolean(version), setSnapshot, dashboard, notice };
}

export default function WhoopDashboard({ apiBase, status, error, onClose }) {
  const { device = {}, snapshotAt, today, analytics } = status;
  const [picked, setPicked] = useState(null);
  const [trend, setTrend] = useState(null);
  const panel = useRef(null);
  const plenum = usePlenum();
  const latest = analytics?.latest;
  const current = today || latest?.date;
  const date = picked || current;
  const { live, loading, canSwitch, setSnapshot, dashboard, notice } = useNoopView({
    onClose, date: plenum ? date || '' : undefined, today: current, onPick: plenum ? setPicked : undefined,
  });
  const { detail, failed, setRetry } = useWhoopDetail(apiBase, date, loading || live ? null : snapshotAt);
  const day = detail ? detail.day : latest?.date === date ? latest : null;
  const { metrics = {}, periods = [], phases = [], workouts = [], pulse, timezone: zone } = detail || {};
  const cards = date ? metricsFor(day, metrics, detail?.history || [], date) : [];
  const active = cards.find(card => card.key === trend);
  const select = key => { if (key && key <= current && key >= '1970-01-01') setPicked(key === current ? null : key); };

  useEffect(() => {
    const node = panel.current;
    const before = document.activeElement;
    node.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; before?.focus(); };
  }, []);
  useEffect(() => {
    // Buttons such as Heute disappear when their date becomes current.
    if (document.activeElement === document.body) panel.current.focus();
  }, [date, loading, live]);

  function keys(e) {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
    if (e.key !== 'Tab') return;
    const items = panel.current.querySelectorAll('button:enabled,input:enabled,summary,iframe,[tabindex="0"]');
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (e.target === first || e.target === panel.current)) { e.preventDefault(); last.focus(); }
    if (!e.shiftKey && e.target === last) { e.preventDefault(); first.focus(); }
  }

  return <div className="wd-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className={live ? 'wd-board wd-live' : 'wd-board'} role="dialog" aria-modal="true" aria-labelledby="wd-title" ref={panel} tabIndex={-1} onKeyDown={keys}>
      <header className="wd-header">
        <div className="wd-brand"><span><Icon name="activity" size={23} /></span>
          <div><h2 id="wd-title">WHOOP</h2>{!live && !loading && <small>NOOP · {status.days || 0} Tage mit Daten</small>}</div>
        </div>
        {!live && !loading && date && <div className="wd-nav">
          <button type="button" aria-label="Vorheriger Tag" disabled={date <= (detail?.first || '1970-01-01')} onClick={() => select(shift(date, -1))}><Icon name="links" /></button>
          <label><Icon name="calendar" size={16} />{dateText(date)}
            <input aria-label="Datum wählen" type="date" min={detail?.first || '1970-01-01'} max={current} value={date} onChange={e => select(e.target.value)} />
          </label>
          <button type="button" aria-label="Nächster Tag" disabled={date >= current} onClick={() => select(shift(date, 1))}><Icon name="chevron" /></button>
          {date !== current && <button type="button" onClick={() => select(current)}>Heute</button>}
        </div>}
        <div className="wd-status">
          {!live && !loading && <div className="wd-device"><b><Icon name="band" size={16} />WHOOP {device.model} <span>{percent(device.batteryPercent)}</span></b>
            <small>{number(device.bpm, ' bpm')} · {time(device.lastHrAt, zone)}</small></div>}
          {canSwitch && <div className="wd-switch" role="group" aria-label="WHOOP-Ansicht">
            <button type="button" aria-pressed={live} onClick={() => setSnapshot(false)}>NOOP</button>
            <button type="button" aria-pressed={!live} onClick={() => setSnapshot(true)}>Plēnum</button>
          </div>}
          <button type="button" aria-label="Dialog schließen" onClick={onClose}><Icon name="close" size={21} /></button>
        </div>
      </header>
      {dashboard || <div className="wd-body">
        {notice}
        {(error || status.lastError || status.stale) && <p role="alert" className="wd-notice">{error || status.lastError || 'Die letzte NOOP-Kopie ist älter als 30 Minuten.'}</p>}
        {(failed || detail?.unavailable) && <div role="alert" className="wd-notice">Tagesdetails konnten nicht geladen werden.
          <button type="button" onClick={() => setRetry(n => n + 1)}>Erneut versuchen</button></div>}
        {snapshotAt && <>
          {detail && !day && <div className="wd-notice">Keine Tageswerte für den {dateText(date)}.
            {detail.previous && <button type="button" onClick={() => select(detail.previous)}>Zurück zum {dateText(detail.previous)}</button>}
            {detail.next && <button type="button" onClick={() => select(detail.next)}>Weiter zum {dateText(detail.next)}</button>}</div>}
          <div className="wd-rings">{cards.map(card => <Ring key={card.key} metric={card} selected={card.key === trend}
            onClick={() => setTrend(trend === card.key ? null : card.key)} />)}</div>
          {active && <Trend metric={active} history={detail?.history || []} date={date} select={select} />}
          {!detail && !failed && <p role="status" className="wd-empty">Tagesverlauf wird geladen …</p>}
          {detail && <div className="wd-grid">
            <Pulse key={date} pulse={pulse} periods={periods} zone={zone} />
            <Vitals day={day} metrics={metrics} />
            <Night sleep={day?.sleep} metrics={metrics} periods={periods} phases={phases} zone={zone} />
            <Activities periods={periods} workouts={workouts} zone={zone} steps={day?.steps} energy={metrics.activeKcalEst} />
          </div>}
          <details className="wd-info"><summary>Messwerte und Datenquelle · Stand {time(snapshotAt, zone, true)} Uhr</summary>
            <div className="wd-info-grid">
              <span>Schlafleistung<b>{percent(day?.sleepPerformance)}</b></span>
              <span>Effizienz<b>{day?.sleep?.efficiency != null ? percent(day.sleep.efficiency * 100) : '–'}</b></span>
              <span>Schlafschuld<b>{duration(day?.sleepDebtMinutes)}</b></span>
              <span>Recovery aus NOOP<b>{percent(day?.noopRecovery)}</b></span>
              <span>Readiness<b>{number(day?.readiness)}</b></span>
              <span>Letzter R-R-Abstand<b>{time(device.lastRrAt, zone, true)}</b></span>
            </div>
            <p>NOOP aktualisiert die lokale Kopie alle fünf Minuten. Training Plēnum berechnet Readiness und Schlafschuld. Fehlt die Recovery aus NOOP, zeigt der mittlere Ring die Readiness von Plēnum auf einer Skala von 0 bis 100.</p>
          </details>
        </>}
      </div>}
    </section>
  </div>;
}

export { Activities, Night, Pulse, Ring, Trend, Vitals, dateText, metricsFor, scoreColor, shift };
