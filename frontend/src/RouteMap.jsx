import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { fixed, number } from './activityFormat';
import { Icon } from './icons';
import { buildRoute, nearestPointIndex } from './routeGeometry';
import './RouteMap.css';

const EMPTY = [];
const NOOP = () => {};
// Share of the phone map that the sheet covers while it is up: 1 - 38svh / 82svh, the heights in ActivityPhone.css.
const SHEET_SHARE = 1 - 38 / 82;

/** The recorded route on a map; nothing without GPS. With phone it fills the area behind the sheet of ActivityPhone: "full" says that the sheet is pulled down, fitRequest asks to show the whole route again. */
export default function RouteMap({ data = EMPTY, selectedRecord = null, onSelectRecord = NOOP, phone = false, full = false, fitRequest = 0 }) {
  const route = useMemo(() => buildRoute(data), [data]);
  const pointsByRecord = useMemo(() => new Map(route.points.map(point => [point.record, point])), [route]);
  const record = selectedRecord || route.points[0]?.record;
  const current = pointsByRecord.get(record);
  const host = useRef(null);
  const mapRef = useRef(null);
  const tilesRef = useRef(null);
  const cursorRef = useRef(null);
  const fitRef = useRef(null);
  const fullRef = useRef(full);
  fullRef.current = full;
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    if (!host.current) return;
    if (!window.IntersectionObserver) { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [route]);

  useEffect(() => {
    if (!visible || !host.current || !route.points.length) return;
    // Fingers zoom the phone map, so it needs no buttons; half steps let the route fill the small area.
    const map = L.map(host.current, { scrollWheelZoom: false, attributionControl: true, ...(phone && { zoomControl: false, zoomSnap: 0.5 }) });
    mapRef.current = map;
    if (!phone) map.zoomControl.setPosition('bottomleft');
    const tiles = L.tileLayer(process.env.REACT_APP_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      maxZoom: 19,
      keepBuffer: 0,
      updateWhenIdle: true,
      // Browser caching and a normal Referer follow the OSM tile usage policy.
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
    tiles.on('tileerror', () => setTileError(true));
    tiles.addTo(map);
    tilesRef.current = tiles;
    const bounds = L.latLngBounds(route.points.map(point => point.position));
    // On the phone the route stays clear of the round buttons above and the sheet below.
    const fit = animate => map.fitBounds(bounds, phone
      ? { paddingTopLeft: [32, 72], paddingBottomRight: [32, 52 + (fullRef.current ? 0 : host.current.clientHeight * SHEET_SHARE)], maxZoom: 17, animate: !!animate }
      : { padding: [32, 32], maxZoom: 15, animate: false });
    fitRef.current = fit;
    route.segments.forEach(segment => {
      if (segment.length < 2) return;
      // A pale casing keeps the actual trace visible over roads and place labels.
      L.polyline(segment, { color: 'white', weight: 7, opacity: 0.9, interactive: false }).addTo(map);
      const line = L.polyline(segment, { color: '#c2410c', weight: 4, opacity: 0.9 }).addTo(map);
      // Fingers need more than the thin line: on the phone an invisible wide one takes the taps.
      const target = phone ? L.polyline(segment, { weight: 28, opacity: 0 }).addTo(map) : line;
      target.on('click', event => {
        const index = nearestPointIndex(route.points, event.latlng);
        if (index >= 0) onSelectRecord(route.points[index].record);
      });
    });
    const addEndpoint = (index, label, css, text) => {
      L.marker(route.points[index].position, {
        title: label, alt: label, keyboard: true,
        icon: L.divIcon({ className: `route-pin ${css}`, html: `<span>${text}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
      }).addTo(map).bindTooltip(label).on('click', () => onSelectRecord(route.points[index].record));
    };
    addEndpoint(0, 'Start', 'route-pin-start', 'S');
    if (route.points.length > 1) addEndpoint(route.points.length - 1, 'Ziel', 'route-pin-finish', 'Z');
    cursorRef.current = L.circleMarker(route.points[0].position, { radius: 6, color: '#fff', weight: 2, fillColor: '#1b1a17', fillOpacity: 1, interactive: false }).addTo(map);
    fit();
    const resize = () => map.invalidateSize({ pan: false });
    const observer = window.ResizeObserver ? new ResizeObserver(resize) : null;
    observer?.observe(host.current);
    window.addEventListener('resize', resize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      tiles.off();
      map.remove();
      mapRef.current = null;
      tilesRef.current = null;
      cursorRef.current = null;
      fitRef.current = null;
    };
  }, [route, visible, onSelectRecord, phone]);

  useEffect(() => {
    const cursor = cursorRef.current;
    if (!cursor) return;
    // A missing GPS fix must not leave a marker at an unrelated recorded time.
    cursor.setStyle({ opacity: current ? 1 : 0, fillOpacity: current ? 1 : 0 });
    if (current) cursor.setLatLng(current.position);
  }, [current, visible, onSelectRecord]);
  const firstFit = useRef(true);
  useEffect(() => {
    if (firstFit.current) { firstFit.current = false; return; }
    mapRef.current?.invalidateSize({ pan: false });
    fitRef.current?.(true);
  }, [full, fitRequest, expanded]);

  if (!route.points.length) return null;
  const retry = tileError && <p role="status">Karte unvollständig geladen. <button type="button" onClick={() => { setTileError(false); tilesRef.current?.redraw(); }}>Erneut laden</button></p>;

  const point = selectedRecord && current ? [
    Number.isFinite(record.distance) && `${fixed(record.distance / 1000, 1)} km`,
    Number.isFinite(record.hr) && `${number(record.hr)} bpm`,
    Number.isFinite(record.power) && `${number(record.power)} W`,
  ].filter(Boolean) : [];

  if (phone) return <section className={`phone-map${full ? ' phone-map-full' : ''}`} aria-label="GPS-Strecke">
    <div ref={host} className="route-map" role="region" aria-label="OpenStreetMap mit aufgezeichneter Route" />
    <div className="phone-map-notes">
      {retry}
      {!!point.length && <p className="phone-map-point">{point.join(' · ')}</p>}
    </div>
  </section>;

  return <section className={`route-card${expanded ? ' route-card-expanded' : ''}`} aria-label="GPS-Strecke">
    <div ref={host} className="route-map" role="region" aria-label="OpenStreetMap mit aufgezeichneter Route" />
    <div className="route-buttons">
      <button type="button" className="activity-button" aria-label="Gesamte Strecke zeigen" title="Gesamte Strecke zeigen" onClick={() => fitRef.current?.()}><Icon name="fit" size={18} /></button>
      <button type="button" className="activity-button" aria-label={expanded ? 'Karte verkleinern' : 'Karte vergrößern'} title={expanded ? 'Karte verkleinern' : 'Karte vergrößern'} aria-pressed={expanded} onClick={() => setExpanded(value => !value)}><Icon name="expand" size={18} /></button>
    </div>
    {retry && <div className="route-note">{retry}</div>}
  </section>;
}
