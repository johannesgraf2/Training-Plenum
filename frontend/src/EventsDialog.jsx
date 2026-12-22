import React, { useEffect, useRef, useState } from 'react';
import { request } from './CoachChat';
import { EventForm, EventList } from './PlanSteps';
import { goalAfterEvents, splitEvents } from './coachOnboarding';
import { Icon } from './icons';
import './BatchImport.css';
import './EventsDialog.css';

/** Races and goals without the AI Coach: the same events as in its settings, for the countdown on the start page. */
export default function EventsDialog({ apiBase = '', onClose, onChanged }) {
  const [events, setEvents] = useState(null);
  const [form, setForm] = useState(null);  // 'new' or the edited event
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const closeButton = useRef(null);

  useEffect(() => {
    let active = true;
    request(apiBase, '/api/coach/events').then(data => { if (active) setEvents(data.events); }, e => { if (active) setError(e.message); });
    closeButton.current?.focus();
    return () => { active = false; };
  }, [apiBase]);

  async function change(path, method, body) {
    setBusy(true); setError('');
    try {
      const saved = (await request(apiBase, path, method, body)).events;
      setEvents(saved); setForm(null);
      const { goal } = await request(apiBase, '/api/athlete-profile');
      const next = goalAfterEvents(saved, goal);
      if (next) await request(apiBase, '/api/athlete-profile', 'PUT', { goal: next });
    } catch (e) { setError(e.message); } finally { setBusy(false); onChanged?.(); }
  }
  const save = body => (form === 'new' ? change('/api/coach/events', 'POST', body) : change(`/api/coach/events/${encodeURIComponent(form.id)}`, 'PUT', body));
  const remove = event => change(`/api/coach/events/${encodeURIComponent(event.id)}`, 'DELETE');
  // An open form is left with its own buttons only, so a stray click loses no input.
  const close = () => { if (!busy && !form) onClose(); };
  const { upcoming, recent } = splitEvents(events || []);

  return <div className="batch-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
    <section className="batch-dialog events-dialog" role="dialog" aria-modal="true" aria-labelledby="events-title" onKeyDown={event => { if (event.key === 'Escape') close(); }}>
      <header className="batch-header">
        <div><h2 id="events-title">Wettkämpfe und Ziele</h2><p>Die Startseite zählt die Zeit bis dahin. Dein letztes A-Event ist das Wettkampfziel.</p></div>
        <button ref={closeButton} type="button" className="batch-close" aria-label="Dialog schließen" onClick={onClose}><Icon name="close" size={16} /></button>
      </header>
      <div className="batch-content"><div className="ai-coach">
        {!events && !error && <p role="status">Wettkämpfe werden geladen…</p>}
        {error && <p role="alert" className="coach-message error">{error}</p>}
        {form && <EventForm key={form === 'new' ? 'new' : form.id} initial={form === 'new' ? null : form} planned={false} busy={busy} onSave={save} onCancel={() => setForm(null)} />}
        {events && !form && <>
          <button type="button" className="onboarding-add" disabled={busy} onClick={() => setForm('new')}>+ Wettkampf hinzufügen</button>
          <EventList title="Kommende" events={upcoming} busy={busy} onEdit={setForm} onDelete={remove} />
          <EventList title="Kürzlich" events={recent} busy={busy} onEdit={setForm} onDelete={remove} />
        </>}
      </div></div>
    </section>
  </div>;
}
