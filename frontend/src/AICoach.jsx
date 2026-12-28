import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CoachOverview from './CoachOverview';
import { ClaudePrompt } from './ClaudePrompt';
import { ChangeCard } from './PlanChange';
import { request as send } from './request';
import { localDate } from './workoutModel';
import WeeklyReview, { Notebook } from './WeeklyReview';
import { WeeklyPlanning, WeeklyProgress, weeklyPrompt } from './WeeklyPlanning';
import CoachOnboarding from './CoachOnboarding.jsx';
import CoachPlan, { JobProgress } from './CoachPlan';
import CoachSettings, { SECTIONS } from './CoachSettings';
import { InjuryList, healInjury } from './CoachToday';
import './AICoach.css';

export const GOALS = { event: 'Wettkampf / Event', performance: 'Leistung steigern', fitness: 'Allgemeine Ausdauer' };
// Goal types of earlier profiles, before the goal became sport-neutral.
const GOAL_ALIASES = { cycling_event: 'event', running_event: 'event', marathon: 'event', ftp: 'performance', endurance: 'fitness', general_endurance: 'fitness' };
const EVENT_LABELS = { ride: 'Radsport-Event', run: 'Laufwettkampf', swim: 'Schwimmwettkampf' };
const LEGACY_SPORTS = { cycling_event: ['ride'], running_event: ['run'], marathon: ['run'] };
// An event is named after its sport, so the goal reads "Radsport-Event" or "Triathlon".
export function goalLabel(type, sports) {
  const key = GOAL_ALIASES[type] || type;
  const chosen = sports?.length ? sports : LEGACY_SPORTS[type] || [];
  if (key !== 'event') return GOALS[key];
  return chosen.length === 3 ? 'Triathlon' : chosen.length === 1 ? EVENT_LABELS[chosen[0]] : 'Wettkampf';
}
const TABS = [['overview', 'Übersicht'], ['plan', 'Trainingsplan'], ['review', 'Wochenreview'], ['memory', 'Gedächtnis']];
function place(tab, section) {
  const legacy = { week: 'plan', season: 'plan', profile: 'settings' };
  const area = legacy[tab] || tab;
  return { tab: area === 'settings' || TABS.some(([key]) => key === area) ? area : 'overview',
    section: SECTIONS.some(([key]) => key === section) ? section : 'profile' };
}
const EMPTY_WORKOUTS = [];
const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const tzQuery = () => `timezone=${encodeURIComponent(timezone())}`;
export function isoWeek(date = localDate()) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  // Whole days since 1 January; d is at noon, so the half day must not round a full week up.
  const week = Math.ceil((Math.floor((d - Date.UTC(year, 0, 1)) / 86400000) + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function weekStart(week) {
  const [year, weekNumber] = week.split('-W').map(Number);
  const d = new Date(Date.UTC(year, 0, 4));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + (weekNumber - 1) * 7);
  return d.toISOString().slice(0, 10);
}

// An unfinished setup continues with the last saved step.
function OnboardingStart({ profile, onStart }) {
  const started = (profile.onboarding?.completed || []).some(step => step !== 'created');
  return <section className="coach-card coach-onboarding-start" aria-label="Plan bauen">
    <h2>Lass uns deinen Plan bauen</h2><span className="coach-eyebrow">Ca. 5 Minuten</span>
    <p className="coach-muted">Sportarten, Leistungsdaten, Ziel und Zeitfenster – danach kannst du Claude die Phasen und die ersten drei Wochen planen lassen.</p>
    <div className="coach-actions"><button type="button" className="coach-primary" onClick={onStart}>{started ? 'Weitermachen' : "Los geht's"}</button></div>
  </section>;
}

const FINISH = 'Bearbeite den Auftrag mit next_coach_request und answer_coach_request bis zum Status idle.';
const CREATE = 'Erstelle oder vervollständige meinen in Training Plēnum vorbereiteten Plan über MCP mit create_training_plan (confirm=true). ' + FINISH;
const PROPOSE = 'Prüfe Verfügbarkeit und Belastung. Lege Änderungen mit propose_plan_change vor. Ich bestätige sie in Plēnum.';
const TODAY = 'Lies meinen heutigen Check-in mit get_today und meinen Plan mit get_training_plan in Training Plēnum. Sollte ich das Training heute anpassen? ' + PROPOSE;

export default function AICoach({ initialTab = 'overview', initialSection, tabVersion = 0, adjustVersion = 0,
  onboardingVersion = 0, visible = true, today, apiBase = '', workouts = EMPTY_WORKOUTS,
  onWorkoutsChanged, onOpenWorkout, onBusyChange, onTodayChanged, onDailyCheckInChange, onOpenRemote }) {
  const [view, setView] = useState(() => place(initialTab, initialSection));
  const { tab, section } = view;
  const [data, setData] = useState(null);
  const { profile, plan, overview, connection } = data || {};
  const planActive = plan?.frame?.status === 'active';
  const job = overview?.job;
  const running = job?.status === 'running';
  const [onboarding, setOnboarding] = useState(false);
  const [reviewWeek, setReviewWeek] = useState(null);
  const [adaptPending, setAdaptPending] = useState([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [handoff, setHandoff] = useState(null);
  const prompt = handoff?.text;
  const setPrompt = useCallback((text, move) => setHandoff(text ? { text, move } : null), []);
  const [watchRevision, setWatchRevision] = useState(null);
  const [failedJob, setFailedJob] = useState(null);
  const [draftOpen, setDraftOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const pending = useRef(false);
  const sequence = useRef(0);
  const previous = useRef(null);
  const callbacks = useRef({});
  callbacks.current = { onWorkoutsChanged, onBusyChange, move: handoff?.move };
  const request = useCallback((path, method, body) => send(apiBase, path, method, body), [apiBase]);
  const workoutsById = useMemo(() => Object.fromEntries(workouts.map(w => [w.id, w])), [workouts]);
  useEffect(() => { setVersion(n => n + 1); }, [workouts]);

  // A focus refresh also finds changes made in Claude on another device. Only reads run on page entry.
  const refresh = useCallback(async (calendar = false) => {
    const id = ++sequence.current;
    try {
      const [profile, plan, overview, connection] = await Promise.all([
        request('/api/athlete-profile'), request('/api/coach/plan?' + tzQuery()),
        request('/api/coach/overview?' + tzQuery()), request('/api/coach/connection'),
      ]);
      if (id !== sequence.current) return;
      const prev = previous.current;
      const changed = prev && prev.revision !== plan.revision;
      // A manual calendar move updates the session without changing the plan revision.
      const move = callbacks.current.move;
      const moved = move && plan.weeks[move.week]?.sessions.some(s => s.id === move.sessionId && s.rendered.date === move.moveTo);
      const newJob = overview.job && overview.job.id !== prev?.job?.id;
      const proposed = overview.proposals.some(p => !prev?.proposals.some(old => old.proposalId === p.proposalId));
      // Do not surface historical failures from the previous provider on every visit.
      if (overview.job?.status === 'failed' && (['create', 'weekly'].includes(overview.job.kind) || (prev && (newJob || prev.job?.status === 'running')))) {
        setFailedJob(overview.job.id);
      }
      if (prev && (newJob || proposed || moved)) { setWatchRevision(null); setPrompt(''); }
      if (overview.job?.kind === 'adapt' && (newJob || prev?.job?.status === 'running')) setAdaptPending([]);
      previous.current = { ...overview, revision: plan.revision };
      setData({ profile, plan, overview, connection });
      setError('');
      if (calendar || changed || moved) {
        setVersion(v => v + 1);
        await Promise.resolve(callbacks.current.onWorkoutsChanged?.());
      }
    } catch (e) { if (id === sequence.current) setError(e.message); }
  }, [request, setPrompt]);
  useEffect(() => {
    if (!visible) return;
    refresh();
    const focus = () => refresh();
    window.addEventListener('focus', focus);
    return () => window.removeEventListener('focus', focus);
  }, [visible, refresh]);
  useEffect(() => {
    if (!running && !(visible && watchRevision !== null)) return;
    let cancelled = false;
    let timer;
    async function update() {
      if (running) {
        try {
          const result = await request('/api/coach/plan/' + job.kind + '/' + encodeURIComponent(job.id));
          if (cancelled) return;
          if (result.job.status === 'running') {
            setData(old => old.overview.job?.id === job.id && old.overview.job.status === 'running'
              ? { ...old, overview: { ...old.overview, job: result.job } } : old);
          } else await refresh(true);
        } catch { if (!cancelled) await refresh(); }
      } else await refresh();
      if (!cancelled) timer = setTimeout(update, running ? 3500 : 10000);
    }
    timer = setTimeout(update, running ? 3500 : 10000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [refresh, request, running, job?.id, job?.kind, visible, watchRevision]);
  useEffect(() => {
    if (watchRevision === null) return;
    // A proposal can already have been approved in Claude by the time the athlete returns.
    if (plan?.revision !== watchRevision) {
      setWatchRevision(null);
      setPrompt('');
      return;
    }
    const timer = setTimeout(() => setWatchRevision(null), 30 * 60 * 1000);
    return () => clearTimeout(timer);
  }, [watchRevision, plan?.revision, setPrompt]);
  useEffect(() => { callbacks.current.onBusyChange?.(busy || (running ? 'Claude plant …' : '')); }, [busy, running]);

  const setTab = useCallback((key, part) => {
    setView(current => place(key, part || current.section));
    setPrompt(''); setWatchRevision(null); setNotice('');
    if (key === 'review') setReviewWeek(null);
  }, [setPrompt]);
  function openReview(week) { setTab('review'); setReviewWeek(week); }
  function planWeek() {
    setTab('overview');
    setPrompt(weeklyPrompt(overview.reviewWeek));
  }
  const shownTab = useRef(tabVersion);
  useEffect(() => {
    if (shownTab.current === tabVersion) return;
    shownTab.current = tabVersion;
    setTab(initialTab, initialSection || 'profile');
  }, [tabVersion, initialTab, initialSection, setTab]);
  const shownOnboarding = useRef(0);
  useEffect(() => {
    if (onboardingVersion !== shownOnboarding.current) { shownOnboarding.current = onboardingVersion; setOnboarding(true); }
  }, [onboardingVersion]);
  const shownAdjust = useRef(0);
  useEffect(() => {
    if (!plan || adjustVersion === shownAdjust.current) return;
    shownAdjust.current = adjustVersion;
    setTab('overview');
    if (planActive) setPrompt(TODAY);
  }, [adjustVersion, plan, planActive, setPrompt, setTab]);
  const promptPanel = useRef(null);
  useEffect(() => { if (prompt) promptPanel.current?.focus(); }, [prompt]);
  function ask(ref, message) {
    if (ref.moveTo) {
      setPrompt(`Verschiebe in Training Plēnum nur die Einheit mit ID ${ref.sessionId} auf den ${ref.moveTo}. ` +
        'Speichere direkt mit update_planned_workout. Ändere nur das Datum.', ref);
      return;
    }
    if (ref.kind === 'phase') {
      setPrompt('Rufe in Training Plēnum über MCP get_training_phases auf. Besprich mit mir, wie ich die Phase mit ID ' +
        ref.phaseId + ' ändern möchte. Nutze propose_phase_change und zeige mir die Folgen. ' +
        'Übernimm den Vorschlag erst nach meiner Freigabe mit confirm_plan_change.');
      return;
    }
    const session = ref.sessionId ? ' Es geht um die Einheit mit ID ' + ref.sessionId + '.' : '';
    setPrompt('Hole in Training Plēnum über MCP get_training_plan für ' + ref.week + '.' + session + ' ' +
      (message || 'Besprich mit mir, wie ich diese Woche anpassen möchte.') + ' ' + PROPOSE);
  }
  function advance(trigger) {
    setPrompt('Ergänze meinen Plan in Training Plēnum mit advance_training_plan (confirm=true, trigger="' + trigger + '"). ' + FINISH);
  }
  async function run(label, action) {
    if (pending.current) return;
    pending.current = true; setBusy(label); setError(''); setNotice('');
    try { await action(); } catch (e) { setError(e.message); }
    finally { pending.current = false; setBusy(''); }
  }
  function adapt(changes, { rebuildAll = false } = {}) {
    run('Planung wird vorbereitet …', async () => {
      const areas = [...new Set([...changes, ...adaptPending])];
      if (adaptPending.length) {
        await request('/api/coach/plan/adapt', 'POST', { changes: areas, later: true });
        setAdaptPending([]); await refresh();
      }
      setTab('plan');
      setPrompt('Passe meinen Plan in Training Plēnum mit adapt_training_plan an (confirm=true, changes=' +
        JSON.stringify(areas) + ', rebuildAll=' + rebuildAll + '). Zeige mir Änderungen bestehender Wochen zur Freigabe. ' + FINISH);
    });
  }
  function decide(change, action) {
    const confirm = action === 'confirm';
    run('Vorschlag wird geprüft …', async () => {
      try {
        await request('/api/coach/proposals/' + encodeURIComponent(change.proposalId) + '/' + action, 'POST', confirm ? { confirm: true } : {});
        setNotice(confirm ? 'Änderung übernommen.' : 'Vorschlag verworfen.');
      } finally { await refresh(confirm); }
    });
  }
  function stopJob() {
    run('Planung wird gestoppt …', async () => {
      await request('/api/coach/plan/jobs/' + encodeURIComponent(job.id) + '/stop', 'POST', {});
      await refresh(true);
      setNotice(job.kind === 'weekly' ? 'Wochenplanung gestoppt. Ein gespeicherter Bericht bleibt erhalten.'
        : 'Planung gestoppt. Bereits geplante Wochen bleiben erhalten.');
    });
  }
  function reset(restart) {
    run(restart ? 'Neuer Plan wird vorbereitet …' : 'Plan wird beendet …', async () => {
      const result = planActive && await request('/api/coach/plan/reset?' + tzQuery(), 'POST', {});
      const completed = (profile.onboarding?.completed || []).filter(step => !['period', 'ready', 'created'].includes(step));
      await request('/api/athlete-profile', 'PUT', { onboarding: { completed } });
      setAdaptPending([]); setTab('overview'); await refresh(true);
      if (restart) setOnboarding(true);
      else setNotice('Plan beendet. ' + (result.deletedWorkouts ? result.deletedWorkouts +
        (result.deletedWorkouts === 1 ? ' Workout wurde' : ' Workouts wurden') + ' aus dem Kalender entfernt. ' : '') +
        'Vergangene Wochen bleiben im Verlauf.');
    });
  }
  function heal(injury) {
    run('Beschwerde wird aktualisiert …', async () => {
      onTodayChanged?.(await healInjury(apiBase, injury.id));
      setNotice(injury.label + ' als ausgeheilt gespeichert.');
      await refresh();
    });
  }

  const planning = tab === 'overview' || tab === 'plan';
  const weekly = planActive && !!plan.weeks?.[overview.reviewWeek];
  const canPlanWeek = weekly && !running && !overview.proposals.length &&
    (overview.reviewOpen || !overview.weeklyPlan || ['expired', 'discarded'].includes(overview.weeklyPlan.status));
  return <div className="ai-coach">
    <div className="coach-heading">
      <nav className="coach-tabs" aria-label="Coach Bereiche">{TABS.map(([key, label]) =>
        <button type="button" key={key} aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>{label}
          {key === 'review' && overview?.reviewOpen && <span className="coach-tab-dot" aria-label="Wochenreview offen" />}
          {key === 'overview' && overview?.proposals.length > 0 && <span className="coach-tab-dot" aria-label="Planänderung offen" />}
        </button>)}</nav>
      <button type="button" aria-pressed={tab === 'settings'} onClick={() => setTab(tab === 'settings' ? 'overview' : 'settings')}>
        {tab === 'settings' ? 'Zur Übersicht' : 'Profil & Planoptionen'}
      </button>
    </div>
    {error && <div role="alert" className="coach-message error">{error}<button onClick={() => refresh()}>Erneut laden</button></div>}
    {notice && <div role="status" className="coach-message success">{notice}</div>}
    {busy && <div role="status" className="coach-message">{busy}</div>}
    {!data && !error && <p role="status" className="coach-muted">Trainingsplan wird geladen …</p>}
    {running && (job.kind === 'weekly' ? <WeeklyProgress job={job} stopping={!!busy} onStop={stopJob} />
      : <JobProgress job={job} stopping={!!busy} onStop={stopJob} />)}
    {data && <>
      {planning && job?.status === 'stopped' && job.kind === 'create' && !prompt && <div className="coach-message">
        <span>Die Erstellung wurde angehalten. Gespeicherte Wochen bleiben erhalten.</span>
        <button onClick={() => setPrompt(CREATE)}>Planung fortsetzen</button>
      </div>}
      {planning && job?.status === 'failed' && failedJob === job.id && !prompt && <div role="alert" className="coach-message error">{job.error || 'Planung unterbrochen.'}
        {job.kind === 'create' && <button onClick={() => setPrompt(CREATE)}>Planung fortsetzen</button>}</div>}
      {planning && prompt && <section className="coach-card coach-handoff" tabIndex="-1" ref={promptPanel} aria-label="Auftrag für Claude">
        <div className="coach-section-heading"><h2>In Claude fortsetzen</h2><button onClick={() => { setPrompt(''); setWatchRevision(null); }}>Schließen</button></div>
        {connection.configured ? <>
          <p>Schicke den Auftrag in Claude mit dem Training-Plēnum-Connector ab. {handoff.move
            ? 'Claude verschiebt die Einheit direkt im Kalender.' : 'Danach siehst du den Fortschritt und offene Vorschläge hier.'}</p>
          <ClaudePrompt prompt={prompt} onStart={() => setWatchRevision(plan.revision)} />
        </> : <p>Gib unter „Claude & Fernzugriff“ das Coaching frei. <button onClick={onOpenRemote}>Claude verbinden</button></p>}
      </section>}
      {tab === 'overview' && weekly && !prompt && !running && <WeeklyPlanning overview={overview}
        manual={plan.settings?.replanMode === 'manual'} onStart={planWeek} onReview={openReview} />}
      {planning && overview.proposals.length > 0 && <section className="coach-card coach-proposals" aria-label="Offene Planänderungen">
        <h2>Offene Planänderungen · {overview.proposals.length}</h2>
        {overview.proposals.map(change => <ChangeCard key={change.proposalId} change={change} busy={!!busy || running}
          onConfirm={() => decide(change, 'confirm')} onDiscard={() => decide(change, 'discard')} />)}
      </section>}
      {planning && overview.dueWeek && !running && !prompt && !(tab === 'overview' && canPlanWeek) && <div className="coach-message"><span>{overview.dueWeek} ist zur Planung bereit.</span>
        <button onClick={() => advance('auto')}>Mit Claude weiterplanen</button></div>}
      {tab === 'overview' && <>
        {!planActive && !running && !prompt && <OnboardingStart profile={profile} onStart={() => setOnboarding(true)} />}
        <CoachOverview overview={overview} plan={plan} onPlan={() => setTab('plan')} onReview={openReview} onRefresh={() => refresh()}
          onEditEvent={id => setView({ tab: 'settings', section: 'events', eventId: id })} />
      </>}
      {tab === 'review' && <WeeklyReview request={request} apiBase={apiBase} week={reviewWeek} plan={plan} onWeek={setReviewWeek}
        onPlanWeek={canPlanWeek ? planWeek : null} planningWeek={overview.reviewWeek}
        onChanged={() => refresh()} onOverview={() => setTab('overview')} onSettings={onOpenRemote} connected={connection.configured} />}
      {(tab === 'memory' || draftOpen) && <div hidden={tab !== 'memory'}>
        <Notebook request={request} onDirty={setDraftOpen} />
      </div>}
      {tab === 'plan' && <CoachPlan apiBase={apiBase} version={version} workoutsById={workoutsById} advance={job} allowWrite={connection.claude?.allowWrite}
        onReview={openReview} reports={plan.weeklyReports} pendingChanges={adaptPending} onAsk={ask} onStart={() => setOnboarding(true)}
        onAdvance={() => advance('manual')} onAdapt={adapt} onChanged={() => refresh(true)} onOpenWorkout={onOpenWorkout} onHorizon={() => refresh()} />}
      {tab === 'settings' && <>
        <CoachSettings apiBase={apiBase} section={section} eventId={view.eventId} onSection={part => setTab('settings', part)} planActive={planActive}
          dailyCheckIn={today?.dailyCheckIn} onDailyCheckInChange={onDailyCheckInChange}
          pending={adaptPending} onPending={setAdaptPending} onChanged={() => refresh(true)} onAdapt={adapt} onEndPlan={() => reset(false)} onNewPlan={() => reset(true)} />
        {section === 'profile' && today && <InjuryList injuries={today.injuries} busy={!!busy} onHeal={heal} />}
      </>}
    </>}
    {onboarding && <CoachOnboarding apiBase={apiBase} onClose={() => { setOnboarding(false); refresh(); }}
      onPrepared={() => { setOnboarding(false); setTab('overview'); setPrompt(CREATE); refresh(); }} />}
  </div>;
}
