import React, { createContext, useContext, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const LAYOUT = 'trainhub-layout';
const OsRoot = createContext(null);

export function useLayout() {
  const [plenum, setPlenum] = useState(() => {
    try { return localStorage.getItem(LAYOUT) !== 'classic'; } catch { return true; }
  });
  return [plenum, enabled => {
    setPlenum(enabled);
    try { localStorage.setItem(LAYOUT, enabled ? 'plenum' : 'classic'); } catch { /* use the current tab */ }
  }];
}

export function AppShell({ os, className, children, ...props }) {
  const root = useRef(null);
  return <OsRoot.Provider value={os ? root : null}>
    <div ref={root} className={className + (os ? ' plenum-os os-theme' : '')} {...props}>{children}</div>
  </OsRoot.Provider>;
}

export function usePlenum() {
  return useContext(OsRoot) !== null;
}

// A fixed dialog inside a blurred card would be clipped and positioned against the card.
// Hoist it to the same themed root as the dock without changing its React event handlers.
export function FloatingLayer({ children, fallback }) {
  const root = useContext(OsRoot);
  const target = root?.current || fallback;
  return target ? createPortal(children, target) : children;
}
