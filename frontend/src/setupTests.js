// jsdom only logs "not implemented" for scrolling.
window.scrollTo = () => {};

// Each test starts in a fresh history entry. Remounts inside a test simulate a reload.
beforeEach(() => window.history.replaceState(null, '', '/'));
