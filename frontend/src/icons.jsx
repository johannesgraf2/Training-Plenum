import React from 'react';

// Line icons drawn with currentColor, so they follow the surrounding text color and theme.
const PATHS = {
  tiles: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  heart: <path d="M12 21 3.8 13A5.9 5.9 0 0 1 12 4.7 5.9 5.9 0 0 1 20.2 13ZM3 12h5l2-4 3 8 2-4h6" />,
  flag: <path d="M5 21V4c6-5 9 4 15 0v10c-6 4-9-5-15 0" />,
  journal: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 3v18m4-13h4m-4 4h3" /></>,
  trend: <path d="M3 4v16h18M7 15l4-5 3 2 6-7m-5 0h5v5" />,
  play: <path d="M6 4v16l13-8Z" fill="currentColor" />,
  pause: <path d="M8 5v14m8-14v14" strokeWidth="4" />,
  battery: <><rect x="2" y="6" width="18" height="12" rx="2" /><path d="M23 10v4M5 9h9v6H5Z" fill="currentColor" /></>,
  ride: <><circle cx="5.5" cy="16.5" r="3.5" /><circle cx="18.5" cy="16.5" r="3.5" /><path d="M5.5 16.5 9 9h6l3.5 7.5M9 9l3 7.5h1M15 9l-1-3h-2" /></>,
  run: <><circle cx="14" cy="4.5" r="1.8" /><path d="M7 21l3-5 3 2v3M5 12l3-3 4 1 2 3 3 1M10 16l2-6" /></>,
  swim: <><circle cx="16" cy="6" r="1.8" /><path d="M3 18c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0M6 14l5-4 3 3M11 10l-2-3" /></>,
  activity: <path d="M3 12h4l3-7 4 14 3-7h4" />,
  moon: <><path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5Z" /><path d="M18 3.5v3M16.5 5h3" /></>,
  pin: <><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.5 2.5L16 9.5" /></>,
  flame: <path d="M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 3 3 5" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  download: <path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 20h14" />,
  hoch: <path d="M12 19V5m0 0-5 5m5-5 5 5" />,
  runter: <path d="M12 5v14m0 0 5-5m-5 5-5-5" />,
  links: <path d="m15 6-6 6 6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4Z" /><circle cx="12" cy="13" r="3.5" /></>,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  unlock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.5-2" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8 3v4M16 3v4" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  up: <path d="m6 15 6-6 6 6" />,
  auswahl: <path d="m8 9 4-4 4 4M8 15l4 4 4-4" />,
  haken: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  home: <path d="M4 11 12 4l8 7v9h-5v-6H9v6H4Z" />,
  chart: <path d="M4 20V4M4 20h16M8.5 16v-5M13 16V7M17.5 16v-3" />,
  elevation: <path d="M2 19 8 9l3 4 5-9 6 15Z" />,
  coach: <><path d="M4 5h16v11H11l-4 4v-4H4Z" /><path d="M8 9h8M8 12h5" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  watch: <><circle cx="12" cy="12" r="5.5" /><path d="M9 7 9.700 3h4.600L15 7M9 17l.7 4h4.600l.7-4M12 9.500V12l1.500 1" /></>,
  band: <><path d="M7 4h10v16H7ZM7 9h10M7 15h10" /></>,
  link: <path d="M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  more: <path strokeWidth="2.8" d="M5 12h.01M12 12h.01M19 12h.01" />,
  fit: <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />,
  list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  expand: <path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  leiste: <><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M9.500 5v14" /></>,
  user: <><circle cx="12" cy="8.500" r="3.500" /><path d="M5 20c.8-3.600 3.500-5.500 7-5.500s6.200 1.900 7 5.500" /></>,
  down: <path d="m6 9 6 6 6-6" />,
  route: <><circle cx="6" cy="18.5" r="2.5" /><circle cx="18" cy="5.5" r="2.5" /><path d="M8.5 18.5H16a3.25 3.25 0 0 0 0-6.5H8a3.25 3.25 0 0 1 0-6.5h7.5" /></>,
  undo: <path d="M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3" />,
  redo: <path d="m16 5 4 4-4 4M20 9H10a5.5 5.5 0 0 0 0 11h3" />,
  reverse: <path d="M7 4v16m0 0-3.5-3.5M7 20l3.5-3.5M17 20V4m0 0-3.5 3.5M17 4l3.5 3.5" />,
  loop: <path d="M19 12a7 7 0 1 1-2.5-5.4M17 3v4h-4" />,
};

export function Icon({ name, size = 18, label, className }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" role={label ? 'img' : undefined}
    aria-label={label} aria-hidden={label ? undefined : 'true'}>{PATHS[name]}</svg>;
}

export const sportIcon = sport => (PATHS[sport] ? sport : 'activity');
