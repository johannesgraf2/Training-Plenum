import { useEffect, useState } from 'react';

const BATCH = 40;

/** Fetch only the visible recordings, in batches below the API limit of 50. */
export default function useActivityPreviews(apiBase, activities, user) {
  // Load and zone colours depend on FTP and HFmax; changed values fetch the previews again.
  const stamp = `${user?.ftp}|${user?.maxHr}`;
  const [loaded, setLoaded] = useState({ stamp, previews: {} });
  const previews = loaded.stamp === stamp ? loaded.previews : {};

  const wanted = activities.map(a => a.id).filter(id => !(id in previews)).slice(0, BATCH).join(',');
  useEffect(() => {
    if (!wanted) return undefined;
    let active = true;
    const store = data => { if (active) setLoaded(current => ({ stamp, previews: { ...(current.stamp === stamp ? current.previews : {}), ...Object.fromEntries(wanted.split(',').map(id => [id, data[id] || null])) } })); };
    // Without previews the list still shows every stored value.
    fetch(`${apiBase}/api/activities/previews?ids=${encodeURIComponent(wanted)}`).then(response => (response.ok ? response.json() : {})).then(store, () => store({}));
    return () => { active = false; };
  }, [apiBase, wanted, stamp]);

  return previews;
}
