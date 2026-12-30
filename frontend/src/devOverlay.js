// Brave on iOS can run its reader probe without the Firefox bridge. WebKit
// attributes the injected script to the document, even on a working page.
function filterReaderProbe(event) {
  if (event.filename && event.filename.split('#')[0] !== window.location.href.split('#')[0]) return;
  const cause = event.error ?? event.reason;
  const message = typeof cause === 'string' ? cause : cause?.message || event.message;
  if (typeof message !== 'string') return;
  const text = message.replace(/^(?:Uncaught )?(?:ReferenceError|TypeError):\s*/, '');
  if (text === "Can't find variable: __firefox__" ||
      text === "undefined is not an object (evaluating 'window.__firefox__.reader')") {
    // Leave the browser's default console reporting intact.
    event.stopImmediatePropagation();
  }
}

export function installDevOverlayFilter(target = window) {
  // Capture runs before the dev server's already registered bubble listeners.
  target.addEventListener('error', filterReaderProbe, true);
  target.addEventListener('unhandledrejection', filterReaderProbe, true);
  return () => {
    target.removeEventListener('error', filterReaderProbe, true);
    target.removeEventListener('unhandledrejection', filterReaderProbe, true);
  };
}
