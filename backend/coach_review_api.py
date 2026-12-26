"""Week reports and athlete feedback for the local UI and Claude's MCP tools."""
from copy import deepcopy
from datetime import datetime, time, timedelta, timezone
import json

from flask import request, jsonify
from sqlalchemy.orm import defer

from coach_chat import SETTINGS_SCHEMA, WEEK_HOURS_SCHEMA
from coach_templates import SESSION_SCHEMA
from coach_domain import CoachError, response_schemas, iso_week, week_start, text, num, obj, validate
from coach_memory import read_memory, write_memory, append_observations, revision, LOCK
from coach_race import next_race
from coach_review import compare, session_info, calendar_info, review_week, key_type

WEEK = {'type': 'string', 'pattern': r'^\d{4}-W\d{2}$'}
NONEMPTY = lambda n: {**text(n), 'pattern': r'\S'}
OBSERVATION = obj({'finding': NONEMPTY(300), 'evidence': NONEMPTY(250),
                   'confidence': {'enum': ['niedrig', 'mittel', 'hoch']},
                   'category': {'enum': ['Erkenntnis', 'Stärke', 'Schwäche', 'Belastungsreaktion']}})
OBSERVATION['required'] = ['finding', 'evidence', 'confidence']
SINGLE_OBSERVATION = obj({'week': WEEK, **OBSERVATION['properties']})
SINGLE_OBSERVATION['required'] = ['week', *OBSERVATION['required']]
FEEDBACK = obj({'week': WEEK, 'workoutId': NONEMPTY(80),
                'status': {'enum': ['completed', 'missed', 'replaced', 'auto']},
                'activityId': text(80, True), 'effort': num(1, 10, True, True), 'note': text(400)})
FEEDBACK['required'] = ['week', 'workoutId', 'status']
REPORT = obj({'week': WEEK, 'revision': NONEMPTY(32), 'summary': NONEMPTY(1200),
              'keySessions': {'type': 'array', 'maxItems': 50,
                              'items': obj({'workoutId': NONEMPTY(80), 'assessment': NONEMPTY(700)})},
              'strategy': obj({'goalAssessment': NONEMPTY(700), 'direction': {'enum': ['halten', 'reduzieren', 'steigern', 'prüfen']},
                               'nextWeek': NONEMPTY(900), 'nextBlock': NONEMPTY(900)}),
              'observations': {'type': 'array', 'maxItems': 5, 'items': OBSERVATION}})
# Optional, so older Claude tasks and reports are still valid.
REPORT['properties']['strategy']['properties']['followUp'] = NONEMPTY(400)
REPORT['properties']['raceAssessment'] = obj({
    'eventId': NONEMPTY(100), 'status': {'enum': ['voraus', 'im Soll', 'Rückstand', 'offen']},
    'gap': NONEMPTY(500), 'nextTest': NONEMPTY(400)})
SHORT_SESSION = deepcopy(SESSION_SCHEMA)
SHORT_SESSION['properties']['params']['required'] = []
CHANGE = obj({'summary': NONEMPTY(200), 'weeks': {'type': 'array', 'maxItems': 520,
              'items': response_schemas(SHORT_SESSION)['patch']}, 'weekHours': WEEK_HOURS_SCHEMA,
              'settings': {**SETTINGS_SCHEMA, 'required': []}})
CHANGE['required'] = ['summary']
REVIEW_PROMPT = (
    'Mach mein Wochenreview in Training Plēnum. Hole get_weekly_review, get_training_plan, get_training_progress und '
    'get_coach_memory. Kläre offene Zuordnungen mit mir und aktualisiere danach die Daten. Prüfe jede Schlüsseleinheit '
    'einzeln, besonders VO₂max und Schwelle. Vergleiche Wiederholungen, Dauer, Zielbereich, Verlauf und Datenqualität. '
    'Werte die Zeit im Ziel und die Mittelwerte getrennt aus. Benenne verkürzte Intervalle, Schätzungen und fehlende '
    'Messwerte. Unterscheide fehlende Aufzeichnung, Ersatz und Ausfall. Begründe die Entscheidung für Umfang, Intensität, '
    'Erholung und Schlüsseleinheiten anhand von Ziel, Verlauf und Zeitfenstern. Schätze Zielerreichung und den nächsten '
    'Block ein. Für das aktuelle Rennen aus get_training_progress.event gib raceAssessment mit eventId, Stand '
    'relativ zur aktuellen Phase und verbleibenden Zeit, belegter Lücke und nächstem messbaren Test an. '
    'Bei unzureichenden Daten Status offen. Zeitablauf, Trainingsumfang und längste Einheit sind keine '
    'Wettkampfprognose. Speichere Bericht und belegte Erkenntnisse ausschließlich mit save_weekly_review in Plēnum. '
    'Kennzeichne Erkenntnisse nach Möglichkeit mit der passenden category (Stärke, Schwäche, Belastungsreaktion '
    'oder Erkenntnis). Lege kein eigenes Langzeitgedächtnis an. Nutze für Änderungen '
    'an Einheiten propose_plan_change, für die Periodisierung get_training_phases und propose_phase_change. '
    'Prüfe für jeden Block Rhythmus, Erholung, Wochenstunden, Schwerpunkt und Intervallformen. '
    'Zeige mir die Folgen und warte auf meine ausdrückliche Bestätigung.'
)


def digest(value):
    return revision(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')))


def register_reviews(app, db, Activity, user_id, zone, current_plan, save_plan, workouts, profile, whoop_day):
    def today():
        return datetime.now(zone()).date()

    def week_data(week, plan):
        first = week_start(week)
        last = first + timedelta(days=7)
        now = today()
        if first > now:
            raise CoachError('Für kommende Wochen gibt es noch keinen Rückblick.')
        value = plan['weeks'].get(week, {})
        current = [session_info(s) for s in value.get('sessions', []) if s['template'] != 'rest']
        owned = {w['id'] for w in current}
        for row in workouts().values():
            w = row.to_dict()
            if w['id'] not in owned and first.isoformat() <= w['date'] < last.isoformat():
                current.append(calendar_info(w))
        original = value.get('originalSessions', plan.get('calendarBaselines', {}).get(week, current))
        feedback = plan.get('sessionFeedback', {}).get(week, {})
        first_stamp = datetime.combine(first, time.min)
        # Allow one extra day on either side for FIT (UTC); manual activities are local.
        rows = Activity.query.filter(Activity.user_id == user_id, Activity.date >= first_stamp - timedelta(days=1),
                                     Activity.date < first_stamp + timedelta(days=8)).options(defer(Activity.time_series)).order_by(
                                         Activity.date, Activity.id).all()
        activities = []
        needs_detail = {w['sport'] for w in original + current if key_type(w)}
        for row in rows:
            details = json.loads(row.fit_details or '{}')
            day = (row.date.replace(tzinfo=timezone.utc).astimezone(zone()) if details else row.date).date()
            if first <= day < last and day <= now:
                activities.append({'id': row.id, 'date': day.isoformat(), 'sport': row.sport, 'title': row.title,
                                   'minutes': round(row.duration, 2) if row.duration is not None else None,
                                   'timerSeconds': details.get('timerSeconds'), 'elapsedSeconds': details.get('elapsedSeconds'),
                                   'laps': details.get('laps') or [],
                                   'records': json.loads(row.time_series or '[]') if row.sport in needs_detail else []})
        missed = set(value.get('missedSessions') or []) - set(feedback)
        result = compare(week, now, original, current, activities, feedback, missed)
        checkins = [c for c in profile()['checkIns'] if first.isoformat() <= c['date'] < last.isoformat()]
        result.update(athleteReview=value.get('review'), focus=value.get('focus'), checkIns=checkins,
                      recovery=[{'date': d.isoformat(), **info} for d in (first + timedelta(days=i) for i in range(7))
                                if d <= now and (info := whoop_day(d))])
        report = plan.get('weeklyReports', {}).get(week)
        evidence = digest(result)
        result.update(report=report, stale=bool(report and report['evidence'] != evidence),
                      revision=digest([evidence, report]), evidence=evidence)
        return result

    def remember_calendar(plan, week):
        if week in plan['weeks'] or week in plan.get('calendarBaselines', {}):
            return
        start = week_start(week)
        plan.setdefault('calendarBaselines', {})[week] = [
            calendar_info(w) for w in (row.to_dict() for row in workouts().values())
            if start.isoformat() <= w['date'] < (start + timedelta(weeks=1)).isoformat()]

    @app.get('/api/coach/weekly-review')
    def weekly():
        week = request.args.get('week') or review_week(today())
        plan = current_plan()
        result = week_data(week, plan)
        start = week_start(week)
        result.update(recommendedWeek=review_week(today()), today=today().isoformat(),
                      previous=iso_week(start - timedelta(weeks=1)) if week > '1970-W01' else None,
                      next=iso_week(start + timedelta(weeks=1)) if week < iso_week(today()) else None,
                      history=sorted(plan.get('weeklyReports', {}), reverse=True),
                      prompt=f'Mach mein Wochenreview für {week} in Training Plēnum über MCP. Nutze get_weekly_review, '
                             'get_training_progress, Trainingsplan und Coach-Gedächtnis. Bewerte für die aktuelle Review-Woche '
                             'bei einem Wettkampf auch raceAssessment mit Stand zur Phase, Lücke und nächstem Test. '
                             'Kläre offene Zuordnungen mit mir. Analysiere '
                             'die Schlüsseleinheiten und speichere Bericht, Strategie und belegte Erkenntnisse nur in '
                             'Plēnum mit save_weekly_review. Warte vor Planänderungen auf meine Freigabe.')
        return jsonify(result)

    @app.put('/api/coach/session-feedback')
    def save_feedback():
        data = validate(request.get_json(silent=True), FEEDBACK)
        week, key, identity = data['week'], data['workoutId'], data.get('activityId')
        plan = current_plan()
        review = week_data(week, plan)
        session = next((s for s in review['sessions'] if s['id'] == key), None)
        if not session or session['date'] > today().isoformat():
            raise CoachError('Die Einheit ist unbekannt oder liegt noch in der Zukunft.')
        if identity:
            activity = next((a for a in review['activities'] if a['id'] == identity), None)
            if not activity or data['status'] not in ('completed', 'replaced'):
                raise CoachError('Bitte eine Aktivität aus dieser Woche auswählen.')
            if data['status'] == 'completed' and activity['sport'] != session['sport']:
                raise CoachError('Andere Sportart. Bitte als Ersatztraining markieren.')
        remember_calendar(plan, week)
        choices = plan.setdefault('sessionFeedback', {}).setdefault(week, {})
        worked = plan['weeks'].get(week)
        if worked and key in {s['id'] for s in worked['sessions']}:
            missed = set(worked.get('missedSessions') or [])
            missed.discard(key)
            if data['status'] == 'missed':
                missed.add(key)
            worked['missedSessions'] = sorted(missed)
        if data['status'] == 'auto':
            choices.pop(key, None)
        else:
            if identity and any(k != key and v.get('activityId') == identity for k, v in choices.items()):
                raise CoachError('Die Aktivität wurde bereits einer anderen Einheit zugeordnet.')
            choices[key] = {k: v for k, v in data.items() if k not in ('week', 'workoutId')}
        save_plan(plan)
        db.session.commit()
        return jsonify(saved=True, week=week)

    @app.put('/api/coach/weekly-review')
    def save_report():
        data = request.get_json(silent=True)
        report = store_report(data)
        return jsonify(week=data['week'], saved=True, strategy=report['strategy'],
                       next='Einheiten über propose_plan_change oder Phasen über propose_phase_change separat zur Freigabe vorlegen.')

    def store_report(data):
        """Manual reviews and weekly jobs share revision, evidence and memory checks."""
        validate(data, REPORT)
        week = data['week']
        with LOCK:
            plan = current_plan()
            reviewed = week_data(week, plan)
            if reviewed['partial']:
                raise CoachError('Die Woche kann ab Sonntag abgeschlossen werden.')
            if data['revision'] != reviewed['revision']:
                raise CoachError('Die Woche hat sich geändert. Bitte den Rückblick neu laden.')
            keys = {s['id'] for s in reviewed['sessions'] if s['keyType']}
            comments = [s['workoutId'] for s in data['keySessions']]
            if len(set(comments)) != len(comments) or keys != set(comments):
                raise CoachError('Bitte jede Schlüsseleinheit genau einmal bewerten, bei fehlenden Daten als offen.')
            report = {k: data[k] for k in ('summary', 'keySessions', 'strategy')}
            race = next_race(profile(), today())
            if 'raceAssessment' in data:
                if not race or data['raceAssessment']['eventId'] != race['id'] or week != review_week(today()):
                    raise CoachError('Bitte den Wettkampf und die aktuelle Review-Woche erneut abrufen.')
                report['raceAssessment'] = data['raceAssessment']
            if race and week == review_week(today()):
                report['raceGoal'] = race
            report.update(savedAt=datetime.now(timezone.utc).isoformat(timespec='seconds'), evidence=reviewed['evidence'])
            remember_calendar(plan, week)
            plan.setdefault('weeklyReports', {})[week] = report
            save_plan(plan)
            db.session.flush()
            append_observations(db, week, data['observations'])
            db.session.commit()
        return report

    @app.route('/api/coach/memory', methods=['GET', 'PUT'])
    def memory():
        if request.method == 'GET':
            return jsonify(read_memory(db))
        data = validate(request.get_json(silent=True), obj({'revision': text(32), 'markdown': text(56000)}))
        return jsonify(write_memory(db, data['markdown'], data['revision']))

    @app.post('/api/coach/observations')
    def observation():
        data = validate(request.get_json(silent=True), SINGLE_OBSERVATION)
        if week_start(data['week']) > today():
            raise CoachError('Die Beobachtung liegt in der Zukunft.')
        return jsonify(saved=True, revision=append_observations(db, data['week'], [data])['revision'])

    return week_data, store_report
