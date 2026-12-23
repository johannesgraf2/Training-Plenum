import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Select from './Select';

import ActivityDetail from './ActivityDetail';
import ActivityList from './ActivityList';
import DataHub, { timeAgo } from './DataHub';
import Dashboard from './Dashboard';
import AICoach, { isoWeek } from './AICoach';
import { CheckInDialog, loadToday, shouldAskCheckIn } from './CoachToday';
import Home from './Home';
import { Sidebar, Topbar } from './Shell';
import { Icon } from './icons';
import UserMenu from './UserMenu';
import EventsDialog from './EventsDialog';
import { aiOn, storeAi, storedAi } from './aiFeatures';
import WhoopSync from './WhoopSync';
import { garminRequest } from './GarminSync';
import { ReadinessBadge, WeekRecovery, weekRecovery } from './Recovery';
import WorkoutEditor from './WorkoutEditor';
import { localDate, summary as workoutSummary, workoutTotals } from './workoutModel';
import './Calendar.css';
import { collectDroppedFiles } from './importQueue';
import { sportColor, sportLabels } from './sports';
import RemoteAccess from './RemoteAccess';
import Routes from './Routes';
import { resolveApiBase } from './apiBase';
import './App.css';

// ─── CALENDAR HELPERS ───
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const mondayOf = date => new Date(date.getFullYear(), date.getMonth(), date.getDate() - (date.getDay() + 6) % 7);
const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
function calendarCell(date, activities, plannedWorkouts) {
  const key = localDate(date);
  return { date, day: date.getDate(), activities: activities.filter(a => localDate(new Date(a.date)) === key), plans: plannedWorkouts.filter(workout => workout.date === key) };
}
// Completed and planned totals of one calendar week (null cells are days outside the month).
function weekTotals(cells) {
  const weekActs = cells.filter(Boolean).flatMap(c => c.activities);
  const summary = {
    count: weekActs.length,
    duration: weekActs.reduce((s, a) => s + (a.duration || 0), 0),
    distance: weekActs.reduce((s, a) => s + (a.distance || 0), 0),
    elevation: weekActs.reduce((s, a) => s + (a.elevation || 0), 0),
    calories: weekActs.reduce((s, a) => s + (a.calories || 0), 0),
    bySport: {},
  };
  weekActs.forEach(a => {
    if (!summary.bySport[a.sport]) summary.bySport[a.sport] = { duration: 0, distance: 0, count: 0 };
    summary.bySport[a.sport].duration += a.duration || 0;
    summary.bySport[a.sport].distance += a.distance || 0;
    summary.bySport[a.sport].count += 1;
  });
  // Planned volume: time-based steps count as hours, distance-only steps are listed separately.
  const planned = { count: 0, duration: 0, distance: 0, bySport: {} };
  cells.filter(Boolean).flatMap(c => c.plans).forEach(workout => {
    const totals = workoutTotals(workout);
    planned.count += 1;
    planned.duration += totals.time / 60;
    planned.distance += totals.distance / 1000;
    planned.bySport[workout.sport] = (planned.bySport[workout.sport] || 0) + totals.time / 60;
  });
  return { summary, planned };
}
function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return undefined;
    const change = () => setMatches(list.matches);
    change();
    list.addEventListener?.('change', change);
    return () => list.removeEventListener?.('change', change);
  }, [query]);
  return matches;
}

// ─── API HELPER ───
const API = resolveApiBase();
// Drag payload for moving a planned workout between calendar days (distinct from file drops).
const WORKOUT_DRAG_TYPE = 'application/x-training-plenum-workout';

async function api(path, opts = {}) {
  try {
    const res = await fetch(`${API}${path}`, {
      headers: { 'Content-Type': 'application/json', ...opts.headers },
      ...opts,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }
    return res.json();
  } catch (e) {
    console.error('API Error:', e);
    throw e;
  }
}

// ─── FORMATTERS ───
const fmt = {
  dur: (m) => { if (m == null) return '—'; m = Math.round(m); const h = Math.floor(m / 60); const min = m % 60; return h ? `${h}h ${min}m` : `${min}m`; },
  durHM: (m) => { if (m == null) return '—'; const s = Math.round(m * 60); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':'); },
  date: (d) => new Date(d).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }),
  dateFull: (d) => new Date(d).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
  time: (d) => new Date(d).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
  timeAxis: (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`,
  pace: (dist, dur) => dist > 0 ? `${(dur / dist).toFixed(1)}` : '—',
  num: (n) => n?.toLocaleString('de-DE') ?? '—',
  hours: (m) => { m = Math.round(m); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`; },
};


const NARROW_KEY = 'trainhub-sidebar-narrow';
const PAGE_TITLES = { home: 'Startseite', calendar: 'Kalender', activities: 'Aktivitäten', routes: 'Routen', dashboard: 'Dashboard', coach: 'AI Coach' };

// ─── MAIN APP ───
export default function App() {
  const [activities, setActivities] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState('home');
  const [selected, setSelected] = useState(null);
  // The data dialog: { view, selection } while open (see DataHub for the views).
  const [hub, setHub] = useState(null);
  const [garmin, setGarmin] = useState(null);
  const [showWhoop, setShowWhoop] = useState(false);
  const [showRemote, setShowRemote] = useState(false);
  const [whoopDays, setWhoopDays] = useState({});
  const whoopStamp = useRef(null);
  const [workoutEditor, setWorkoutEditor] = useState(null);
  // The coach plan can open the editor straight in the template library to swap a session by hand.
  const [editorLibrary, setEditorLibrary] = useState(false);
  const openWorkout = (workout, options) => { setEditorLibrary(!!options?.library); setWorkoutEditor(workout); };
  const [plannedWorkouts, setPlannedWorkouts] = useState([]);
  const [workoutLoadError, setWorkoutLoadError] = useState('');
  const [draggedWorkout, setDraggedWorkout] = useState(null);
  const [dropDate, setDropDate] = useState(null);
  const [moveError, setMoveError] = useState('');
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const showToast = useCallback(text => { setToast(text); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 4000); }, []);
  // The list stays mounted behind an opened activity, so going back finds the same filter, weeks and place.
  const [listOpened, setListOpened] = useState(false);
  const [searching, setSearching] = useState(false);
  const listVisible = page === 'activities' && !selected;
  const listPlace = useRef(0);
  // The routes stay mounted, too: a route that is not saved yet waits while other pages are open.
  const [routesOpened, setRoutesOpened] = useState(false);
  const [route, setRoute] = useState(null);
  const [routeLeave, setRouteLeave] = useState(0);
  const routesVisible = page === 'routes' && !selected;
  const openRoute = useCallback(row => setRoute(row && { key: row.key || `${row.id || 'new'}-${Date.now()}`, id: row.id || null, name: row.name || '' }), []);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const [narrow, setNarrowState] = useState(() => { try { return window.localStorage.getItem(NARROW_KEY) === '1'; } catch { return false; } });
  const setNarrow = value => { setNarrowState(value); try { window.localStorage.setItem(NARROW_KEY, value ? '1' : '0'); } catch { /* Private mode: applies for this visit only. */ } };
  const [calMonth, setCalMonth] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });
  // The phone shows one week at a time (a strip of its seven days, then the days one below the other)
  // and activities as a map with a sheet of stats over it.
  const phone = useMediaQuery('(max-width: 700px)');
  const [calWeekStart, setCalWeekStart] = useState(() => mondayOf(new Date()));
  const [calDay, setCalDay] = useState(() => localDate(new Date()));
  const calSwipe = useRef(null);
  const [user, setUser] = useState(null);
  const [userAsked, setUserAsked] = useState(false);
  // The switch in the profile menu: off hides the coach with everything it suggests; planning by hand stays.
  const ai = user ? aiOn(user) : storedAi();
  const aiRef = useRef(ai);
  aiRef.current = ai;
  const [showEvents, setShowEvents] = useState(false);
  const [eventsVersion, setEventsVersion] = useState(0);
  const [profileVersion, setProfileVersion] = useState(0);
  const [coachTab, setCoachTab] = useState({ tab: 'today', version: 0 });
  // The morning check-in opens by itself on the first visit of the day; the coach and the start page share its result.
  const [today, setToday] = useState(null);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [todayVersion, setTodayVersion] = useState(0);
  const [coachAdjust, setCoachAdjust] = useState(0);
  // A new athlete starts with the onboarding (once per visit); the morning check-in waits until it is done.
  const [onboardingVersion, setOnboardingVersion] = useState(0);
  const onboardingShown = useRef(false);
  // The coach stays mounted once opened, so a running proposal or week planning goes on while the athlete
  // looks at other pages. The nav shows that it is working, and that a result waits once it is done.
  const [coachOpened, setCoachOpened] = useState(false);
  const [coachBusy, setCoachBusy] = useState('');
  const [coachDone, setCoachDone] = useState(false);
  const coachVisible = page === 'coach' && !selected;

  const reloadActivities = useCallback(() => api('/api/activities').then(setActivities, () => {}), []);

  const openActivity = async (activity) => {
    setLoadError('');
    try {
      const full = activity.timeSeries ? activity : await api(`/api/activities/${activity.id}`);
      if (listVisible) listPlace.current = window.scrollY;
      setSelected(full);
      window.location.hash = `activity/${full.id}`;
      window.scrollTo(0, 0);
    } catch (error) { setLoadError('Aktivität konnte nicht geladen werden: ' + error.message); }
  };

  const deleteActivity = async (id) => {
    await api(`/api/activities/${id}`, { method: 'DELETE' });
    setActivities(current => current.filter(activity => activity.id !== id));
    setSelected(current => current?.id === id ? null : current);
    if (window.location.hash === `#activity/${id}`) window.location.hash = '';
    showToast('Aktivität gelöscht.');
  };

  useEffect(() => {
    let active = true;
    fetch(`${API}/api/user`).then(response => response.ok ? response.json() : null)
      .then(saved => { if (active && saved) setUser(saved); }, () => {})
      .then(() => { if (active) setUserAsked(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const saved = await api('/api/activities');
        if (!active) return;
        setActivities(saved);
        const match = window.location.hash.match(/^#activity\/([\w-]+)$/);
        if (match) {
          const full = await api(`/api/activities/${match[1]}`);
          if (active) setSelected(full);
        }
      } catch (error) {
        if (active) setLoadError('Gespeicherte Aktivitäten konnten nicht geladen werden. ' + error.message);
      } finally { if (active) setLoading(false); }
    }
    load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    api('/api/workouts').then(saved => { if (active) setPlannedWorkouts(saved); })
      .catch(error => { if (active) setWorkoutLoadError('Geplante Workouts konnten nicht geladen werden. ' + error.message); });
    return () => { active = false; };
  }, []);

  // WHOOP recovery days for Today, the calendar and the dashboard. Optional: without
  // a strap (or when the request fails) every view works as before.
  const loadWhoop = useCallback(async () => {
    try {
      const status = await api('/api/whoop');
      const stamp = status?.analytics?.latest ? status.analytics.computedAt || 'computed' : null;
      if (stamp === whoopStamp.current) return;
      whoopStamp.current = stamp;
      if (!stamp) { setWhoopDays({}); return; }
      const first = new Date(); first.setDate(first.getDate() - 399);
      const data = await api(`/api/whoop/days?from=${localDate(first)}&to=${localDate(new Date())}`);
      setWhoopDays(Object.fromEntries((data.days || []).map(day => [day.date, day])));
    } catch { /* recovery data is an extra, not a requirement */ }
  }, []);
  useEffect(() => {
    loadWhoop();
    const timer = setInterval(loadWhoop, 5 * 60 * 1000);
    window.addEventListener('focus', loadWhoop);
    return () => { clearInterval(timer); window.removeEventListener('focus', loadWhoop); };
  }, [loadWhoop]);

  const refreshToday = useCallback(async ask => {
    try {
      const view = await loadToday(API);
      if (!aiRef.current) return;
      setToday(view);
      if (view.onboarded === false && !onboardingShown.current) { onboardingShown.current = true; startOnboarding(); }
      else if (ask && shouldAskCheckIn(view)) setCheckInOpen(true);
    } catch { /* the coach is optional; without it the app works as before */ }
  }, []);
  const switchedOff = useRef(false);
  useEffect(() => {
    if (user) storeAi(ai);
    if (!userAsked) return undefined;
    if (!ai) {
      switchedOff.current = true; onboardingShown.current = true;
      setToday(null); setCheckInOpen(false); setCoachOpened(false); setCoachBusy(''); setCoachDone(false);
      setPage(current => (current === 'coach' ? 'home' : current));
      return undefined;
    }
    // Switched on again in the menu, the coach waits on the start page instead of opening a dialog over it.
    refreshToday(!switchedOff.current);
    // A tab left open overnight asks again on the next morning.
    const onFocus = () => refreshToday(true);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshToday, userAsked, ai]);

  // Garmin Connect state for the header button. Optional like WHOOP: without it nothing changes.
  // New activities from the automatic sync or from loading the history show up without a reload.
  const garminStamp = useRef(null);
  const loadGarmin = useCallback(() => garminRequest(API).then(status => {
    const stamp = `${status.lastSyncAt}|${status.history?.result?.imported || 0}`;
    if (garminStamp.current !== null && garminStamp.current !== stamp) reloadActivities();
    garminStamp.current = stamp;
    setGarmin(status);
  }, () => {}), [reloadActivities]);
  useEffect(() => {
    loadGarmin();
    const timer = setInterval(loadGarmin, 5 * 60 * 1000);
    window.addEventListener('focus', loadGarmin);
    return () => { clearInterval(timer); window.removeEventListener('focus', loadGarmin); };
  }, [loadGarmin]);
  const garminChip = !garmin?.connected ? null
    : garmin.needsLogin ? { text: 'Garmin: neu anmelden', tone: 'bad' }
    : garmin.syncing ? { text: 'Garmin · läuft…' }
    : garmin.history?.running ? { text: 'Garmin · lädt nach…' }
    : garmin.lastSyncAt ? { text: `Garmin · ${timeAgo(garmin.lastSyncAt)}` } : null;
  const openHub = (view = 'overview', selection = null) => setHub({ view, selection });

  const reloadWorkouts = () => api('/api/workouts').then(saved => { setPlannedWorkouts(saved); setWorkoutLoadError(''); })
    .catch(error => setWorkoutLoadError(error.message));
  // "Behalten" protects a session from the coach only, so it means nothing without AI features.
  const kept = workout => ai && workout.locked;
  // Moves a planned workout to another day: shown immediately, reverted if the server refuses.
  const moveWorkout = async (id, date) => {
    const workout = plannedWorkouts.find(w => w.id === id);
    setDropDate(null); setDraggedWorkout(null);
    if (!workout || kept(workout) || workout.date === date) return;
    setMoveError('');
    setPlannedWorkouts(current => current.map(w => w.id === id ? { ...w, date } : w));
    const { id: _id, locked: _locked, ...definition } = workout;
    try {
      const saved = await api(`/api/workouts/${id}`, { method: 'PUT', body: JSON.stringify({ ...definition, date }) });
      setPlannedWorkouts(current => current.map(w => w.id === id ? saved : w));
    } catch (error) {
      setPlannedWorkouts(current => current.map(w => w.id === id ? workout : w));
      setMoveError(`„${workout.name}“ konnte nicht verschoben werden. ${error.message}`);
    }
  };
  useEffect(() => { if (listVisible) { setListOpened(true); window.scrollTo(0, listPlace.current); } }, [listVisible]);
  useEffect(() => { if (routesVisible) setRoutesOpened(true); }, [routesVisible]);
  const position = selected ? activities.findIndex(activity => activity.id === selected.id) : -1;
  const step = offset => { const next = position < 0 ? null : activities[position + offset]; return next ? () => openActivity(next) : null; };
  useEffect(() => { if (coachVisible) { setCoachOpened(true); setCoachDone(false); } }, [coachVisible]);
  const coachVisibleRef = useRef(coachVisible);
  coachVisibleRef.current = coachVisible;
  const coachBusyChanged = label => {
    setCoachBusy(label);
    if (!label && !coachVisibleRef.current) setCoachDone(true);
  };
  const openCoachPlan = () => { setCoachTab(t => ({ tab: 'today', version: t.version + 1 })); setPage('coach'); setSelected(null); window.location.hash = ''; };
  function startOnboarding() { setOnboardingVersion(v => v + 1); openCoachPlan(); }
  const checkInSaved = view => { setToday(view); setTodayVersion(v => v + 1); };
  const adjustAfterCheckIn = () => { setCheckInOpen(false); setCoachAdjust(v => v + 1); openCoachPlan(); };
  // Goal, events and availability live in the coach settings; without AI features the events have their own dialog.
  const openCoachSettings = section => {
    if (!ai) { setShowEvents(true); return; }
    setCoachTab(t => ({ tab: 'settings', section, version: t.version + 1 })); setPage('coach'); setSelected(null); window.location.hash = '';
  };

  const openPage = id => {
    // "Routen" once more leads from the open route back to the list.
    if (id === 'routes' && routesVisible && route) { setRouteLeave(v => v + 1); return; }
    listPlace.current = 0; setPage(id); setSelected(null); window.location.hash = ''; window.scrollTo(0, 0);
  };

  const todayStr = new Date().toDateString();

  // Calendar data
  // Build calendar as weekly rows (for TrainingPeaks-style layout with weekly summary sidebar)
  const calWeeks = useMemo(() => {
    const y = calMonth.getFullYear(); const m = calMonth.getMonth();
    const firstDay = (new Date(y, m, 1).getDay() + 6) % 7; // Monday start
    const daysInMonth = new Date(y, m + 1, 0).getDate();

    // Build flat cells array
    const cells = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(calendarCell(new Date(y, m, d), activities, plannedWorkouts));
    // Pad end to fill last week
    while (cells.length % 7 !== 0) cells.push(null);

    const weeks = [];
    for (let w = 0; w < cells.length; w += 7) {
      const weekCells = cells.slice(w, w + 7);
      weeks.push({ cells: weekCells, ...weekTotals(weekCells) });
    }
    return weeks;
  }, [calMonth, activities, plannedWorkouts]);
  // Years to pick in the calendar: from the first recorded or planned session up to next year.
  const calYears = useMemo(() => {
    const now = new Date().getFullYear();
    const years = [...activities.map(a => new Date(a.date).getFullYear()), ...plannedWorkouts.map(w => Number(String(w.date).slice(0, 4)))].filter(Number.isFinite);
    const first = Math.min(now - 1, calMonth.getFullYear(), ...years);
    const last = Math.max(now + 1, calMonth.getFullYear(), ...years);
    return Array.from({ length: last - first + 1 }, (_, i) => last - i);
  }, [activities, plannedWorkouts, calMonth]);
  const phoneWeek = useMemo(() => {
    const cells = Array.from({ length: 7 }, (_, i) => calendarCell(addDays(calWeekStart, i), activities, plannedWorkouts));
    return { cells, ...weekTotals(cells) };
  }, [calWeekStart, activities, plannedWorkouts]);
  const showWeek = (date, day = null) => { setCalWeekStart(mondayOf(date)); setCalDay(day); };
  const showToday = () => showWeek(new Date(), localDate(new Date()));
  // Picking a month on the phone opens its first week with the Thursday in it (so the pickers keep
  // showing that month), or this week for the current month.
  const showMonth = (year, month) => {
    const now = new Date();
    if (year === now.getFullYear() && month === now.getMonth()) { showToday(); return; }
    const monday = mondayOf(new Date(year, month, 1));
    showWeek(addDays(monday, 3).getMonth() === month ? monday : addDays(monday, 7));
  };
  const pickDay = date => {
    setCalDay(date);
    document.querySelector(`.calendar-phone .calendar-day[data-date="${date}"]`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  };
  const swipeWeek = event => {
    const start = calSwipe.current; calSwipe.current = null;
    const touch = event.changedTouches?.[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x, dy = touch.clientY - start.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) showWeek(addDays(calWeekStart, dx < 0 ? 7 : -7));
  };
  const maxSportDuration = Math.max(1, ...calWeeks.flatMap(w => Object.values(w.summary.bySport).map(sport => sport.duration)));

  const renderDay = (cell, ci, key) => {
    const isToday = cell.date.toDateString() === todayStr;
    const cellDate = localDate(cell.date);
    const carriesWorkout = event => Array.from(event.dataTransfer.types || []).includes(WORKOUT_DRAG_TYPE);
    const free = !cell.plans.length && !cell.activities.length;
    return (
      <div key={key} className={`calendar-day${isToday ? ' today' : ''}${dropDate === cellDate ? ' calendar-drop-target' : ''}${phone && calDay === cellDate ? ' selected' : ''}`}
        data-date={cellDate} role="group" aria-label={`Kalendertag ${fmt.dateFull(cell.date)}`}
        onDragOver={event => {
          if (!carriesWorkout(event)) return;
          event.preventDefault(); event.dataTransfer.dropEffect = 'move';
          if (dropDate !== cellDate) setDropDate(cellDate);
        }}
        onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDropDate(d => d === cellDate ? null : d); }}
        onDrop={event => {
          if (!carriesWorkout(event)) return;
          event.preventDefault(); event.stopPropagation();
          moveWorkout(event.dataTransfer.getData(WORKOUT_DRAG_TYPE), cellDate);
        }}>
        <div className="calendar-day-header">
          <span className="calendar-day-weekday" aria-hidden="true">{WEEKDAYS[ci]}</span>
          <span className="calendar-day-number">{cell.day === 1 ? `1. ${cell.date.toLocaleDateString('de-DE', { month: 'short' })}` : cell.day}</span>
          {phone && free && <span className="calendar-day-free">frei</span>}
          <ReadinessBadge day={whoopDays[cellDate]} />
          <button type="button" className="calendar-add-workout"
            aria-label={`Workout am ${cell.date.toLocaleDateString('de-DE')} planen`}
            title="Workout planen"
            onClick={() => setWorkoutEditor({ date: localDate(cell.date) })}>+</button>
        </div>

        {cell.plans.map(workout => <button type="button" key={workout.id}
          className={`calendar-planned-workout${draggedWorkout === workout.id ? ' dragging' : ''}`}
          style={{ '--calendar-sport-color': sportColor(workout.sport) }}
          aria-label={`${workout.name} am ${cell.date.toLocaleDateString('de-DE')} bearbeiten`}
          draggable={!kept(workout)}
          title={kept(workout) ? 'Wird behalten – im Plan des AI Coach lösen, um die Einheit zu verschieben' : 'Zum Verschieben auf einen anderen Tag ziehen'}
          onDragStart={event => {
            event.dataTransfer.setData(WORKOUT_DRAG_TYPE, workout.id);
            event.dataTransfer.effectAllowed = 'move';
            setDraggedWorkout(workout.id);
          }}
          onDragEnd={() => { setDraggedWorkout(null); setDropDate(null); }}
          onClick={() => setWorkoutEditor(workout)}>
          <span className="calendar-plan-heading">{sportLabels[workout.sport] || 'Training'} · <span className="calendar-plan-status">Geplant</span></span>
          <strong>{workout.name}</strong><small>{workoutSummary(workout)}</small>
        </button>)}

        {cell.activities.map(a => (
          <button type="button" key={a.id} className="calendar-activity" style={{ '--calendar-sport-color': sportColor(a.sport) }} onClick={() => openActivity(a)}>
            <span className="calendar-plan-heading">{sportLabels[a.sport] || a.sport}</span>
            <span className="calendar-activity-title">{a.title}</span>
            <span className="calendar-activity-stats">{fmt.durHM(a.duration)} · {a.distance == null ? '—' : a.distance.toLocaleString('de-DE', { maximumFractionDigits: 2 })} km</span>
            {(a.hrAvg || a.power) && <small>{[a.hrAvg && `Ø ${a.hrAvg} bpm`, a.power && `${a.power} W`].filter(Boolean).join(' · ')}</small>}
          </button>
        ))}
      </div>
    );
  };
  const renderSummary = (week, maxDuration) => (
    <div className="calendar-summary">
      <WeekRecovery summary={weekRecovery(week.cells.filter(Boolean).map(cell => localDate(cell.date)), whoopDays)} />
      {week.planned.count > 0 && (
        <div className="calendar-summary-planned" aria-label="Geplante Wochenstunden">
          <div className="calendar-summary-planned-total"><span>Geplant</span><strong>{fmt.hours(week.planned.duration)}</strong></div>
          <div className="calendar-summary-planned-meta">
            {week.planned.count} {week.planned.count === 1 ? 'Einheit' : 'Einheiten'}
            {week.planned.distance > 0 && ` · + ${week.planned.distance.toLocaleString('de-DE', { maximumFractionDigits: 1 })} km`}
          </div>
          {Object.keys(week.planned.bySport).length > 1 && Object.entries(week.planned.bySport).map(([sport, minutes]) => (
            <div key={sport} className="calendar-summary-planned-sport">
              <span className="sport-mark"><i aria-hidden="true" style={{ background: sportColor(sport) }} />{sportLabels[sport] || sport}</span><span>{fmt.hours(minutes)}</span>
            </div>
          ))}
          {week.summary.count > 0 && week.planned.duration > 0 && (
            <div className="calendar-summary-progress" title={`${fmt.hours(week.summary.duration)} von ${fmt.hours(week.planned.duration)} absolviert`}>
              <i style={{ width: `${Math.min(100, (week.summary.duration / week.planned.duration) * 100)}%` }} />
            </div>
          )}
        </div>
      )}
      {week.summary.count > 0 ? (<>
        {Object.entries(week.summary.bySport).map(([sport, data]) => (
          <div key={sport} className="calendar-summary-sport">
            <div><span className="sport-mark"><i aria-hidden="true" style={{ background: sportColor(sport) }} />{sportLabels[sport] || sport}</span><strong>{data.distance.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km</strong></div>
            <div className="calendar-summary-bar"><i style={{ width: `${(data.duration / maxDuration) * 100}%`, background: sportColor(sport) }} /></div>
          </div>
        ))}
        <dl>
          {[
            ['Dauer', fmt.durHM(week.summary.duration)],
            ['Distanz', `${week.summary.distance.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`],
            ...(week.summary.elevation > 0 ? [['Höhenmeter', `${fmt.num(week.summary.elevation)} m`]] : []),
            ['Kalorien', `${fmt.num(week.summary.calories)} kcal`],
          ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </>) : <p className="calendar-summary-empty">Keine Aktivitäten</p>}
    </div>
  );

  // ─── RENDER ───
  return (
    <div className="app"
      onDragOver={event => { if (Array.from(event.dataTransfer.types || []).includes('Files')) event.preventDefault(); }}
      onDrop={event => {
        event.preventDefault();
        if (!Array.from(event.dataTransfer.types || []).includes('Files')) return;
        const selection = collectDroppedFiles(event.dataTransfer).then(files => ({ files }), error => ({ error }));
        setHub({ view: 'files', selection });
      }}>
      <Sidebar page={page} selectedId={selected?.id} activities={activities} ai={ai} open={menuOpen} narrow={narrow} onNarrow={setNarrow} onClose={closeMenu}
        garminChip={garmin && !garmin.connected ? { text: 'nicht verbunden' } : garminChip && { ...garminChip, text: garminChip.text.replace(/^Garmin( ·|:) /, '') }}
        whoop={whoopDays[localDate(new Date())]?.readiness != null ? `Readiness ${whoopDays[localDate(new Date())].readiness}` : null}
        coachStatus={coachBusy && !coachVisible ? { text: 'plant …', tone: '', title: coachBusy } : !coachBusy && coachDone ? { text: 'fertig', tone: 'ok', title: 'Der Coach ist fertig' } : null}
        onPage={openPage}
        onOpenActivity={openActivity} onOpenHub={openHub} onOpenWhoop={() => setShowWhoop(true)} onOpenRemote={() => setShowRemote(true)} />
      <div className="app-rahmen">
      {!(phone && selected) && <Topbar onMenu={() => setMenuOpen(true)} title={selected ? selected.title : routesVisible && route ? route.name || 'Neue Route' : PAGE_TITLES[page]}
        parent={selected || (routesVisible && route) ? PAGE_TITLES[page] : null}
        onParent={() => { if (selected) { setSelected(null); window.location.hash = ''; } else setRouteLeave(v => v + 1); }}>
        {!selected && (page === 'home' || page === 'calendar') && <button type="button" className="knopf haupt" onClick={() => setWorkoutEditor({ date: localDate(new Date()) })}><Icon name="plus" size={16} /><span>Workout planen</span></button>}
        {routesVisible && !route && <button type="button" className="knopf haupt" aria-label="Route planen" onClick={() => openRoute({})}><Icon name="plus" size={16} /><span>Route planen</span></button>}
        {!selected && page === 'dashboard' && <button type="button" className="knopf" onClick={() => openHub()}><Icon name="activity" size={16} /><span>Daten importieren</span></button>}
        {listVisible && phone && !!activities.length && <button type="button" className="icon-knopf" aria-label="Suchen" aria-expanded={searching} onClick={() => setSearching(!searching)}><Icon name="search" size={20} /></button>}
        <UserMenu apiBase={API} user={user}
          onSaved={(saved, changed) => { setUser(saved); if (changed) { if (selected) openActivity({ id: selected.id }); setProfileVersion(v => v + 1); showToast('Profil gespeichert.'); } }}
          onOpenCoachProfile={() => openCoachSettings('events')} onOpenWhoop={() => setShowWhoop(true)} onOpenGarmin={() => openHub('garmin')}
          onOpenRemote={() => setShowRemote(true)} />
      </Topbar>}

      {loading && <p role="status" className="app-notice">Aktivitäten werden geladen…</p>}
      {loadError && <div role="alert" className="app-notice app-notice-error">{loadError} <button type="button" onClick={() => window.location.reload()}>Erneut versuchen</button></div>}
      {!loading && !loadError && !activities.length && <p className="app-notice">Noch keine Aktivitäten.
        <button type="button" onClick={() => openHub('garmin')}>Garmin Connect verbinden</button>
        <button type="button" onClick={() => openHub('usb')}>Garmin per USB</button>
        <button type="button" onClick={() => openHub('files')}>Dateien importieren</button></p>}
      <main className={`app-main${(page === 'calendar' && !selected) || (routesVisible && route) ? ' app-main-wide' : ''}`}>
        {selected ? (
          <div className={`activity-page${phone ? ' activity-page-phone' : ''}`}>
            <ActivityDetail key={selected.id} activity={selected} apiBase={API} phone={phone} onDelete={deleteActivity} onPrevious={step(1)} onNext={step(-1)}
              onBack={() => { setSelected(null); window.location.hash = ''; }} />
          </div>
        ) : page === 'home' ? (
          <Home apiBase={API} activities={activities} plannedWorkouts={plannedWorkouts} workoutLoadError={workoutLoadError}
            onReloadWorkouts={reloadWorkouts} onOpenActivity={openActivity} onAllActivities={() => openPage('activities')} onOpenWorkout={setWorkoutEditor}
            onEditGoal={() => openCoachSettings('events')} bestEffortsYear={calMonth.getFullYear()}
            whoopDays={whoopDays} onOpenWhoop={() => setShowWhoop(true)} onOpenCoach={openCoachPlan} onStartOnboarding={startOnboarding}
            today={today} onOpenCheckIn={() => setCheckInOpen(true)} user={user} ai={ai} eventsVersion={eventsVersion} />
        ) : page === 'calendar' && phone ? (() => {
          const last = addDays(calWeekStart, 6), middle = addDays(calWeekStart, 3);
          const month = date => date.toLocaleDateString('de-DE', { month: 'short' });
          const span = `${calWeekStart.getDate()}. ${calWeekStart.getMonth() === last.getMonth() ? '' : `${month(calWeekStart)} `}– ${last.getDate()}. ${month(last)}`;
          const weekMax = Math.max(1, ...Object.values(phoneWeek.summary.bySport).map(sport => sport.duration));
          return (
          <div className="calendar calendar-phone"
            onTouchStart={event => { const touch = event.touches?.[0]; calSwipe.current = touch ? { x: touch.clientX, y: touch.clientY } : null; }}
            onTouchEnd={swipeWeek}>
            <div className="calendar-toolbar">
              <h2>KW {Number(isoWeek(localDate(calWeekStart)).split('-W')[1])} <span>{span}</span></h2>
              <div className="calendar-pickers">
                <Select aria-label="Monat wählen" value={middle.getMonth()} onChange={e => showMonth(middle.getFullYear(), +e.target.value)}>
                  {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{new Date(2026, i, 1).toLocaleDateString('de-DE', { month: 'long' })}</option>)}
                </Select>
                <Select aria-label="Jahr wählen" value={middle.getFullYear()} onChange={e => showMonth(+e.target.value, middle.getMonth())}>
                  {calYears.map(year => <option key={year} value={year}>{year}</option>)}
                </Select>
              </div>
              <div className="calendar-nav">
                <button type="button" onClick={showToday}>Heute</button>
                <button type="button" aria-label="Vorherige Woche" onClick={() => showWeek(addDays(calWeekStart, -7))}><Icon name="links" size={16} /></button>
                <button type="button" aria-label="Nächste Woche" onClick={() => showWeek(addDays(calWeekStart, 7))}><Icon name="chevron" size={16} /></button>
              </div>
            </div>

            {workoutLoadError && <p role="alert" className="calendar-error">{workoutLoadError} <button type="button" onClick={reloadWorkouts}>Erneut laden</button></p>}
            {moveError && <p role="alert" className="calendar-error">{moveError} <button type="button" onClick={() => setMoveError('')}>Schließen</button></p>}

            <div className="calendar-strip">
              {phoneWeek.cells.map((cell, ci) => {
                const cellDate = localDate(cell.date);
                const sessions = [...cell.activities.map(a => ({ sport: a.sport, planned: false })), ...cell.plans.map(w => ({ sport: w.sport, planned: true }))];
                return (
                  <button type="button" key={cellDate} aria-pressed={calDay === cellDate}
                    className={`calendar-chip${cell.date.toDateString() === todayStr ? ' today' : ''}${calDay === cellDate ? ' selected' : ''}`}
                    aria-label={`${fmt.dateFull(cell.date)}${sessions.length ? `, ${sessions.length} ${sessions.length === 1 ? 'Einheit' : 'Einheiten'}` : ', frei'}`}
                    onClick={() => pickDay(cellDate)}>
                    <span className="calendar-chip-weekday">{WEEKDAYS[ci]}</span>
                    <span className="calendar-chip-number">{cell.day}</span>
                    <span className="calendar-chip-dots" aria-hidden="true">
                      {sessions.slice(0, 3).map((session, i) => <i key={i} className={session.planned ? 'planned' : undefined} style={{ '--dot': sportColor(session.sport) }} />)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="calendar-week">
              {phoneWeek.cells.map((cell, ci) => renderDay(cell, ci, localDate(cell.date)))}
              {renderSummary(phoneWeek, weekMax)}
            </div>
          </div>
          );
        })() : page === 'calendar' ? (
          <div className="calendar">
            <div className="calendar-toolbar">
              <h2>{calMonth.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</h2>
              <div className="calendar-pickers">
                <Select aria-label="Monat wählen" value={calMonth.getMonth()}
                  onChange={e => setCalMonth(new Date(calMonth.getFullYear(), +e.target.value, 1))}>
                  {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{new Date(2026, i, 1).toLocaleDateString('de-DE', { month: 'long' })}</option>)}
                </Select>
                <Select aria-label="Jahr wählen" value={calMonth.getFullYear()}
                  onChange={e => setCalMonth(new Date(+e.target.value, calMonth.getMonth(), 1))}>
                  {calYears.map(year => <option key={year} value={year}>{year}</option>)}
                </Select>
              </div>
              <div className="calendar-nav">
                <button type="button" onClick={() => { const now = new Date(); setCalMonth(new Date(now.getFullYear(), now.getMonth(), 1)); }}>Heute</button>
                <button type="button" aria-label="Vorheriger Monat" onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}><Icon name="links" size={16} /></button>
                <button type="button" aria-label="Nächster Monat" onClick={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}><Icon name="chevron" size={16} /></button>
              </div>
            </div>

            {workoutLoadError && <p role="alert" className="calendar-error">{workoutLoadError} <button type="button" onClick={reloadWorkouts}>Erneut laden</button></p>}
            {moveError && <p role="alert" className="calendar-error">{moveError} <button type="button" onClick={() => setMoveError('')}>Schließen</button></p>}

            <div className="calendar-head">
              {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(d => <div key={d}>{d}</div>)}
              <div>Woche</div>
            </div>

            {calWeeks.map((week, wi) => {
              const days = week.cells.filter(Boolean);
              const first = days[0].date, last = days[days.length - 1].date;
              const span = `${first.getDate()}.${first.getDate() === last.getDate() ? '' : `–${last.getDate()}.`} ${first.toLocaleDateString('de-DE', { month: 'short' })}`;
              return (
              <div key={wi} className="calendar-week">
                <div className="calendar-week-label">KW {Number(isoWeek(localDate(first)).split('-W')[1])} <span>{span}</span></div>
                {week.cells.map((cell, ci) => cell ? renderDay(cell, ci, `${wi}-${ci}`) : <div key={`e${wi}-${ci}`} className="calendar-day-empty" />)}
                {renderSummary(week, maxSportDuration)}
              </div>
              );
            })}
          </div>
        ) : page === 'dashboard' ? (
          <div className="dashboard-page">
            <Dashboard key={profileVersion} apiBase={API} activities={activities} loading={loading} onOpenActivity={openActivity} onSettingsSaved={setUser} whoopDays={whoopDays} />
          </div>
        ) : null}
        {listOpened && <div hidden={!listVisible}>
          <ActivityList apiBase={API} activities={activities} loading={loading} user={user} phone={phone} searching={searching} onOpenActivity={openActivity} />
        </div>}
        {routesOpened && <div hidden={!routesVisible}>
          <Routes apiBase={API} phone={phone} visible={routesVisible} open={route} leaveRequest={routeLeave} onOpen={openRoute} onToast={showToast} />
        </div>}
        {ai && coachOpened && <div hidden={!coachVisible}>
          <AICoach initialTab={coachTab.tab} initialSection={coachTab.section} tabVersion={coachTab.version} adjustVersion={coachAdjust} todayVersion={todayVersion}
            onboardingVersion={onboardingVersion}
            apiBase={API} workouts={plannedWorkouts} onOpenWorkout={openWorkout}
            onBusyChange={coachBusyChanged} onTodayChanged={setToday}
            onWorkoutsChanged={() => api('/api/workouts').then(saved => { setPlannedWorkouts(saved); setWorkoutLoadError(''); })} />
        </div>}
      </main>
      </div>

      {workoutEditor && <WorkoutEditor apiBase={API} initial={workoutEditor.id ? workoutEditor : null} date={workoutEditor.date} ftp={user?.ftp} maxHr={user?.maxHr} startInLibrary={editorLibrary}
        onClose={() => { setWorkoutEditor(null); setEditorLibrary(false); }}
        onSaved={workout => setPlannedWorkouts(current => [workout, ...current.filter(w => w.id !== workout.id)])}
        onDeleted={id => setPlannedWorkouts(current => current.filter(w => w.id !== id))}
        onImport={() => { setWorkoutEditor(null); openHub(); }} />}
      {hub && <DataHub apiBase={API} initialView={hub.view} initialSelection={hub.selection} activities={activities}
        workouts={plannedWorkouts} workoutLoadError={workoutLoadError}
        onImported={activity => setActivities(current => [activity, ...current.filter(a => a.id !== activity.id)].sort((a, b) => new Date(b.date) - new Date(a.date)))}
        onSynced={reloadActivities}
        onClose={imported => { setHub(null); loadGarmin(); if (imported) { setSelected(null); setPage('dashboard'); window.location.hash = ''; } }}
        onOpen={id => { setHub(null); loadGarmin(); openActivity({ id }); }} />}
      {checkInOpen && today && <CheckInDialog apiBase={API} today={today} onClose={() => setCheckInOpen(false)} onSaved={checkInSaved} onAdjust={adjustAfterCheckIn} />}
      {showWhoop && <WhoopSync apiBase={API} onClose={() => { setShowWhoop(false); loadWhoop(); }} />}
      {showEvents && <EventsDialog apiBase={API} onClose={() => setShowEvents(false)} onChanged={() => setEventsVersion(v => v + 1)} />}
      {showRemote && <RemoteAccess apiBase={API} ai={ai} onClose={() => setShowRemote(false)} />}

      {/* Toast */}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
