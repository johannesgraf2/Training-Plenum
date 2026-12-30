import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import Select from './Select';
import { openOptions } from './testControls';

let container, root, onChange;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.appendChild(container);
  root = createRoot(container); onChange = jest.fn();
});
afterEach(() => { act(() => root.unmount()); container.remove(); delete global.IS_REACT_ACT_ENVIRONMENT; });
const render = (props = {}) => act(() => root.render(<Select aria-label="Sportart" value="ride" onChange={onChange} {...props}>
  <option value="run">Laufen</option><option value="ride">Radfahren</option><option value="row" disabled>Rudern</option>
  <optgroup label="Wasser"><option value="swim">Schwimmen</option></optgroup>
</Select>));
const box = () => container.querySelector('[role="combobox"]');
const list = () => document.querySelector('[role="listbox"]');
const active = () => list().querySelector('[data-active="true"]').textContent;
const press = key => act(() => { box().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });

test('shows the current value and reports a clicked option like a native select', () => {
  render();
  expect(box().textContent).toBe('Radfahren');
  const options = openOptions(box());
  expect(options.map(o => o.textContent)).toEqual(['Laufen', 'Radfahren', 'Rudern', 'Schwimmen']);
  expect(options[1].getAttribute('aria-selected')).toBe('true');
  expect(list().textContent).toContain('Wasser');
  act(() => options[2].click()); // disabled
  expect(onChange).not.toHaveBeenCalled();
  act(() => options[3].click());
  expect(onChange.mock.calls[0][0].target.value).toBe('swim');
  expect(list()).toBeNull();
});

test('works with the keyboard and skips disabled options', () => {
  render();
  press('ArrowDown');
  expect(active()).toBe('Radfahren');
  press('ArrowDown');
  expect(active()).toBe('Schwimmen');
  press('Enter');
  expect(onChange.mock.calls[0][0].target.value).toBe('swim');
  press('l');
  expect(active()).toBe('Laufen');
});

test('resizing or scrolling the window dismisses a list without losing its selected value', () => {
  render();
  for (const type of ['resize', 'scroll']) {
    openOptions(box());
    expect(document.getElementById(box().getAttribute('aria-controls'))).toBe(list());
    expect(document.getElementById(box().getAttribute('aria-activedescendant')).textContent).toBe('Radfahren');
    act(() => { window.dispatchEvent(new Event(type)); });
    expect(list()).toBeNull();
    expect(box().getAttribute('aria-expanded')).toBe('false');
  }
  expect(onChange).not.toHaveBeenCalled();
});

test('Escape closes only the list, not the dialog around it', () => {
  const outside = jest.fn(); document.addEventListener('keydown', outside);
  render();
  press('Enter'); press('Escape');
  document.removeEventListener('keydown', outside);
  expect(list()).toBeNull();
  expect(outside.mock.calls.filter(([event]) => event.key === 'Escape')).toHaveLength(0);
  expect(onChange).not.toHaveBeenCalled();
});

test('a click outside closes the list, and a disabled field does not open', () => {
  render(); openOptions(box());
  act(() => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
  expect(list()).toBeNull();
  render({ disabled: true });
  act(() => box().click());
  expect(list()).toBeNull();
});
