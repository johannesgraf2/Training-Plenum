import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import WhoopSync, { bridgeUrl, calibrationText } from './WhoopSync';

const disconnected = { connected: false, reprocessing: false, rawRetentionDays: 30 };
const connected = {
  connected: true, syncRequested: false, reprocessing: false, hours: 12, dataThrough: '2026-10-14T05:10:00Z', lastError: null,
  stats: { records: 43200, undecoded: 3, lastHrAt: 1760418600, lastRrAt: 1760418600 },
  bridge: { online: true, lastSeen: '2026-10-14T05:12:00Z', strapConnected: true, strapName: 'WHOOP 4C0123', battery: { percent: 87.3, charging: false },
    realtimeHr: { bpm: 58 }, outboxFrames: 0, lastSyncAt: '2026-10-14T05:11:00Z', firmware: { harvard: '41.17.6.0' } },
  analytics: { computing: false, nights: 6, provisionalAt: 4, solidAt: 14, latest: {
    date: '2026-10-14', readiness: 72, band: 'green', confidence: 'provisional', hrv: 66, hrvBaseline: { mean: 60 }, rhr: 48.4,
    sleep: { minutes: 452, efficiency: 0.94 }, sleepDebtMinutes: 15, strain: { strain: 8.3 } } },
};
let host, root, originalFetch, current, onClose, noopVersion;
const response = (payload, ok = true) => ({ ok, json: async () => payload });

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  current = disconnected; onClose = jest.fn(); noopVersion = null;
  originalFetch = global.fetch;
  global.fetch = jest.fn(async (url, options = {}) => {
    if (url === '/noop/embed') {
      if (noopVersion === 'offline') return { ok: false, status: 502 };
      return { ok: Boolean(noopVersion), headers: { get: key => key === 'X-Noop-Version' ? noopVersion : null } };
    }
    if (url.includes('/api/whoop/dashboard?date=')) {
      const date = new URL(url).searchParams.get('date');
      const day = date === current.analytics.latest.date ? current.analytics.latest : null;
      return response({ date, day, history: [current.analytics.latest], timezone: 'Europe/Berlin',
        metrics: day ? { lightMin: 130, respRateBpm: 15.5 } : {}, periods: day ? [[1760418000, 1760419200]] : [],
        phases: day ? [[1760418000, 1760419200, 'light']] : [], workouts: [],
        pulse: day ? { start: 1760418000, end: 1760504400, mean: 61, points: [[1760418000, 58, 61, 65]] } : null });
    }
    if (url.endsWith('/api/whoop/token')) { current = connected; return response({ token: 'tok-123', status: { ...disconnected } }); }
    if (url.endsWith('/api/whoop/sync')) return response({ ...current, syncRequested: true });
    if (options.method === 'DELETE') { current = disconnected; return response(disconnected); }
    return response(current);
  });
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); global.fetch = originalFetch; delete global.IS_REACT_ACT_ENVIRONMENT; });

const render = () => act(async () => root.render(<WhoopSync apiBase="http://localhost:5000" onClose={onClose} />));
const button = text => Array.from(host.querySelectorAll('button')).find(b => b.textContent.trim() === text);
const click = text => act(async () => button(text).click());

test('walks through unpairing and shows the setup commands with the token once', async () => {
  await render();
  expect(host.textContent).toContain('Strap von der WHOOP-App trennen');
  await click('Token erzeugen');
  const [post] = global.fetch.mock.calls.filter(([url]) => url.endsWith('/token'));
  expect(post[1]).toEqual(expect.objectContaining({ method: 'POST', headers: { 'Content-Type': 'application/json' } }));
  const commands = Array.from(host.querySelectorAll('code')).map(code => code.textContent);
  expect(commands[0]).toBe('bash whoop-bridge/install-mac.sh');
  expect(commands[1]).toBe('~/.trainingplenum-whoop/venv/bin/python ~/.trainingplenum-whoop/app/bridge.py setup http://localhost:5000 tok-123');
});

test('shows bridge, strap and data status and requests a sync', async () => {
  current = connected;
  await render();
  expect(host.textContent).toContain('online');
  expect(host.textContent).toContain('verbunden (WHOOP 4C0123)');
  expect(host.textContent).toContain('87 %');
  expect(host.textContent).toContain('3 nicht dekodiert');
  expect(host.textContent).toContain('58 bpm');
  expect(host.textContent).toMatch(/Herzfrequenzzuletzt/);
  expect(host.textContent).toContain('Uhr des Straps–');
  expect(host.querySelector('code')).toBeNull();
  await click('Jetzt synchronisieren');
  expect(global.fetch).toHaveBeenCalledWith('http://localhost:5000/api/whoop/sync', expect.objectContaining({ method: 'POST' }));
  expect(button('Sync angefordert').disabled).toBe(true);
});

test('previews the latest night with readiness, HRV against its baseline and calibration', async () => {
  current = connected;
  await render();
  const night = host.querySelector('[aria-label="Letzte Nacht"]').textContent;
  expect(night).toContain('72 (grün, vorläufig)');
  expect(night).toContain('66 ms (+10 %)');
  expect(night).toContain('48 bpm');
  expect(night).toContain('7:32 h · 94 %');
  expect(night).toContain('0:15 h');
  expect(night).toContain('Vorläufig: 6/14 Nächte');
  expect(calibrationText(2)).toContain('2/4 Nächte');
  expect(calibrationText(20)).toContain('Verlässlich');
});

test('shows calibrating instead of a number before four nights', async () => {
  current = { ...connected, analytics: { ...connected.analytics, nights: 2, latest: { ...connected.analytics.latest, readiness: null, band: null, confidence: 'calibrating' } } };
  await render();
  expect(host.querySelector('[aria-label="Letzte Nacht"]').textContent).toContain('Readinesskalibriert…');
});

test('warns when the bridge has been offline for over a day', async () => {
  current = { ...connected, bridge: { ...connected.bridge, online: false, offlineHours: 30 } };
  await render();
  expect(host.querySelector('[role="alert"]').textContent).toContain('seit über 24 Stunden offline');
});

test('disconnects and optionally deletes the stored data', async () => {
  current = connected;
  await render();
  await click('Trennen…');
  await act(async () => Simulate.change(host.querySelector('.whoop-confirm input'), { target: { checked: true } }));
  await click('Trennen');
  expect(global.fetch).toHaveBeenCalledWith('http://localhost:5000/api/whoop?deleteData=1', { method: 'DELETE' });
  expect(host.textContent).toContain('Token erzeugen');
});

test('closes on Escape and builds the bridge URL from the API base', async () => {
  await render();
  await act(async () => Simulate.keyDown(host.querySelector('[role="dialog"]'), { key: 'Escape' }));
  expect(onClose).toHaveBeenCalled();
  expect(bridgeUrl('http://localhost:5000')).toBe('http://localhost:5000');
  expect(bridgeUrl('')).toBe(window.location.origin);
});

test('opens the current NOOP dashboard and can switch to the local snapshot and back', async () => {
  current = { ...connected, source: 'noop', snapshotAt: '2026-10-14T05:10:00Z' };
  noopVersion = 'before';
  await render();
  expect(global.fetch).toHaveBeenCalledWith('/noop/embed', expect.objectContaining({ credentials: 'omit', cache: 'no-store' }));
  expect(host.querySelector('iframe').getAttribute('src')).toBe('/noop/embed');
  expect(host.querySelector('iframe').hasAttribute('data-plenum-date')).toBe(false);
  expect(global.fetch.mock.calls.some(([url]) => url.includes('/api/whoop/dashboard'))).toBe(false);
  await click('Plēnum');
  expect(host.querySelector('iframe')).toBeNull();
  expect(host.querySelector('.wd-readout').textContent).toContain('61 bpm');
  await click('NOOP');
  const frame = host.querySelector('iframe');
  frame.contentDocument.write('<main id="app"></main><div id="overlay"></div>');
  await act(async () => Simulate.load(frame));
  const escape = () => frame.contentDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  escape();
  expect(onClose).not.toHaveBeenCalled();
  frame.contentDocument.querySelector('#overlay').hidden = true;
  escape();
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('only new NOOP versions reload the open view and an outage falls back to Plēnum', async () => {
  jest.useFakeTimers();
  try {
    current = { ...connected, source: 'noop', snapshotAt: '2026-10-14T05:10:00Z' };
    noopVersion = 'before';
    await render();
    const frame = () => host.querySelector('iframe');
    const before = frame();
    const check = () => act(async () => { jest.advanceTimersByTime(30000); });
    current = { ...current, snapshotAt: '2026-10-14T05:15:00Z' };
    await check();
    expect(frame()).toBe(before);
    noopVersion = 'after';
    before.contentDocument.write('<dialog open></dialog>');
    await check();
    expect(frame()).toBe(before);
    before.contentDocument.querySelector('dialog').remove();
    await check();
    expect(frame()).not.toBe(before);
    expect(frame()).not.toBeNull();
    noopVersion = 'offline';
    await check();
    expect(frame()).toBeNull();
    expect(host.textContent).toContain('Plēnum zeigt die lokale Kopie');
    expect(host.querySelector('.wd-readout')).not.toBeNull();
    noopVersion = 'online';
    await act(async () => document.dispatchEvent(new Event('visibilitychange')));
    expect(frame()).not.toBeNull();
    expect(host.textContent).not.toContain('Plēnum zeigt die lokale Kopie');
  } finally { jest.useRealTimers(); }
});

test('shows the read-only NOOP snapshot and separates calculated readiness from missing recovery', async () => {
  current = { source: 'noop', connected: true, snapshotAt: '2026-10-14T05:10:00Z', days: 42,
    device: { model: '5.0 MG', bpm: 75, lastHrAt: 1791954600, batteryPercent: 80 },
    analytics: { ...connected.analytics, latest: { ...connected.analytics.latest, source: 'noop',
      noopRecovery: null, sleepPerformance: 89.6, steps: 4200 } } };
  await render();
  expect(host.textContent).toContain('WHOOP 5.0 MG');
  expect(host.textContent).toContain('75 bpm');
  expect(host.textContent).toContain('Readiness72');
  expect(host.textContent).toContain('Recovery aus NOOP–');
  expect(host.textContent).toContain('Schlafleistung90 %');
  expect(host.textContent).not.toContain('Bridge');
  expect(button('Jetzt synchronisieren')).toBeUndefined();
  expect(button('Trennen…')).toBeUndefined();
});

test('NOOP dashboard follows the selected day, keeps missing dates empty and switches trend ranges', async () => {
  current = { source: 'noop', connected: true, snapshotAt: '2026-10-14T05:10:00Z', today: '2026-10-14',
    analytics: { latest: { ...connected.analytics.latest, noopRecovery: 82, sleepPerformance: 92 } } };
  await render();
  const rings = () => host.querySelectorAll('.wd-ring');
  expect(rings()).toHaveLength(3);
  expect(rings()[1].textContent).toContain('82%');
  expect(rings()[1].querySelector('.wd-compact').textContent).toBe('HFV 66 ms');
  expect(rings()[1].querySelector('.wd-pair').textContent).toBe('HFV66 ms');
  expect(host.querySelector('.wd-readout').textContent).toContain('61 bpm');
  expect(host.querySelectorAll('.wd-lane i')).toHaveLength(1);
  await act(async () => rings()[1].click());
  expect(host.querySelectorAll('.wd-bars button')).toHaveLength(7);
  await click('30 Tage');
  expect(host.querySelectorAll('.wd-bars button')).toHaveLength(30);
  await act(async () => host.querySelector('[aria-label="Vorheriger Tag"]').click());
  expect(host.querySelector('input[type=date]').value).toBe('2026-10-13');
  expect(host.textContent).toContain('Keine Tageswerte');
  expect(host.querySelector('.wd-plot')).toBeNull();
  expect(rings()[1].textContent).not.toContain('82%');
  await click('Heute');
  expect(host.querySelector('.wd-plot')).not.toBeNull();
  expect(host.querySelector('[aria-label="Nächster Tag"]').disabled).toBe(true);
});

test('missing NOOP copy never invites a second Bluetooth pairing', async () => {
  current = { source: 'noop', connected: false, lastError: 'Kopie nicht lesbar' };
  await render();
  expect(host.querySelector('[role="alert"]').textContent).toContain('Kopie nicht lesbar');
  expect(button('Token erzeugen')).toBeUndefined();
  expect(host.textContent).not.toContain('Strap von der WHOOP-App trennen');
});
