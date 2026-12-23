const MOVE = 4; // pixels before a pressed mouse takes hold
const HOLD = 220; // ms a finger rests on the line before it takes hold
const SLIP = 8; // pixels a resting finger may move
const LIFT = 40; // pixels above the finger, so the street stays visible that it is put on

/** Something on the map that can be taken and put elsewhere, by mouse, pen or finger. With `hold` a finger has to rest on it first,
    so that a swipe across it still moves the map. Escape, a second finger or a cancelled touch put it back.
    onTake() comes first, then onDrag(position), and at the end onDrop(position) or onCancel(). Returns a function that lets go. */
export function grabbable(map, element, { hold = false, onTake, onDrag, onDrop, onCancel }) {
  let letGo = () => {};
  let running = false;
  element.addEventListener('pointerdown', down => {
    if (running || down.button > 0 || down.isPrimary === false) return;
    const finger = down.pointerType === 'touch', waits = hold && finger, slack = finger ? SLIP : MOVE;
    const place = event => map.mouseEventToLatLng({ clientX: event.clientX, clientY: event.clientY - (finger ? LIFT : 0) });
    const moved = event => Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) >= slack;
    const other = event => event.pointerId !== down.pointerId;
    let held = false, last = down, timer = null;

    const take = () => {
      held = true;
      map.dragging.disable();
      // Keeps following a mouse that leaves the window; the pointer may be gone by now.
      try { map.getContainer().setPointerCapture?.(down.pointerId); } catch { /* goes on without */ }
      if (finger) navigator.vibrate?.(15);
      onTake();
      onDrag(place(last));
    };
    const finish = () => {
      clearTimeout(timer);
      Object.entries(listeners).forEach(([type, listener]) => window.removeEventListener(type, listener, true));
      map.dragging.enable();
      running = false;
      letGo = () => {};
    };
    const cancel = () => { const back = held; finish(); if (back) onCancel(); };
    const listeners = {
      pointermove: event => {
        if (other(event)) return;
        last = event;
        if (held) onDrag(place(event));
        else if (moved(event)) { if (waits) finish(); else take(); }
      },
      pointerup: event => {
        if (other(event)) return;
        if (held && moved(event)) { finish(); onDrop(place(event)); } else cancel();
      },
      pointercancel: event => { if (!other(event)) cancel(); },
      pointerdown: event => { if (other(event)) cancel(); },
      keydown: event => { if (event.key === 'Escape' && held) { event.stopPropagation(); cancel(); } },
      // A long touch would open the menu of the browser.
      contextmenu: event => event.preventDefault(),
    };

    running = true;
    letGo = cancel;
    Object.entries(listeners).forEach(([type, listener]) => window.addEventListener(type, listener, true));
    if (waits) timer = setTimeout(take, HOLD); else map.dragging.disable();
  });
  return () => letGo();
}
