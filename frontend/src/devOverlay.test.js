import { installDevOverlayFilter } from './devOverlay';

const missing = "Can't find variable: __firefox__";
const reader = "undefined is not an object (evaluating 'window.__firefox__.reader')";
const errorEvent = (error, filename = window.location.href) => new ErrorEvent('error', {
  error, message: String(error), filename, lineno: 1, colno: 12, cancelable: true,
});
const rejection = reason => Object.assign(new Event('unhandledrejection', { cancelable: true }), { reason });

let target, overlay, dispose;
beforeEach(() => {
  target = new EventTarget();
  overlay = jest.fn();
  target.addEventListener('error', overlay);
  target.addEventListener('unhandledrejection', overlay);
  dispose = installDevOverlayFilter(target);
});
afterEach(() => dispose());

test('the two iOS reader failures do not open the overlay or cancel console reporting', () => {
  window.history.replaceState(null, '', '/#activity/ride');
  const documentUrl = window.location.origin + '/';
  for (const event of [
    errorEvent(new ReferenceError(missing), documentUrl),
    errorEvent(new TypeError(reader), documentUrl),
    new ErrorEvent('error', { message: 'TypeError: ' + reader, cancelable: true }),
    rejection(new TypeError(reader)),
  ]) {
    expect(target.dispatchEvent(event)).toBe(true);
  }
  expect(overlay).not.toHaveBeenCalled();
});

test('app errors, other reader errors and unrelated promise failures still reach the overlay', () => {
  for (const event of [
    errorEvent(new ReferenceError(missing), window.location.origin + '/static/js/bundle.js'),
    errorEvent(new ReferenceError("Can't find variable: workout")),
    errorEvent(new TypeError("undefined is not an object (evaluating 'window.reader')")),
    rejection(new Error('Failed to load __firefox__ settings')),
    rejection(null),
  ]) {
    target.dispatchEvent(event);
    expect(overlay).toHaveBeenLastCalledWith(event);
  }
});

test('hot reload can remove the filter for both runtime events', () => {
  dispose();
  target.dispatchEvent(errorEvent(new ReferenceError(missing)));
  target.dispatchEvent(rejection(reader));
  expect(overlay).toHaveBeenCalledTimes(2);
});
