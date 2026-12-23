import React, { useCallback, useEffect, useState } from 'react';
import { request } from './CoachChat';
import RouteList from './RouteList';
import RoutePlanner from './RoutePlanner';

/** The page "Routen": the saved routes, or the one being planned. `open` is null or { key, id, name }, with id null for a new route. */
export default function Routes({ apiBase, phone, visible, open, leaveRequest, onOpen, onToast }) {
  const [routes, setRoutes] = useState(null);
  const [error, setError] = useState('');
  // Where the map opens and how fast the athlete usually is; without an answer planning works all the same.
  const [start, setStart] = useState(null);
  const load = useCallback(() => { setError(''); request(apiBase, '/api/routes').then(setRoutes).catch(problem => setError(problem.message)); }, [apiBase]);
  // Every time the list comes up: a route may have been planned on another device meanwhile.
  useEffect(() => { if (visible && !open) load(); }, [visible, open, load]);
  useEffect(() => {
    let active = true;
    request(apiBase, '/api/routes/start').catch(() => ({ position: null, speed: null, sharedServer: true })).then(data => { if (active) setStart(data); });
    return () => { active = false; };
  }, [apiBase]);

  if (!open) return <RouteList routes={routes} error={error} speed={start?.speed} phone={phone} onOpen={onOpen} onNew={() => onOpen({})} onReload={load} />;
  const others = id => (routes || []).filter(route => route.id !== id);
  return <RoutePlanner key={open.key} apiBase={apiBase} id={open.id} start={start} phone={phone} visible={visible} leaveRequest={leaveRequest}
    onSaved={row => { setRoutes([row, ...others(row.id)]); onOpen({ ...open, name: row.name }); onToast('Route gespeichert.'); }}
    onDeleted={id => { setRoutes(others(id)); onOpen(null); onToast('Route gelöscht.'); }}
    onClose={() => onOpen(null)} />;
}
