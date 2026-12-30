import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import L from 'leaflet';
import RouteMap from './RouteMap';
import ActivityDetail from './ActivityDetail';

jest.mock('leaflet', () => ({
  map: jest.fn(), tileLayer: jest.fn(), polyline: jest.fn(), marker: jest.fn(), circleMarker: jest.fn(),
  divIcon: jest.fn(), latLngBounds: jest.fn(),
}));

let host, root;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.clearAllMocks();
  const layer = () => ({ addTo: jest.fn().mockReturnThis(), on: jest.fn().mockReturnThis(), off: jest.fn(), bindTooltip: jest.fn().mockReturnThis(), setLatLng: jest.fn(), setStyle: jest.fn(), redraw: jest.fn() });
  L.map.mockImplementation(() => ({ zoomControl: { setPosition: jest.fn() }, fitBounds: jest.fn(), invalidateSize: jest.fn(), remove: jest.fn(), panTo: jest.fn(), setView: jest.fn() }));
  [L.tileLayer, L.polyline, L.marker, L.circleMarker].forEach(mock => mock.mockImplementation(layer));
  L.divIcon.mockImplementation(value => value);
  L.latLngBounds.mockImplementation(() => ({ getCenter: () => ({ lat: 48, lng: 9 }) }));
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  delete global.IS_REACT_ACT_ENVIRONMENT;
});

test('without GPS there is no map and no request for one', () => {
  act(() => root.render(<RouteMap data={[{ time: 0, hr: 120 }]} />));
  expect(host.innerHTML).toBe('');
  expect(L.map).not.toHaveBeenCalled();
  expect(L.tileLayer).not.toHaveBeenCalled();
});

test('the compact map keeps attribution, follows playback and refits to its card', () => {
  const data = [{ lat: 48, lng: 9, time: 0 }, { lat: 48.001, lng: 9.001, time: 10 }];
  act(() => root.render(<RouteMap compact data={data} />));
  const map = L.map.mock.results[0].value;
  expect(L.map.mock.calls[0][1]).toMatchObject({ attributionControl: true, zoomControl: false });
  expect(host.querySelector('.route-buttons')).toBeNull();
  expect(L.marker).not.toHaveBeenCalled();
  act(() => root.render(<RouteMap compact data={data} selectedRecord={data[1]} />));
  expect(L.circleMarker.mock.results[0].value.setLatLng).toHaveBeenLastCalledWith([48.001, 9.001]);
  const fits = map.fitBounds.mock.calls.length;
  act(() => window.dispatchEvent(new Event('resize')));
  expect(map.fitBounds).toHaveBeenCalledTimes(fits + 1);
  expect(L.map).toHaveBeenCalledTimes(1);
});

test('route map follows the selected record without reinitializing and cleans up on navigation', () => {
  const data = [{ lat: 48, lng: 9, time: 0, speed: 0, hr: 120, power: 0 }, { lat: 48.001, lng: 9.001, time: 8, speed: 25.5, hr: 142, power: 210 }];
  act(() => root.render(<RouteMap data={data} />));
  const map = L.map.mock.results[0].value;
  const marker = L.circleMarker.mock.results[0].value;
  expect(L.tileLayer.mock.calls[0][0]).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
  expect(L.tileLayer.mock.calls[0][1].attribution).toContain('openstreetmap.org/copyright');
  // The map stands alone: no help text and no repeated values.
  expect(host.textContent).toBe('');
  act(() => root.render(<RouteMap data={data} selectedRecord={data[1]} />));
  expect(marker.setLatLng).toHaveBeenLastCalledWith([48.001, 9.001]);
  expect(L.map).toHaveBeenCalledTimes(1);
  act(() => root.render(<RouteMap data={[]} />));
  expect(map.remove).toHaveBeenCalledTimes(1);
});

test('the map can be enlarged and always shows the whole route afterwards', () => {
  act(() => root.render(<RouteMap data={[{ lat: 48, lng: 9, time: 0 }, { lat: 48.001, lng: 9.001, time: 8 }]} />));
  const map = L.map.mock.results[0].value;
  const button = label => host.querySelector(`[aria-label="${label}"]`);
  act(() => button('Karte vergrößern').click());
  expect(host.querySelector('.route-card-expanded')).not.toBeNull();
  expect(map.fitBounds).toHaveBeenCalledTimes(2);
  act(() => button('Gesamte Strecke zeigen').click());
  expect(map.fitBounds).toHaveBeenCalledTimes(3);
  act(() => button('Karte verkleinern').click());
  expect(host.querySelector('.route-card-expanded')).toBeNull();
});

const activityWith = (timeSeries, id = 'ride') => ({ id, date: '2026-09-21T17:57:30Z', sport: 'ride', title: 'Test ride', timeSeries });
function pickMoment(share) {
  const slider = host.querySelector('[role="slider"]');
  slider.getBoundingClientRect = () => ({ left: 100, width: 800 });
  act(() => slider.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 100 + share * 800 })));
}

test('the pointer over the curves moves the route marker by active time and preserves map controls', () => {
  const data = [0, 8, 100].map((time, index) => ({ time, lat: 48 + index * 0.001, lng: 9 + index * 0.001, hr: 120 + index, power: index * 100, speed: index * 10, cadence: index * 40, elevation: 300 + index }));
  act(() => root.render(<ActivityDetail activity={{ ...activityWith(data), fitDetails: { timerSeconds: 100, elapsedSeconds: 100 } }} />));
  const marker = L.circleMarker.mock.results[0].value;
  // 10% of the time axis is near the second record, not the first 10% of samples.
  pickMoment(.1);
  expect(marker.setLatLng).toHaveBeenLastCalledWith([48.001, 9.001]);
  pickMoment(1);
  expect(marker.setLatLng).toHaveBeenLastCalledWith([48.002, 9.002]);
  pickMoment(0);
  expect(marker.setLatLng).toHaveBeenLastCalledWith([48, 9]);
  expect(host.querySelector('.timeline-value strong').textContent).toBe('0 W');
  act(() => Simulate.change(host.querySelector('.os-replay input'), { target: { value: '10' } }));
  expect(marker.setLatLng).toHaveBeenLastCalledWith([48.001, 9.001]);
  expect(host.querySelector('.timeline-value strong').textContent).toBe('100 W');
  expect(L.map).toHaveBeenCalledTimes(1);
});

test('a missing GPS fix hides the marker until a recorded position is selected', () => {
  const data = [{ time: 0, hr: 120, lat: 48, lng: 9 }, { time: 50, hr: 130 }, { time: 100, hr: 140, lat: 48.001, lng: 9.001 }];
  act(() => root.render(<ActivityDetail activity={{ ...activityWith(data), fitDetails: { timerSeconds: 100, elapsedSeconds: 100 } }} />));
  const marker = L.circleMarker.mock.results[0].value;
  pickMoment(.5);
  expect(marker.setStyle).toHaveBeenLastCalledWith({ opacity: 0, fillOpacity: 0 });
  pickMoment(1);
  expect(marker.setStyle).toHaveBeenLastCalledWith({ opacity: 1, fillOpacity: 1 });
  expect(marker.setLatLng).toHaveBeenLastCalledWith([48.001, 9.001]);
});

test('switching activities clears the selection and starts the new route at its own first point', () => {
  act(() => root.render(<ActivityDetail activity={activityWith([{ time: 0, hr: 120, lat: 48, lng: 9 }, { time: 100, hr: 140, lat: 48.001, lng: 9.001 }])} />));
  const oldMap = L.map.mock.results[0].value;
  pickMoment(1);
  act(() => root.render(<ActivityDetail activity={activityWith([{ time: 0, hr: 80, lat: 49, lng: 10 }], 'new-ride')} />));
  expect(oldMap.remove).toHaveBeenCalledTimes(1);
  expect(L.circleMarker.mock.results[1].value.setLatLng).toHaveBeenLastCalledWith([49, 10]);
  expect(host.querySelector('.scrubber i')).toBeNull();
});

test('tile failures leave the GPS view usable and offer a retry', () => {
  act(() => root.render(<RouteMap data={[{ lat: 48, lng: 9, time: 0 }]} />));
  const tiles = L.tileLayer.mock.results[0].value;
  const errorHandler = tiles.on.mock.calls.find(([event]) => event === 'tileerror')[1];
  act(() => errorHandler());
  expect(host.textContent).toContain('Karte unvollständig geladen');
  act(() => Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Erneut laden').click());
  expect(tiles.redraw).toHaveBeenCalledTimes(1);
  expect(host.querySelector('[role="status"]')).toBeNull();
});

test('the phone map keeps the route clear of the sheet, refits when it moves and names a tapped point', () => {
  const data = [{ lat: 48, lng: 9, time: 0, hr: 120 }, { lat: 48.001, lng: 9.001, time: 8, hr: 142, distance: 1500 }];
  act(() => root.render(<RouteMap phone data={data} />));
  const map = L.map.mock.results[0].value;
  Object.defineProperty(host.querySelector('.route-map'), 'clientHeight', { value: 820 });
  expect(host.querySelector('.phone-map-point')).toBeNull();
  expect(map.fitBounds).toHaveBeenCalledTimes(1);
  act(() => root.render(<RouteMap phone data={data} full />));
  expect(map.fitBounds.mock.calls[1][1].paddingBottomRight).toEqual([32, 52]);
  act(() => root.render(<RouteMap phone data={data} selectedRecord={data[1]} />));
  expect(map.fitBounds.mock.calls[2][1].paddingBottomRight[1]).toBeCloseTo(52 + 820 * (1 - 38 / 82));
  expect(host.querySelector('.phone-map-point').textContent).toBe('1,5 km · 142 bpm');
  expect(L.map).toHaveBeenCalledTimes(1);
});
