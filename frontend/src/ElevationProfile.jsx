import React, { useMemo } from 'react';
import { axis } from './activityChart';
import { LanePlot, Scrubber } from './ActivityCharts';
import { fixed, number } from './activityFormat';
import { distanceTicks } from './routePlan';

/** The heights along a planned route; the pointer or the arrow keys pick a place on it. */
export default function ElevationProfile({ series, index, onIndex }) {
  const lane = useMemo(() => {
    const range = axis(series.points, 'elevation');
    return { key: 'elevation', label: 'Höhe', color: 'var(--line-strong)', area: true, range };
  }, [series]);
  const point = index == null ? null : series.points[index];
  return <div className="planner-chart">
    <p className="planner-chart-value">{point ? <><strong>{number(point.elevation)} m</strong> bei km {fixed(point.at / 1000)}</> : 'Höhenprofil'}</p>
    <div className="planner-chart-plot" onPointerLeave={event => { if (event.pointerType === 'mouse') onIndex(null); }}>
      <LanePlot lane={lane} series={series} height={88} />
      <Scrubber series={series} index={index} onIndex={onIndex} label="Stelle auf der Route"
        text={point ? `Kilometer ${fixed(point.at / 1000)}: ${number(point.elevation)} m Höhe` : 'Keine Stelle gewählt'} />
    </div>
    <div className="timeline-scale" aria-hidden="true"><span>{number(lane.range[1])} m</span><span>{number(lane.range[0])} m</span></div>
    <div className="planner-chart-ticks" aria-hidden="true">{distanceTicks(series.total).map(({ at, label }) => <span key={at} style={{ left: `${at / series.total * 100}%` }}>{label}{at ? '' : ' km'}</span>)}</div>
  </div>;
}
