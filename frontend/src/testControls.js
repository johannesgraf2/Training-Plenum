// Test helpers for the app's own controls.
import { act } from 'react';
import { Simulate } from 'react-dom/test-utils';

/** Opens a Select (role="combobox") and returns the options of its list. */
export function openOptions(select) {
  if (select.getAttribute('aria-expanded') !== 'true') act(() => select.click());
  const lists = document.querySelectorAll('.auswahl-liste');
  return [...lists[lists.length - 1].querySelectorAll('[role="option"]')];
}

/** Changes a Select by clicking an option, or any other field by a change event. */
export function changeField(field, value) {
  if (field.getAttribute('role') !== 'combobox') { act(() => Simulate.change(field, { target: { value } })); return; }
  const option = openOptions(field).find(item => item.dataset.value === value);
  if (!option) throw new Error(`Keine Option „${value}“`);
  act(() => option.click());
}

/** Like changeField, and lets the requests it starts finish. */
export async function changeAndWait(field, value) {
  changeField(field, value);
  await act(async () => {});
}

/** The text input of a DateField, found by its label. */
export const dateInput = (container, label) => [...container.querySelectorAll('.date-field')].find(field => field.querySelector('label > span').textContent === label)?.querySelector('input');
