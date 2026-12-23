import { useCallback, useEffect, useMemo, useState } from 'react';
import { request } from './CoachChat';
import { legsOf, missingPoints, waysByKey } from './routePlan';

/** The ways of a plan. Missing ones are asked for in one request at a time; when the plan changes meanwhile, the next request
    covers whatever is missing by then. Ways once found stay known, so undoing needs no request.
    `problem` says why nothing came back; it goes away with the next change or with retry(). */
export default function useWays(apiBase, plan) {
  const [known, setKnown] = useState({});
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState(null);
  const legs = useMemo(() => legsOf(plan, known), [plan, known]);
  const problem = failure?.plan === plan ? failure.message : '';
  const remember = useCallback(ways => setKnown(current => ({ ...current, ...ways })), []);

  useEffect(() => {
    const points = missingPoints(legs);
    if (asking || problem || !points.length) return;
    setAsking(true);
    request(apiBase, '/api/routes/calculate', 'POST', { profile: plan.profile, points: points.map(({ lat, lng }) => [lat, lng]) })
      .then(answer => remember(waysByKey(plan.profile, points, answer.legs)))
      .catch(error => setFailure({ plan, message: error instanceof TypeError ? 'Der Server ist nicht erreichbar.' : error.message }))
      .then(() => setAsking(false));
  }, [apiBase, plan, legs, asking, problem, remember]);

  const retry = useCallback(() => setFailure(null), []);
  return { legs, problem, remember, retry };
}
