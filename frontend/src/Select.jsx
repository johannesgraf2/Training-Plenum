import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { FloatingLayer } from './plenum/Layout';
import { Icon } from './icons';

// Auswahlfeld der Konsole. Gleiche Schnittstelle wie <select>: value, onChange(event mit target.value), <option> und <optgroup>.
const textOf = node => React.Children.toArray(node).map(child => (typeof child === 'object' ? textOf(child.props.children) : String(child))).join('');
function readOptions(children, group = null, list = []) {
  React.Children.forEach(children, child => {
    if (!React.isValidElement(child)) return;
    if (child.type === 'option') {
      const label = textOf(child.props.children);
      list.push({ value: String(child.props.value ?? label), label, disabled: !!child.props.disabled, group });
    } else if (child.type === 'optgroup') readOptions(child.props.children, child.props.label, list);
    else readOptions(child.props.children, group, list);
  });
  return list;
}

export default function Select({ value, defaultValue, onChange, children, className = '', disabled, id, name, 'aria-label': label, ...rest }) {
  const options = readOptions(children);
  const [own, setOwn] = useState(String(defaultValue ?? options[0]?.value ?? ''));
  const current = value === undefined ? own : String(value ?? '');
  const index = options.findIndex(o => o.value === current);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState(null);
  const button = useRef(null);
  const list = useRef(null);
  const listId = useId();
  const typed = useRef({ text: '', at: 0 });

  const show = () => { setActive(Math.max(0, index)); setOpen(true); };
  const hide = () => { setOpen(false); button.current?.focus(); };
  const pick = option => { if (!option || option.disabled) return; setOwn(option.value); hide(); if (option.value !== current) onChange?.({ target: { value: option.value, name, id }, currentTarget: { value: option.value } }); };

  useLayoutEffect(() => {
    if (!open) { setPlace(null); return undefined; }
    const measure = () => {
      const b = button.current?.getBoundingClientRect(); if (!b) return;
      const wanted = Math.min(320, (list.current?.scrollHeight || 200) + 2), below = window.innerHeight - b.bottom - 12, above = b.top - 12;
      const up = below < Math.min(wanted, 180) && above > below, height = Math.min(wanted, up ? above : below);
      const width = Math.max(b.width, Math.min(list.current?.offsetWidth || 0, window.innerWidth - 16));
      setPlace({ top: up ? b.top - 4 - height : b.bottom + 4, left: Math.max(8, Math.min(b.left, window.innerWidth - width - 8)), minWidth: b.width, maxHeight: height });
    };
    measure();
    const away = event => {
      // Window resize and scroll events can target the window itself.
      if (event.target instanceof Node && (list.current?.contains(event.target)
        || (event.type === 'pointerdown' && button.current?.contains(event.target)))) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', away, true); window.addEventListener('scroll', away, true); window.addEventListener('resize', away);
    return () => { document.removeEventListener('pointerdown', away, true); window.removeEventListener('scroll', away, true); window.removeEventListener('resize', away); };
  }, [open]);
  useEffect(() => { if (open && place) list.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [open, active, place]);

  const move = step => setActive(i => { let n = i; do { n = (n + step + options.length) % options.length; } while (options[n]?.disabled && n !== i); return n; });
  const onKeyDown = event => {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); event.nativeEvent.stopImmediatePropagation(); hide(); return; }
    if (event.key === 'Tab') { setOpen(false); return; }
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); if (open) move(event.key === 'ArrowDown' ? 1 : -1); else show(); return; }
    if (event.key === 'Home' || event.key === 'End') { if (open) { event.preventDefault(); setActive(event.key === 'Home' ? 0 : options.length - 1); } return; }
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (open) pick(options[active]); else show(); return; }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      const now = Date.now(); typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + event.key.toLowerCase(), at: now };
      const hit = options.findIndex(o => o.label.toLowerCase().startsWith(typed.current.text) && !o.disabled);
      if (hit >= 0) { if (!open) setOpen(true); setActive(hit); }
    }
  };
  return <>
    <button {...rest} ref={button} id={id} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-label={label} value={current} className={`auswahl ${className}`.trim()} disabled={disabled}
      aria-controls={open ? listId : undefined} aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
      onClick={() => (open ? hide() : show())} onKeyDown={onKeyDown}><span>{options[index]?.label ?? '\u00a0'}</span><Icon name="auswahl" size={14} /></button>
    {open && <FloatingLayer fallback={document.body}><div id={listId} ref={list} className="auswahl-liste" role="listbox" aria-label={label} style={place || { visibility: 'hidden', top: 0, left: 0 }}>
      {options.map((option, i) => <React.Fragment key={`${option.value}-${i}`}>
        {option.group && option.group !== options[i - 1]?.group && <div className="auswahl-gruppe" role="presentation">{option.group}</div>}
        <div role="option" id={`${listId}-${i}`} data-value={option.value} aria-selected={i === index} aria-disabled={option.disabled || undefined} data-active={i === active} onPointerMove={() => setActive(i)} onClick={event => { event.preventDefault(); event.stopPropagation(); pick(option); }}>
          <span>{option.label}</span>{i === index && <Icon name="haken" size={14} />}</div>
      </React.Fragment>)}
    </div></FloatingLayer>}
  </>;
}
