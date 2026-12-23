import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { grabbable } from './mapGrab';
import { addTiles } from './mapTiles';
import './RouteMap.css';

const GERMANY = [51.2, 10.4];
const LINE = '#c2410c', INK = '#1b1a17';
const CASING = { color: 'white', weight: 8, opacity: 0.9, interactive: false };
const STYLES = {
  ready: { color: LINE, weight: 5, opacity: 0.95, interactive: false },
  open: { color: INK, weight: 3, opacity: 0.7, dashArray: '1 8', interactive: false },
  failed: { color: '#cc2827', weight: 3, opacity: 0.9, dashArray: '8 8', interactive: false },
};
// The rules of the shared routing server ask for its name and for a way to correct the map.
const ROUTING = 'Wege: <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener">Valhalla, FOSSGIS</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Kartenfehler melden</a>';

const stateOf = leg => (!leg.way ? 'open' : leg.way.error ? 'failed' : 'ready');
const lineOf = leg => leg.way?.points || [leg.from, leg.to];
const startOf = leg => lineOf(leg)[0];
const endOf = leg => lineOf(leg)[lineOf(leg).length - 1];

/** The map to plan on: a click sets the next point; points, and the line at any place, can be taken and put on another road.
    `legs` are the ways from point to point, `pins` the markers and `spot` a place to point out (see routePlan.js). */
export default function PlannerMap({ start, legs, pins, selectedId = null, spot = null, fitRequest = 0, sharedServer = true, phone = false, onAdd, onInsert, onMove, onSelect }) {
  const host = useRef(null);
  const live = useRef(null);
  const latest = useRef({});
  latest.current = { start, legs, onAdd, onInsert, onMove, onSelect };
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    const map = L.map(host.current, { zoomControl: false, doubleClickZoom: false, tapHold: false });
    const state = {
      map, tiles: addTiles(map, () => setTileError(true)), lines: new Map(), markers: new Map(), moving: null, dropped: false,
      // While something is moved: straight lines to its neighbours, and a ring where the line has been taken.
      band: L.polyline([], STYLES.open),
      ring: L.circleMarker([0, 0], { radius: 9, color: LINE, weight: 3, fillColor: 'white', fillOpacity: 1, interactive: false }),
      spot: L.circleMarker([0, 0], { radius: 6, color: 'white', weight: 2, fillColor: INK, fillOpacity: 1, interactive: false }),
      fit() {
        const bounds = L.latLngBounds(latest.current.legs.flatMap(lineOf));
        if (bounds.isValid()) map.fitBounds(bounds, { paddingTopLeft: [40, 64], paddingBottomRight: [40, 40], maxZoom: 16, animate: false });
        else map.setView(latest.current.start || GERMANY, latest.current.start ? 13 : 6, { animate: false });
      },
    };
    live.current = state;
    if (sharedServer) map.attributionControl.addAttribution(ROUTING);
    state.fit();

    // Letting go of the line ends in a click, too, but sets no further point.
    const container = host.current, fresh = () => { state.dropped = false; };
    container.addEventListener('pointerdown', fresh, true);
    container.addEventListener('keydown', fresh, true);
    let last = null;
    map.on('click', event => {
      if (state.dropped) return;
      const now = event.originalEvent.timeStamp;
      // A double click means one point, not two at the same place.
      const twice = last && now - last.now < 350 && event.containerPoint.distanceTo(last.point) < 12;
      last = { now, point: event.containerPoint };
      if (!twice) latest.current.onAdd(event.latlng.wrap());
    });

    const observer = window.ResizeObserver ? new ResizeObserver(() => { if (container.clientWidth) map.invalidateSize({ pan: false }); }) : null;
    observer?.observe(container);
    return () => {
      observer?.disconnect();
      container.removeEventListener('pointerdown', fresh, true);
      container.removeEventListener('keydown', fresh, true);
      [...state.lines.values(), ...state.markers.values()].forEach(entry => entry.letGo?.());
      state.tiles.off();
      map.remove();
      live.current = null;
    };
  }, [sharedServer]);

  // Two fingers do on the phone. Turning it changes the layout, not the part of the map on show.
  useEffect(() => {
    if (phone) return undefined;
    const zoom = L.control.zoom({ position: 'topright', zoomInTitle: 'Karte vergrößern', zoomOutTitle: 'Karte verkleinern' }).addTo(live.current.map);
    return () => { zoom.remove(); };
  }, [phone, sharedServer]);

  /** What grabbable() needs to move a place on the route. around() tells what the place touches: { lines, before, after }. */
  const moving = (state, what, { around, follow, onDrop, onEnd }) => {
    let found;
    const end = () => {
      state.moving = null; state.dropped = true;
      state.map.getContainer().classList.remove('planner-moving');
      found.lines.forEach(entry => entry.fade(false));
      state.band.remove(); state.ring.remove();
      onEnd?.();
    };
    return {
      onTake() {
        state.moving = what;
        state.map.getContainer().classList.add('planner-moving');
        found = around();
        found.lines.forEach(entry => entry.fade(true));
        state.band.addTo(state.map);
      },
      onDrag(position) { state.band.setLatLngs([found.before, position, found.after].filter(Boolean)); follow(position); },
      onDrop(position) { end(); onDrop(position.wrap()); },
      onCancel: end,
    };
  };

  useEffect(() => {
    const state = live.current, { map, lines, ring } = state;
    const draw = leg => {
      const kind = stateOf(leg), positions = lineOf(leg), styles = kind === 'ready' ? [CASING, STYLES.ready] : [STYLES[kind]];
      const layers = styles.map(style => L.polyline(positions, style).addTo(map));
      const entry = {
        leg, kind, letGo: null,
        fade: faded => styles.forEach((style, index) => layers[index].setStyle({ opacity: faded ? 0.25 : style.opacity })),
        remove: () => { entry.letGo?.(); layers.forEach(layer => layer.remove()); },
      };
      if (kind !== 'ready') return entry;
      // The line is thin; an invisible wide one on top takes the pointer.
      const target = L.polyline(positions, { weight: 28, opacity: 0, className: 'planner-grab' }).addTo(map);
      layers.push(target);
      const show = position => ring.setLatLng(position).addTo(map);
      const element = target.getElement();
      element.addEventListener('pointermove', event => {
        if (event.pointerType !== 'mouse' || state.moving) return;
        const nearest = target.closestLayerPoint(map.mouseEventToLayerPoint(event));
        if (nearest) show(map.layerPointToLatLng(nearest));
      });
      element.addEventListener('pointerleave', () => { if (!state.moving) ring.remove(); });
      entry.letGo = grabbable(map, element, { hold: true, ...moving(state, entry, {
        around: () => ({ lines: [entry], before: startOf(entry.leg), after: endOf(entry.leg) }),
        follow: show,
        onDrop: position => latest.current.onInsert(entry.leg.from.id, position),
      }) });
      return entry;
    };
    const used = new Set();
    legs.forEach(leg => {
      let id = leg.key;
      while (used.has(id)) id += '+'; // the same way again, for example out and back twice
      used.add(id);
      const entry = lines.get(id);
      if (entry?.kind === stateOf(leg)) { entry.leg = leg; return; }
      entry?.remove();
      lines.set(id, draw(leg));
    });
    [...lines].forEach(([id, entry]) => { if (!used.has(id)) { entry.remove(); lines.delete(id); } });
  }, [legs, sharedServer]);

  useEffect(() => {
    const state = live.current, { map, lines, markers } = state;
    const create = pin => {
      const marker = L.marker(pin.position, { icon: L.divIcon({ className: 'planner-pin', html: '<span></span>', iconSize: null }) }).addTo(map);
      const entry = { pin, marker, element: marker.getElement(), remove: () => { entry.letGo(); marker.remove(); } };
      const select = () => latest.current.onSelect(entry.pin.id);
      marker.on('click', () => { if (!state.dropped) select(); });
      entry.element.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(); } });
      entry.letGo = grabbable(map, entry.element, moving(state, entry, {
        around() {
          const { ids } = entry.pin, all = [...lines.values()];
          const arriving = all.find(({ leg }) => ids.includes(leg.to.id)), leaving = all.find(({ leg }) => ids.includes(leg.from.id));
          return { lines: [arriving, leaving].filter(Boolean), before: arriving && startOf(arriving.leg), after: leaving && endOf(leaving.leg) };
        },
        follow: position => marker.setLatLng(position),
        onDrop: position => latest.current.onMove(entry.pin.id, position),
        onEnd: () => marker.setLatLng(entry.pin.position),
      }));
      return entry;
    };
    const used = new Set(pins.map(pin => pin.id));
    [...markers].forEach(([id, entry]) => { if (!used.has(id)) { entry.remove(); markers.delete(id); } });
    pins.forEach(pin => {
      const entry = markers.get(pin.id) || create(pin), { element } = entry;
      markers.set(pin.id, entry);
      entry.pin = pin;
      if (state.moving !== entry) entry.marker.setLatLng(pin.position);
      element.dataset.kind = pin.kind;
      element.firstChild.textContent = pin.text;
      element.title = `${pin.label}: ziehen zum Verschieben, klicken für mehr`;
      element.setAttribute('aria-label', pin.label);
      element.setAttribute('aria-pressed', pin.id === selectedId);
    });
  }, [pins, selectedId, sharedServer]);

  useEffect(() => {
    const { map, spot: marker } = live.current;
    if (spot) marker.setLatLng(spot).addTo(map); else marker.remove();
  }, [spot, sharedServer]);

  useEffect(() => { if (fitRequest) live.current.fit(); }, [fitRequest]);

  return <>
    <div ref={host} className="route-map planner-canvas" role="region" aria-label="Karte zum Planen der Route" />
    {tileError && <div className="route-note planner-tiles"><p role="status">Karte unvollständig geladen. <button type="button" onClick={() => { setTileError(false); live.current.tiles.redraw(); }}>Erneut laden</button></p></div>}
  </>;
}
