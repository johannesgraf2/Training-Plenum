// Focusing a field on a phone opens the keyboard and hides half the dialog, so fields are only focused automatically with a mouse.
export const isTouch = () => !!window.matchMedia?.('(pointer: coarse)')?.matches;
