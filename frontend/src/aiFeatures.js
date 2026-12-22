// The switch "AI-Features" is stored with the profile on the backend, so it applies on every device. The last known
// value is kept here as well: with AI off, nothing of the coach shows up before the profile has loaded.
const KEY = 'trainhub.ai';

export const aiOn = user => user?.aiEnabled !== false;
export const storedAi = () => { try { return window.localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const storeAi = on => { try { window.localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* Private mode: the profile decides once it has loaded. */ } };
