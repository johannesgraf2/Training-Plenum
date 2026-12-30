import { useEffect, useState } from 'react';

export const NOOP_PAGE = '/noop/embed';

// NOOP versions the HTML and its assets independently of the user's data.
// Check anonymously so a new snapshot cannot reset the open dashboard.
export default function useNoopVersion(frame, enabled = true) {
  const [version, setVersion] = useState();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let pending;
    async function check() {
      if (pending || document.hidden) return;
      const controller = new AbortController();
      pending = controller;
      const timer = setTimeout(() => controller.abort(), 4000);
      let next = null;
      let failed = false;
      try {
        const response = await fetch(NOOP_PAGE, {
          cache: 'no-store', credentials: 'omit', signal: controller.signal,
        });
        if (response.ok) next = response.headers.get('X-Noop-Version');
        else failed = response.status >= 500;
      } catch {
        failed = true;
      } finally {
        clearTimeout(timer);
        pending = null;
      }
      if (!active) return;
      // Avoid interrupting a login or a change to the selected night.
      const doc = frame.current?.contentDocument;
      if (doc?.querySelector('dialog[open], input:focus, textarea:focus, [contenteditable]:focus')) return;
      setOffline(failed);
      setVersion(next);
    }
    check();
    const timer = setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    return () => {
      active = false;
      pending?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [frame, enabled]);
  return { version, offline, unavailable: () => { setVersion(null); setOffline(true); } };
}
