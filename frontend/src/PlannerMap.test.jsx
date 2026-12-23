import React, { StrictMode, act } from 'react';
import { createRoot } from 'react-dom/client';

// Real Leaflet on a map of 800 × 600; jsdom knows neither sizes nor what Leaflet looks for to draw with SVG.
window.SVGSVGElement.prototype.createSVGRect = () => ({});
const PlannerMap = require('./PlannerMap').default;

const START = [52.5, 13.4];
const points = [{ id: 1, lat: 52.5, lng: 13.38 }, { id: 2, lat: 52.5, lng: 13.42 }, { id: 3, lat: 52.51, lng: 13.42 }];
const way = (from, to) => ({ points: [[from.lat, from.lng, 30], [to.lat, to.lng, 30]], distance: 1000, seconds: 200 });
const leg = (from, to, result = way(from, to)) => ({ key: `${from.id}-${to.id}`, from, to, way: result });
const LEGS = [leg(points[0], points[1]), leg(points[1], points[2])];
const PINS = [['Start', 'start'], ['Punkt 1', 'via'], ['Ziel', 'finish']].map(([label, kind], index) => ({ id: points[index].id, ids: [points[index].id], position: [points[index].lat, points[index].lng], kind, text: label[0], label }));

let host, root, calls;
const sizes = { clientWidth: 800, clientHeight: 600 };
const original = Object.fromEntries(Object.keys(sizes).map(key => [key, Object.getOwnPropertyDescriptor(Element.prototype, key)]));
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  Object.entries(sizes).forEach(([key, value]) => Object.defineProperty(Element.prototype, key, { configurable: true, get: () => value }));
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  calls = { onAdd: jest.fn(), onInsert: jest.fn(), onMove: jest.fn(), onSelect: jest.fn() };
});
afterEach(() => {
  act(() => root.unmount()); host.remove(); jest.useRealTimers();
  Object.entries(original).forEach(([key, descriptor]) => Object.defineProperty(Element.prototype, key, descriptor));
  delete global.IS_REACT_ACT_ENVIRONMENT;
});
const show = props => act(() => root.render(<PlannerMap start={START} legs={LEGS} pins={PINS} {...calls} {...props} />));
const map = () => host.querySelector('.planner-canvas');
const line = index => host.querySelectorAll('.planner-grab')[index];
const pin = label => host.querySelector(`.planner-pin[aria-label="${label}"]`);
const fire = (target, type, [x, y], { pointerType = 'mouse', pointerId = 1 } = {}) => act(() => {
  target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }), { pointerType, pointerId, isPrimary: pointerId === 1 }));
});
const click = (target, at) => { fire(target, 'pointerdown', at); fire(target, 'pointerup', at); fire(target, 'click', at); };
const pull = (target, from, to, options) => { fire(target, 'pointerdown', from, options); fire(window, 'pointermove', to, options); };
/** Where a place in the window lies on the map, told by a click there. */
const placeAt = at => { calls.onAdd.mockClear(); click(map(), at); const place = calls.onAdd.mock.calls[0][0]; calls.onAdd.mockClear(); return place; };
const near = (a, b, digits = 6) => { expect(a.lat).toBeCloseTo(b.lat, digits); expect(a.lng).toBeCloseTo(b.lng, digits); };

test('a click sets a point there, a double click only one', () => {
  show({ legs: [], pins: [] });
  click(map(), [400, 300]);
  near(calls.onAdd.mock.calls[0][0], { lat: START[0], lng: START[1] }, 3);
  click(map(), [402, 301]);
  expect(calls.onAdd).toHaveBeenCalledTimes(1);
  click(map(), [600, 100]);
  expect(calls.onAdd).toHaveBeenCalledTimes(2);
  const { lat, lng } = calls.onAdd.mock.calls[1][0];
  expect(lat).toBeGreaterThan(52.5); expect(lng).toBeGreaterThan(13.4);
});

test('the line can be taken anywhere and put on another road', () => {
  show();
  pull(line(1), [420, 300], [440, 330]);
  expect(map().className).toContain('planner-moving');
  expect(calls.onInsert).not.toHaveBeenCalled();
  fire(window, 'pointermove', [500, 420]);
  fire(window, 'pointerup', [500, 420]);
  expect(calls.onInsert).toHaveBeenCalledTimes(1);
  // The new point belongs between the ends of the leg that was taken.
  expect(calls.onInsert.mock.calls[0][0]).toBe(2);
  expect(map().className).not.toContain('planner-moving');
  // The click that ends the pulling sets no point, the next one does.
  fire(map(), 'click', [500, 420]);
  expect(calls.onAdd).not.toHaveBeenCalled();
  near(calls.onInsert.mock.calls[0][1], placeAt([500, 420]));
});

test('a click on the line sets the next point, for the way back along it', () => {
  show();
  pull(line(0), [300, 300], [302, 301]);
  fire(window, 'pointerup', [302, 301]);
  fire(line(0), 'click', [302, 301]);
  expect(calls.onInsert).not.toHaveBeenCalled();
  expect(calls.onAdd).toHaveBeenCalledTimes(1);
});

test('Escape and a second finger put everything back', () => {
  show();
  pull(line(0), [300, 300], [330, 340]);
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
  expect(map().className).not.toContain('planner-moving');
  fire(window, 'pointerup', [330, 340]);
  pull(pin('Ziel'), [500, 200], [540, 240], { pointerType: 'touch' });
  expect(map().className).toContain('planner-moving');
  fire(map(), 'pointerdown', [100, 100], { pointerType: 'touch', pointerId: 2 });
  expect(map().className).not.toContain('planner-moving');
  fire(window, 'pointerup', [540, 240], { pointerType: 'touch' });
  expect(calls.onInsert).not.toHaveBeenCalled();
  expect(calls.onMove).not.toHaveBeenCalled();
});

test('a finger has to rest on the line; the target shows above it', () => {
  show();
  const target = placeAt([460, 360]);
  jest.useFakeTimers();
  const finger = { pointerType: 'touch' };
  // A swipe across the line moves the map.
  pull(line(0), [300, 300], [330, 340], finger);
  act(() => { jest.advanceTimersByTime(1000); });
  expect(map().className).not.toContain('planner-moving');
  fire(window, 'pointerup', [330, 340], finger);
  fire(line(0), 'pointerdown', [300, 300], finger);
  act(() => { jest.advanceTimersByTime(250); });
  expect(map().className).toContain('planner-moving');
  fire(window, 'pointermove', [460, 400], finger);
  fire(window, 'pointerup', [460, 400], finger);
  expect(calls.onInsert).toHaveBeenCalledTimes(1);
  near(calls.onInsert.mock.calls[0][1], target);
});

test('points can be moved, picked by click and by key', () => {
  show();
  pull(pin('Punkt 1'), [500, 300], [510, 200]);
  fire(window, 'pointerup', [520, 140]);
  fire(pin('Punkt 1'), 'click', [520, 140]);
  expect(calls.onSelect).not.toHaveBeenCalled();
  expect(calls.onAdd).not.toHaveBeenCalled();
  expect(calls.onMove).toHaveBeenCalledTimes(1);
  expect(calls.onMove.mock.calls[0][0]).toBe(2);
  near(calls.onMove.mock.calls[0][1], placeAt([520, 140]));
  click(pin('Ziel'), [500, 100]);
  expect(calls.onSelect).toHaveBeenLastCalledWith(3);
  act(() => { pin('Start').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  expect(calls.onSelect).toHaveBeenLastCalledWith(1);
  expect(calls.onAdd).not.toHaveBeenCalled();
  show({ selectedId: 3 });
  expect(pin('Ziel').getAttribute('aria-pressed')).toBe('true');
  expect(pin('Start').getAttribute('aria-pressed')).toBe('false');
});

test('a missing way is drawn but cannot be taken; the answer replaces it', () => {
  show({ legs: [leg(points[0], points[1], null), leg(points[1], points[2], { error: 'Kein Weg' })] });
  const drawn = () => [...host.querySelectorAll('.leaflet-overlay-pane path')].map(path => path.getAttribute('stroke-dasharray'));
  expect(drawn()).toEqual(['1 8', '8 8']);
  expect(line(0)).toBeUndefined();
  show();
  expect(host.querySelectorAll('.planner-grab')).toHaveLength(2);
  expect(drawn().filter(Boolean)).toEqual([]);
  show({ legs: [], pins: [] });
  expect(host.querySelectorAll('.leaflet-overlay-pane path, .planner-pin')).toHaveLength(0);
});

test('a line that goes away while it is being moved lets go', () => {
  show();
  pull(line(1), [420, 300], [440, 330]);
  show({ legs: LEGS.slice(0, 1), pins: PINS.slice(0, 2) });
  expect(map().className).not.toContain('planner-moving');
  fire(window, 'pointerup', [440, 330]);
  expect(calls.onInsert).not.toHaveBeenCalled();
});

test('credits belong to whoever finds the ways, and the phone zooms with two fingers', () => {
  const credits = () => host.querySelector('.leaflet-control-attribution').textContent, zoom = () => host.querySelector('.leaflet-control-zoom');
  act(() => root.render(<StrictMode><PlannerMap start={null} legs={[]} pins={[]} {...calls} /></StrictMode>));
  expect(host.querySelectorAll('.leaflet-control-attribution')).toHaveLength(1);
  expect(credits()).toContain('OpenStreetMap');
  expect(credits()).toContain('FOSSGIS');
  expect(host.querySelector('a[href="https://www.openstreetmap.org/fixthemap"]')).not.toBeNull();
  expect(zoom()).not.toBeNull();
  show({ sharedServer: false, phone: true });
  expect(credits()).toContain('OpenStreetMap');
  expect(credits()).not.toContain('FOSSGIS');
  expect(zoom()).toBeNull();
});
