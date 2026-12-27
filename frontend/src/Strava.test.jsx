import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { StravaConnection, StravaUpload } from './Strava';
import { request } from './request';

jest.mock('./request', () => ({ request: jest.fn() }));

const activity = { id: 'run', date: '2026-03-05T18:24:30Z', source: '.fit', originalFileUrl: '/file' };
let host, root;
beforeEach(() => {
  jest.useFakeTimers();
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  root = createRoot(host);
  request.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  delete global.IS_REACT_ACT_ENVIRONMENT;
  jest.useRealTimers();
});

test('connect in a new tab, refresh on return and disconnect', async () => {
  request.mockResolvedValueOnce({ connectUrl: '/api/strava/connect' }).mockResolvedValueOnce({ connected: true, athleteId: 7 })
    .mockResolvedValueOnce({ connected: false });
  await act(async () => root.render(<StravaConnection apiBase="" />));
  expect(host.querySelector('a').target).toBe('_blank');
  await act(async () => window.dispatchEvent(new Event('focus')));
  expect(host.textContent).toContain('Strava-Konto 7');
  await act(async () => host.querySelector('button').click());
  expect(request).toHaveBeenLastCalledWith('', '/api/strava', 'DELETE');
  expect(host.textContent).not.toContain('Strava-Konto 7');
});

test('only an explicit click starts one upload, then GET checks processing', async () => {
  request.mockResolvedValueOnce({ pending: true }).mockResolvedValueOnce({ activityId: '44' });
  await act(async () => root.render(<StravaUpload activity={activity} apiBase="" />));
  expect(request).not.toHaveBeenCalled();
  await act(async () => { const send = host.querySelector('button'); send.click(); send.click(); });
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith('', '/api/strava/activities/run', 'POST', { retry: false });
  await act(async () => jest.advanceTimersByTime(2000));
  expect(request).toHaveBeenLastCalledWith('', '/api/strava/activities/run');
  expect(host.querySelector('a').href).toBe('https://www.strava.com/activities/44');
  expect(host.querySelector('button')).toBeNull();
});

test('a duplicate links to the existing activity and blocks another upload', async () => {
  request.mockRejectedValueOnce({ message: 'Duplikat', data: { activityId: '55' } });
  await act(async () => root.render(<StravaUpload activity={activity} apiBase="" />));
  await act(async () => host.querySelector('button').click());
  expect(host.querySelector('[role=alert]').textContent).toBe('Duplikat');
  expect(host.querySelector('a').href).toBe('https://www.strava.com/activities/55');
  expect(host.querySelector('button')).toBeNull();
});
