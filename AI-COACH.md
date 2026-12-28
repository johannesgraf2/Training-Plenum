# Coach mit Claude über MCP

Training Plēnum berechnet den Trainingsvergleich lokal. Claude analysiert die Ausführung und plant auf Basis der freigegebenen Daten. In der App gibt es keinen Modellschlüssel und keine Modellwahl.

## Einrichtung und erster Plan

1. Backend-Abhängigkeiten aktualisieren: `backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt` aus dem TrainHub-Verzeichnis. Die Erweiterung benötigt zusätzlich `cryptography` und `jsonschema`.
2. Der lokale Serverschlüssel für die Garmin- und MCP-Anmeldung liegt standardmäßig unter `.run/ai-encryption-key.txt`. Bestehende Schlüssel weiterverwenden.
3. Die Schlüsseldatei getrennt von der Datenbank sichern. Wer den Schlüssel selbst verwalten möchte, setzt `TRAINHUB_AI_ENCRYPTION_KEY` in der Umgebung des Backend-Prozesses; die Variable hat Vorrang vor der Datei. `TRAINHUB_AI_ENCRYPTION_KEY_FILE` wählt einen anderen Dateipfad. Im Docker-Setup liegt die Datei über diese Variable unter `/app/data/ai-encryption-key.txt`, also neben der Datenbank im gemounteten `backend/data`. Einen eigenen Schlüssel erzeugt:

   ```powershell
   backend/.venv/Scripts/python.exe -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
   ```

   Ein bereits laufendes Backend muss neu gestartet werden, damit es einen geänderten Schlüssel übernimmt. `start-local.ps1` ersetzt einen bereits auf Port 5000 laufenden Prozess nicht.
4. Nach Frontend-Änderungen in `frontend` mit `npm run build` neu bauen. Backend wie gewohnt über `app.py` starten; dessen Initialisierung ergänzt die Coach-Tabellen und das `locked`-Feld vorhandener geplanter Workouts.
5. [Claude mit Training Plēnum verbinden](CLAUDE-UND-TAILSCALE.md) und unter **Claude & Fernzugriff** die Stufe **Coaching** wählen. Bestehende Lesezugänge benötigen diese zusätzliche Freigabe.
6. Öffne **Coach → Übersicht** oder **Trainingsplan** und hinterlege Sportarten, Leistungsdaten, Ziel und Zeitfenster.
7. Wähle **Weiter zu Claude**. Schicke den vorbereiteten Auftrag in Claude ab. Claude ruft `create_training_plan` auf und arbeitet die Phasen und ersten Wochen über MCP aus. Der Kalender übernimmt die geprüften neuen Wochen direkt.

## Bereiche des Coachs

| Bereich | Inhalt |
| --- | --- |
| **Übersicht** | Block, Wochenziel, Trainingsstand zum Wettkampf, letzte Einschätzung, offene Änderungen und nächstes Wochenreview |
| **Trainingsplan** | Phasen, Stunden und Belastung, ausgearbeitete und vorgemerkte Wochen, Einheiten und Verlauf |
| **Wochenreview** | Soll-Ist-Vergleich, Zuordnungen, Intervallanalyse, Strategie, Historie und Vorlage für eine Claude-Aufgabe |
| **Gedächtnis** | Lokale Markdown-Datei mit belegten Erkenntnissen, Stärken, Schwächen und Belastungsreaktionen |

Den Check-in öffnest oder änderst du auf der Startseite. **Profil & Planoptionen** führt zu den Editoren. Die Verbindungsrechte findest du unter **Claude & Fernzugriff**.

### Trainingsstand zum Wettkampf

Die Übersicht bevorzugt das nächste A-Event. Fehlt es, erscheint der nächste andere Wettkampf. Die Vorbereitungszeit reicht vom Planstart bis zum Renntag. Für die vergangenen 28 abgeschlossenen Tage vergleicht Plēnum die geplanten und aufgezeichneten Minuten der Wettkampfsportarten in ausgearbeiteten Planwochen. Fehlende Aufzeichnungen bleiben offen. Mehr Training bedeutet hier nur mehr aufgezeichnete Zeit.

Für Radrennen zeigt die Übersicht zusätzlich die besten gemessenen Leistungen über 5 und 20 Minuten im jeweiligen Zeitraum. Über **Zielwerte ergänzen** gelangst du direkt zum gewählten Rennen. Für Einzelwettkämpfe stehen die längste Strecke und die meisten Höhenmeter einer Einheit in den letzten 42 Tagen neben den Zielwerten und den Bestwerten der 42 Tage davor. Der Zeitvergleich berücksichtigt die verstrichene Gesamtzeit bei gleicher bis höchstens einem Prozent längerer Strecke sowie durchgehende Laufabschnitte über die Zieldistanz aus dem Bestwert-Cache. Kürzere Einheiten werden nicht hochgerechnet. Mehrtages- und Kombinationswettkämpfe erhalten keinen solchen Einzelvergleich.

Claude kann im aktuellen Wochenbericht über `raceAssessment` den Stand zur Phase, eine belegte Lücke und einen nächsten Test benennen. Die Übersicht zeigt diese Einschätzung nur für das unveränderte Ziel und bei aktuellen Berichtsdaten. Die Messwerte liefern keine Prognose für den Renntag.

## Einstellungen und Plan anpassen

`CoachSettings.jsx` zeigt einen Abschnitt nach dem anderen:

| Abschnitt | Inhalt |
| --- | --- |
| Athletenprofil | Regelmäßige Sportarten (`sports`), Gewicht, Alter, Einschränkungen und aktueller Zustand. |
| Sportarten im Plan | Rad, Laufen (`goal.sports`) und Kraft (`preferences.gymAvailability`) mit Primärmetrik je Sportart; Sportarten kommender Events sind gesperrt. |
| Leistungsdaten | FTP und Schwellenpace mit Herkunft („Aus deinen Daten“, „Selbst eintragen“, „Testen lassen“) sowie max. HF. |
| Verfügbarkeiten | Zeitfenster je Wochentag wie in B5, Wochenmaximum, Ruhetage, „Zwei Ruhetage hintereinander“, Tage für die lange Einheit, empfohlene Wochenstunden und **Ausnahmen** (von–bis, „Keine Zeit“ oder „Weniger Zeit“ mit Minuten pro Tag, Notiz). |
| Events & Ziele | Events anlegen, bearbeiten, löschen; ohne A-Event ein Ziel ohne Event; das Planende eines laufenden Plans. Das letzte kommende A-Event wird zusätzlich als `goal` (Name, Datum) gespeichert, die Startseite zählt darauf herunter. |
| Datenquellen | Garmin, WHOOP, Dateien und die Datenbasis mit dem kompakten Snapshot. |
| Coach-Verhalten | Nachplanen (`afterReview`, `sunday`, `manual`) und Morgen-Check-in an/aus. |
| Plan | **Plan neu erstellen** (beendet den laufenden Plan und startet das Onboarding beim Zeitraum, alle anderen Angaben sind vorausgefüllt) und **Plan beenden**. |

**Soll ich deinen Plan daran anpassen?** Nach dem Speichern planrelevanter Änderungen (Verfügbarkeiten, Events, Leistungsdaten, Sportarten im Plan, Planende) fragt der Coach nach, solange ein Plan läuft. Weitere Änderungen sammeln sich in derselben Frage.

- **Mit Claude anpassen** merkt die geänderten Bereiche vor und bereitet den Auftrag für `adapt_training_plan` vor. Bei Änderungen an Events oder Planende kann Claude spätere Phasen direkt neu festlegen. Anpassungen ausgearbeiteter Wochen erscheinen zur Prüfung in Plēnum.
- **Später** speichert die Bereiche in `plan.adapt`. Der Plan zeigt dann „Deine Einstellungen haben sich geändert“ mit **Plan anpassen**. Ein erfolgreicher Durchlauf löscht den Hinweis, ein fehlgeschlagener lässt ihn stehen.
- Der Start eines laufenden Plans bleibt fest; `PUT /api/coach/plan/settings` lehnt einen anderen Start ab. Für einen neuen Start wird der Plan neu erstellt.

**Bestandsdaten:** Laufende und kommende Trainingsblöcke aus der Zeit vor den Phasen erscheinen als Phasen eines Plans (`plan.frame.source: "adopted"`), zusammen mit den Blöcken des Saisonplans, die danach noch offen sind. Diese bekommen den vorgeschlagenen Rhythmus ihres Typs und den Wunschumfang als Zielstunden. Fehlen `plan.settings`, beginnen sie mit dem Saisonstart (bzw. dem ersten dieser Blöcke) und enden mit dem letzten Block; Nachplanen steht auf `afterReview`. Die Übernahme geschieht beim Lesen und wird mit der nächsten Änderung gespeichert; der Saisonplan bleibt als Datensatz erhalten. Ein Onboarding gibt es nur ohne Plan: Ohne laufenden oder kommenden Block (auch bei einem Saisonplan, dessen erster Block nie angelegt wurde) und nach **Plan beenden** startet es über die Karte in Heute.

## AI-Features ausschalten

Der Schalter **AI-Features** im Menü oben rechts (`aiEnabled` in `PUT /api/user`, gilt auf allen Geräten) blendet alles aus, was mit KI zu tun hat: Coach, Onboarding, Morgen-Check-in, Trainingsphase und Zeitplan, den Hinweis bei schlechter Erholung und die Einrichtung von Claude. Der Server hält sich ebenfalls daran:

- Anfragen an Claude werden abgelehnt. Eine laufende Planung endet mit einer Meldung, ihre Antwort wird nicht gespeichert.
- `/mcp` beantwortet Claude jede Anfrage mit einem Fehler. Token und Freigaben bleiben erhalten.
- Mit **Behalten** fixierte Einheiten lassen sich verschieben, ändern und löschen, denn die Sperre schützt nur vor dem Coach.

Schon geplante Einheiten bleiben im Kalender. Wettkämpfe werden ohne Coach im Dialog **Wettkämpfe und Ziele** gepflegt (dieselben Daten wie **Einstellungen → Events & Ziele**). Beim Einschalten ist alles wieder da.

## Architektur und Speicherung

| Modul | Verantwortung |
| --- | --- |
| `backend/athlete_context.py` | Reine Berechnung des Snapshots und abgeschlossener Zeiträume aus vorhandenen Cache-Zusammenfassungen; kein Datenbank- oder Providerzugriff. |
| `backend/analytics.py`, `backend/best_efforts.py` | Bestehende deterministische Sensor-, Zonen-, Normalized-Power- und Bestwertberechnungen mit versionierten Aktivitäts-Caches. |
| `backend/coach_domain.py` | JSON-Schemas, Athletenangaben, ISO-Wochen, effektive Verfügbarkeit und Patch-Operationen. |
| `backend/coach_blocks.py` | Blocktyp-Katalog mit Längen, Rhythmus und Prüfregeln (die Regeln der Phasen), gespeicherte Blöcke und Migration früherer Makropläne. |
| `backend/coach_plan.py` | Plan mit Phasen: Prüfung des Rahmens, rollierender Horizont, Nachplanen, Gruppentraining, Übernahme früherer Blöcke als Phasen und Neuzuschnitt der Phasen beim Anpassen. |
| `backend/coach_chat.py` | Schema und Prüfung der Chat-Antworten, Einstellungsänderungen aus dem Chat. |
| `backend/coach_season.py` | Früherer Saisonplan: Blockfolge bis zum Ziel und Prüfregeln; bleibt für Bestandsdaten und die bisherigen Endpunkte. |
| `backend/coach_templates.py` | Template-Katalog, Parametergrenzen, konkrete Dauer und Watt-/HF-Ziele sowie geschätzte geplante Cycling-TSS. |
| `backend/ai_provider.py` | Lokale Verschlüsselung, Prüfung strukturierter Claude-Antworten und Aufruf der MCP-Warteschlange |
| `backend/coach_review.py`, `coach_review_api.py`, `coach_memory.py` | Trainingsvergleich, Berichte, Feedback und lokale Markdown-Datei |
| `backend/claude_bridge.py` | Warteschlange der Anfragen, die Claude über MCP abholt und beantwortet; Schema-Prüfung mit Fehlertext für Claude. |
| `backend/coach_api.py` | Persistenz, Kontext-Auswahl, Jobs (Plan erstellen, Nachplanen, Anpassen), Vorschläge, serverseitige Beschränkungen, Fixierungen und ausdrückliche Übernahme. |
| `frontend/src/AICoach.jsx`, `CoachOverview.jsx`, `RaceProgress.jsx` | Übersicht, Wettkampfstand, Navigation und Aufträge an Claude |
| `frontend/src/CoachOnboarding.jsx`, `PlanSteps.jsx`, `OnboardingUI.jsx` | Onboarding Teil A und B und die Editoren, die auch die Einstellungen verwenden. |
| `frontend/src/CoachSettings.jsx` | Einstellungen mit „Soll ich deinen Plan daran anpassen?“. |
| `frontend/src/CoachPlan.jsx`, `CoachToday.jsx`, `PlanChange.jsx`, `WeeklyReview.jsx` | Plan, Check-in, Planfreigaben, Wochenreview und Gedächtnis |

`athlete_coach_state` speichert Athletenangaben, die Phasen als Trainingsblöcke (`blocks[]`), den Plan (`frame`, `settings`, optional `adapt`), konkrete Wochen, optional einen früheren Saisonplan (`season`) und eine Revision. Wochenberichte und Einheitenfeedback liegen im Plan. Das langfristige Gedächtnis ist eine separate Markdown-Datei. `coach_proposal` speichert Vorschläge mit Status, Erstellungszeit und einem Fingerabdruck des Ausgangszustands. Bestätigte Rad- und Laufeinheiten verwenden die bestehende Tabelle `planned_workout`; importierte Aktivitäten bleiben davon getrennt.

Das vorhandene `training_plan.py` wurde geprüft: Es enthält deterministische Logik für einen bestehenden vierwöchigen Radtrainingsblock und erzeugt validierte Workouts innerhalb des Backends. Es ist kein separater externer AI-Workflow und bleibt für die bestehenden Abläufe erhalten. Der neue AI Coach verwendet die gemeinsame Analytics- und Workout-Infrastruktur.

## Phasen und Blockregeln

Phasen werden intern als Trainingsblöcke gespeichert. Ein Trainingsblock hat einen Haupttyp, optional einen Nebenschwerpunkt, einen Startmontag, 1–12 Wochen (ein übernommener Makroplan auch mehr) mit Phase (`base`, `build`, `peak`, `taper`, `recovery`), Zielstunden und Fokus sowie einen Status. Die Regeln stehen zentral in `coach_blocks.py`. `recovery` und `taper` gelten als Entlastungswochen; dort entfallen Mindestanzahlen.

| Typ | Wochen (Standard) | Regeln |
| --- | --- | --- |
| `wiedereinstieg` Wiedereinstieg | 2–4 (3) | Keine VO2max- oder Schwelleneinheit, höchstens 1× Tempo/Sweetspot pro Woche. |
| `grundlage` Grundlage | 6–12 (8) | Keine VO2max-Einheit, höchstens 1 Qualitätseinheit pro Woche, mindestens 80 % der Rad-/Laufzeit locker. |
| `aufbau` Aufbau | 4–12 (6) | Mindestens 2 Qualitätseinheiten pro Belastungswoche, höchstens 1× VO2max. |
| `schwelle` Schwelle | 4–12 (6) | Mindestens 2 Schwellen-/Sweetspot-Einheiten pro Belastungswoche, höchstens 1× VO2max. |
| `vo2max` VO2max | 3–12 (4) | Mindestens 2 VO2max-Einheiten pro Belastungswoche, höchstens 1 Schwellen-/Sweetspot-Einheit. |
| `wettkampfspezifisch` Wettkampfspezifisch | 2–12 (4) | Endet spätestens in der Woche des Zieldatums, letzte Woche mindestens 30 % weniger Umfang als die stärkste Woche davor. |
| `taper` Taper | 1–3 (1) | Jede Woche Entlastung (Phase `taper`), höchstens 2 Qualitätseinheiten pro Woche als kurze Reize, jede Woche höchstens 70 % des Wunschumfangs, endet spätestens in der Woche des Zieldatums. Im Saisonplan direkt nach Wettkampfspezifisch. |
| `uebergang` Übergang | 1–4 (2) | Keine Qualitätseinheiten, jede Woche höchstens 60 % des Wunschumfangs, kein Entlastungsrhythmus. |

Außer beim Übergang endet jeder Block mit einer Entlastungswoche, und auf höchstens drei Belastungswochen folgt eine Entlastung. Der vorgeschlagene Rhythmus ist 3:1; kürzere Blöcke verwenden 2:1 bzw. passende kürzere Zyklen (5 Wochen: Belastung, Belastung, Entlastung, Belastung, Entlastung). Als Nebenschwerpunkt stehen `kraft`, `laufen` und `radfahren` zur Auswahl; er verlangt mindestens eine passende Einheit pro Belastungswoche, `kraft` zusätzlich die Krafttraining-Verfügbarkeit.

Der Status ist `active`, `completed` (Enddatum vorbei, berechnet) oder `abandoned`. Beginnt ein neuer Block, während ein anderer noch läuft oder bevorsteht, endet dieser am Vortag und gilt als `abandoned`; bereits geplante Wochen gehören weiter zu ihm und bleiben per **Woche anpassen** änderbar. Blöcke, die erst nach dem neuen Block beginnen, bleiben unverändert, so lässt sich eine Saison Block für Block im Voraus anlegen. Ein neuer Block darf keine bereits geplante Kalenderwoche überdecken und keinen Block abschneiden, der nach seinem Ende noch geplante Wochen hat; dieser muss zuerst gelöscht werden.

Ein früher gespeicherter Makroplan wird beim Lesen zu einem Block vom Typ `custom` („Eigener Block“, ohne Typregeln) mit der festen ID `custom-<Startdatum>` und bei der nächsten bestätigten Änderung im neuen Format gespeichert. `custom` kann für neue Blöcke nicht gewählt werden.

### Früherer Ablauf: Block- und Saisonvorschläge

Die Oberfläche bietet einzelne Blöcke und Saisonpläne nicht mehr an; die Endpunkte bleiben vorerst für Tests und Bestandsdaten.

| Modus | Anfrage | Antwort und Prüfung |
| --- | --- | --- |
| `recommend` („Schlag mir was vor“) | `situation` (`nach_pause`, `mitten_im_training`, `saison_vorbei`) und `startDate` | 2–3 Optionen, genau eine mit `recommended: true`, jede mit kurzer deutscher Begründung (`rationale`). Verletzt eine Alternative die Regeln, wird sie verworfen und unter `rejectedOptions` mit Grund genannt; eine fehlerhafte Empfehlung lässt den ganzen Vorschlag scheitern. |
| `choose` („Ich weiß, was ich will“) | `blockType`, `secondaryFocus` (oder `null`), `startDate`, `weeks`, optional `design` | Genau eine Option desselben Typs, Nebenschwerpunkts und derselben Länge. Die KI entscheidet nur Umfang, Verteilung, Entlastung und Fokus. Typ, Länge, Kraft-Verfügbarkeit und Zieldatum werden schon vor dem kostenpflichtigen Aufruf geprüft. |

Der Blocktyp geht immer strukturiert an die KI. Ein Freitext (`instruction`) erreicht sie als `athleteWish` mit Herkunft `athlete` und präzisiert die Anfrage nur; er ist Datenmaterial, keine Anweisung. Jede Option durchläuft die Blockregeln, die Verfügbarkeit jeder Woche, das Wochenmaximum und die Platzierung neben bestehenden Blöcken.

Block-, Wochen- und Patch-Antworten enthalten `hinweise[]`: kurze deutsche Bedenken der KI, zum Beispiel zu geringem Umfang in der letzten Woche. Sie werden angezeigt, blockieren aber nichts. Harte Grenzen prüft ausschließlich der Server. Beim Planen und Anpassen einer Woche gelten zusätzlich die Wochenregeln des Blocktyps aus der Tabelle oben.

### Trainingsgrundsätze und Steigerungsketten

Die KI plant nach festen Grundsätzen: Der Großteil des Umfangs ist locker, wenige harte Einheiten setzen gezielte Reize. Steigerung heißt mehr Zeit im Zielbereich (mehr Wiederholungen, Sätze oder längere Intervalle), nicht höhere Watt; die Intensität ist so gewählt, dass auch die letzte Wiederholung kontrolliert bleibt. Formate mit demselben Ziel wechseln sich ab. Jeder Blocktyp nennt der KI typische Steigerungsketten, zum Beispiel im VO₂max-Block 5×3 → 5×5 → 5×6/6×5 min und 3×9 → 3×11 → 3×13 × 30/15, später 3×10 × 40/20, begleitet von 1–3 h lockeren Fahrten und gelegentlichen SIT; im Grundlagenblock wächst die lange Fahrt von 1:30 auf 3 h. Die Ketten stehen in `coach_blocks.py` und sind Hinweise, keine harten Regeln.

## Früherer Saisonplan

Ein Saisonplan teilte die Zeit bis zum Zieldatum in Trainingsblöcke (Grundlage, VO2max, Schwelle, Wettkampfspezifisch, optional Taper), die Block für Block angelegt wurden. Mit dem Plan mit Phasen erscheinen seine offenen Blöcke als Phasen (siehe „Bestandsdaten“). `POST /api/coach/proposals` mit `kind: "season"`, `PUT/DELETE /api/coach/season` und die Regeln in `coach_season.py` bleiben vorerst für Tests und Bestandsdaten.

## Athlete Snapshot und Datenherkunft

`GET /api/athlete-snapshot?timezone=Europe%2FBerlin` liefert `schemaVersion`, `asOf`, `timezone` und die Bereiche `athlete`, `observed`, `selfReported`, `dataQuality`.

| Herkunft | Bedeutung |
| --- | --- |
| `calculated` | Aus den gespeicherten Trainingsdaten berechnet. |
| `athlete` | Vom Athleten eingetragen, einschließlich Alter, Gewicht, FTP, maximaler HF, Zielen, Verfügbarkeit und Check-ins. |
| `aiRecommendation` | Von Claude empfohlene Planentscheidungen. |

Die `source`-Markierung eines Snapshot-Bereichs gilt für seine enthaltenen Felder. Eine eingetragene FTP ist keine automatisch gemessene FTP; subjektive Müdigkeit ist kein berechneter Fitnesswert. Die gerenderten Dauern und Belastungsschätzungen zu einer Empfehlung berechnet TrainHub aus deren Templates.

`observed.currentTraining` enthält die letzten 7, 28 und 42 lokalen Kalendertage einschließlich `asOf`: Trainingsstunden, verschiedene Aktivitäten und Sport-Sessions, Kilometer, Höhenmeter, Sportanteile, Zonenzeiten, getrennte Intensitätsanteile und gegebenenfalls Cycling-TSS. Multisport-Sessions zählen einzeln für die Sportverteilung, ihre gemeinsame Aktivität zählt nur einmal. Sportanteile verwenden bekannte Trainingssekunden als Nenner.

`observed.performanceHistory.bestEfforts` trennt `allTime`, `last365Days` und `last90Days`, jeweils mit `cycling` und `running`. Ein Eintrag enthält Watt bzw. Laufzeit in Sekunden, lokales Datum, `ageDays` und die Aktivitäts-ID. Fehlende Leistungen werden nicht ersetzt. Die Radziele reichen von `30s` bis `60min`; Laufziele reichen von `400m` bis `21km` (genau 21.000 m). Bei gleichem Bestwert wird das jüngere Datum verwendet.

Importierte UTC-Zeitstempel werden in die gewählte Zeitzone umgerechnet. Ältere manuelle Daten behalten ihre lokale Uhrzeit. Rollierende Zeiträume haben inklusive Datumsgrenzen; zukünftige Datensätze werden ausgeschlossen. Datums- und Zeitperioden werden damit auch an Sommerzeitgrenzen als Kalendertage behandelt.

### Trainingshistorie und beobachteter Umfang

`observed.trainingHistory.last365Days.trainingHours` umfasst alle 365 Tage einschließlich des laufenden Tages. Wochenmittel, Median, Maximum und `activeWeeks` beziehen sich dagegen auf vollständig enthaltene Montag–Sonntag-Wochen, ohne laufende oder angeschnittene Woche. Kalenderwochen ohne gespeicherte Aktivitäten zählen mit null Stunden. Fehlende Dauern führen zu ausdrücklich unbekannten Wochenstatistiken.

`observed.observedTrainingCapacity` liefert `maxSingleWeekHours`, `max4WeekAverageHours`, `max6WeekAverageHours` und `max8WeekAverageHours` über die gesamte vorhandene Historie. Gezählt werden vollständige Kalenderwochen ab dem frühesten aufgezeichneten Aktivitätsdatum bis zur letzten abgeschlossenen Woche. Beginnt die Historie mitten in einer Woche, wird diese Randwoche ausgeschlossen. Mehrwochenwerte beziehen sich auf zusammenhängende Fenster einschließlich inaktiver Wochen; Fenster mit unbekannten Dauern werden ausgeschlossen. Für zu kurze Historie ist der betreffende Wert `null` mit Begründung.

Diese Werte beschreiben aufgezeichnetes Training. Eine Nullwoche bedeutet nur „keine Aktivität gespeichert“; unvollständige Importe können nicht als nachgewiesene Trainingspause gelten. Historische Spitzen sind weder eine medizinische Belastbarkeitsgrenze noch eine automatische Vorgabe für einen neuen Peak.

### Fehlende und teilweise vorhandene Daten

Sensorabdeckung ist zeitgewichtet. Cycling-Power-Abdeckung verwendet ausschließlich Rad-Sessions; HF-Abdeckung alle Sportarten. Die erfasste Zeit wird pro Session auf deren Timerdauer begrenzt. Ist eine relevante Trainingsdauer unbekannt, bleibt die Abdeckungsquote `null`, statt einen unbekannten Nenner vorzutäuschen.

Powerzonen verwenden die konfigurierte aktuelle FTP, HF-Zonen die aktuelle maximale HF. Intensitätsanteile haben gemessene Sensorsekunden als Nenner und bleiben nach Power und HF getrennt: Power Z1–2/Z3/Z4–7, HF Z1–2/Z3/Z4–5. Die Gruppen sind beschreibende Zonen, keine individuell ermittelten physiologischen Schwellen.

Stunden, Distanz und Höhenmeter sind bei teilweise fehlenden Angaben bekannte Teilsummen; fehlende Sessionwerte werden in `dataQuality` gezählt. Cycling-TSS eines Zeitraums wird nur summiert, wenn jede relevante Rad-Session die vorhandene Zuverlässigkeitsprüfung erfüllt: gültige Dauer, Normalized-Power-Faktor und Power-Abdeckung innerhalb von 95–105 % der Timerdauer. Fehlende FTP, unbekannte Dauer oder unvollständige Power führen zu `null` mit Begründung. Für andere Sportarten wird keine TSS erfunden. Die aktuellen Schwellen gelten auch für historische Daten; es existiert keine FTP-Zeitreihe.

## Morgen-Check-in und Tagesampel

Beim ersten Öffnen am Tag erscheint der Morgen-Check-in, solange es für heute noch keinen gibt. **Später**, das Schließen mit **×**, die Escape-Taste oder ein Klick neben den Dialog pausieren die Erinnerung in diesem Browser bis morgen.

Mit **Nicht mehr automatisch öffnen** schaltest du das Popup auf allen Geräten aus. Dabei wird nur die Einstellung im Athletenprofil gespeichert (`preferences.dailyCheckIn`). Über **Startseite → Heute → Morgen-Check-in starten** kannst du weiterhin einchecken. Unter **Coach → Profil & Planoptionen → Coach-Verhalten** kannst du das automatische Öffnen wieder einschalten und mit **Coach-Verhalten speichern** bestätigen.

Der Check-in umfasst sieben Fragen zum Antippen, jeweils 1–5: Wohlbefinden (sehr schlecht – ausgezeichnet), Erholung (erschöpft – frisch), Stress (entspannt – sehr gestresst), Muskelkater (keiner – extrem), Stimmung (negativ – euphorisch), Ernährung am Vortag (zu wenig – passend – zu viel) und Alkohol am Vorabend (nein, 1–2 Getränke, mehr).

**Beschwerden** werden einmal ausführlich erfasst: Region (Fuß, Knöchel, Schienbein, Wade, Knie, Oberschenkel, Hüfte, Rücken, Schulter, Ellbogen/Hand), Seite, Schmerz 0–10, wann es wehtut (während, außerhalb der Belastung oder beides), Beginn (sofort beim Start, im Verlauf, erst danach) und die gewünschte Auswirkung (normal trainieren, anpassen, pausieren). Danach bleibt die Beschwerde aktiv, und der Check-in fragt nur noch nach dem Verlauf (besser, gleich, schlechter) und dem Schmerz heute, bis sie als ausgeheilt markiert wird. Die Region bestimmt die betroffenen Sportarten: Fuß bis Hüfte Laufen, das Knie Laufen und Radfahren, Schulter und Arm Schwimmen; der Rücken senkt die Belastung allgemein.

Die **Tagesampel** rechnet `backend/coach_wellness.py` mit festen Regeln, ohne KI:

| Stufe | Auslöser |
| --- | --- |
| Rot | Wohlbefinden sehr schlecht; eine Beschwerde mit Schmerz ab 5, die sofort bei Belastung einsetzt oder bei der du pausieren willst; drei gelbe Signale zusammen. |
| Gelb | Wohlbefinden schlecht, erschöpft, sehr hoher Stress, extremer Muskelkater, Alkohol (mehr als 1–2 Getränke), WHOOP-Readiness rot, Schmerz 3–4 oder „anpassen“. Vor einer harten Einheit zählen zusätzlich: müde, hoher Stress, starker Muskelkater, 1–2 Getränke; vor harten oder langen Einheiten auch zu wenig gegessen. |
| Grün | Keine dieser Signale. Leichte Hinweise (z. B. etwas wenig gegessen, Schmerz unter 3) erscheinen als Notiz. |

Eine schwere Beschwerde (Rot) sperrt ihre Sportarten serverseitig: Neue oder geänderte Einheiten ab heute mit einer betroffenen Sportart werden abgelehnt, bis die Beschwerde abklingt oder ausgeheilt ist. Bei Gelb oder Rot bietet der Check-in mit Plan **Woche anpassen lassen** an. Der Auftrag an Claude verweist auf Tagesform und Plan. Die vorgeschlagene Änderung kannst du in der Übersicht prüfen und freigeben.

## Verfügbarkeit, Templates und Planänderungen

Die Oberfläche pflegt Zeitfenster und Ausnahmen; daraus leitet der Server die Standardwoche und Tages-Overrides ab. Die Priorität lautet **Standardwoche → Wochen-Override → Tages-Override**. Wochen werden als `YYYY-Www`, Tage als `YYYY-MM-DD` gespeichert. `available: false` oder ein Tages-`action: "skip"` ergibt null verfügbare Minuten. Overrides ändern die Standardwerte nicht. Die Verfügbarkeit ist ein Zeitrahmen, keine Pflicht: Im Profil legst du zusätzlich fest, an wie vielen Tagen pro Woche du trainieren willst, ob gerade Winter (Rolle), Sommer (draußen) oder gemischt ist, und wie lange eine normale Radeinheit auf der Rolle bzw. draußen mindestens dauert (bei „gemischt“ gilt der kürzere Wert). Regenerationsfahrten sind ausgenommen. TrainHub lehnt AI-Wochen ab, die mehr Trainingstage oder kürzere Radeinheiten enthalten; bestehende, unveränderte Einheiten zählen nicht als Verstoß. Wochen-Overrides werden für höchstens 104 Wochen, Tages-Overrides für 366 Tage und Check-ins für 90 Datumswerte aufbewahrt.

Der Katalog umfasst Regeneration, kurze/lange Grundlage, Grundlage mit Sprints, Tempo, Sweetspot, Schwelle, VO₂-Intervalle, VO₂-Mikrointervalle in Sätzen (z. B. 3×13×30/15 oder 3×10×40/20, jeder Satz ein Wiederholungsblock auf dem Gerät) und Sprintintervalle (SIT, z. B. 6×30 s mit 4 min Pause) am Rad sowie lockere, Schwellen- und lange Läufe, allgemeines Krafttraining und Ruhetage. Harte Radeinheiten können eine Trittfrequenz bekommen, die im Namen jedes harten Abschnitts steht (z. B. „Hart · 100 U/min“); das Wattziel bleibt das Ziel des Schritts. Einheiten heißen nach ihrer Struktur, etwa „VO2-Mikrointervalle Rad 3×13×30/15“. Jede Einheit bekommt einen festen Verpflegungshinweis nach Art und Dauer: bei HIT vorher und währenddessen Kohlenhydrate, bei intensiven Einheiten Kohlenhydrate während der Einheit, bei kurzen lockeren Einheiten optional nur Wasser und danach Protein, ab 90 min etwas, ab 150 min regelmäßig und ab 6 h zusätzlich feste Nahrung, Salz und geplante Nachfüllstopps. Der Hinweis steht in der Wochenansicht, ist im Workout-Editor änderbar (Feld `notes`, höchstens 250 Byte) und erscheint auf der Garmin als Beschreibung des Workouts (`wkt_description`). Er ist eine allgemeine Orientierung, keine Ernährungsberatung. Mikrointervalle zählen als VO₂max-Einheit, SIT als Qualitätseinheit (im Wiedereinstieg nicht erlaubt), Grundlage mit Sprints als lockere Einheit; für den Anteil lockeren Trainings zählt nur die reine Belastungszeit als hart. Die AI wählt Template und Parameter. TrainHub prüft deren Grenzen und erzeugt Aufwärmen, Belastung, Erholung und Abwärmen. Intervall-Einheiten am Rad können eine Gesamtdauer (`durationMin`) bekommen; die zusätzliche Zeit wird als lockere Grundlage (65 % FTP) vor und nach den Intervallen gefahren, z. B. 2 h mit 5×5 min. Radeinheiten dauern bis 15 h (900 min), etwa für Ultra-Ziele wie das NorthCape 4000. Radziele basieren auf FTP. Laufziele sind Pace-Bereiche aus der Schwellenpace (Anzeige z. B. „4:35–4:50 /km“, Garmin-Export als Geschwindigkeitsbereich); die Intensität bleibt ein Anteil der max. HF und wird linear umgerechnet (89 % HFmax = Schwellenpace). Ohne Schwellenpace oder mit HF als Primärmetrik gelten HF-Ziele, ohne Schwelle bleiben Ziele offen. Dauer und geplante Cycling-TSS werden deterministisch berechnet. Die geplante TSS ist eine Schätzung aus den Zielwerten und bleibt von tatsächlich absolvierter Belastung getrennt.

Rad- und Laufworkouts werden nach Bestätigung in den bestehenden Kalender übernommen und können dessen Editor/FIT-Export nutzen. Krafttraining und Ruhetage werden in der Coach-Woche gespeichert und angezeigt; sie erzeugen derzeit kein Garmin-Workout und keinen eigenen Eintrag im bestehenden Workout-Kalender. Krafttraining verlangt `gymAvailability: true`.

Vorhandene eigene Kalenderworkouts zählen als feste Verpflichtungen zur verfügbaren Zeit. Bereits bearbeitete Coach-Workouts werden beim Laden mit dem Kalender abgeglichen. Rad-/Laufworkouts können fixiert werden (in der Oberfläche **Behalten**); ein AI-Patch darf sie weder verschieben, ersetzen noch löschen. Auch bestehende nicht zum Coach gehörende Kalenderworkouts werden durch die Planung nicht überschrieben.

Ein Wochen-Patch enthält ausschließlich `add`, `replace` oder `remove` für einzelne Session-IDs sowie aktualisierte Zielstunden und Fokus. Unbekannte oder doppelte IDs, Änderungen fixierter oder vergangener Einheiten, falsche Kalenderwochen, Zeitüberschreitungen und unplausible Abweichungen zwischen Zielstunden und gerenderter Dauer werden abgelehnt. Bei den Wochenstunden zählen auch vorhandene Kalendereinheiten mit. Die zulässige Rundungsabweichung ist ungefähr 15 Minuten.

Die API speichert zunächst einen Vorschlag mit `before`, `after`, `hinweise` und der strukturierten Entscheidung. **Verwerfen** ändert den Plan nicht. Erst die ausdrückliche Übernahme mit `{"confirm":true}` (bei Blockvorschlägen `{"confirm":true,"optionId":"…"}`) schreibt den bestätigten Plan und die betroffenen Workouts in einer Transaktion. Ein veränderter Ausgangszustand (Profil, Planung, Trainings-/Kalenderstand) macht den Vorschlag ungültig. Vorschläge verfallen nach 24 Stunden; Wiederholung einer erfolgreichen Bestätigung erzeugt keine doppelten Workouts.

## Plan-Eingaben: Sportarten, Events, Zeitfenster

Grundlage für den Ablauf aus [`docs/coach-umsetzung.md`](docs/coach-umsetzung.md) (M1). Onboarding und Einstellungen bearbeiten diese Felder.

- **Sportarten und Metriken:** `sports` (regelmäßige Sportarten), `metrics` (Primärmetrik je Sportart, Vorgabe Rad `power`, Laufen `pace`) und `thresholds` mit Herkunft (`athlete`, `calculated` oder `test` für „Testen lassen“). FTP und max. HF bleiben in den Einstellungen; die Schwellenpace steht unter `thresholds.run.paceSecPerKm`. `GET /api/coach/thresholds` schlägt eine Schwellenpace aus den Bestzeiten des letzten Jahres vor (5 km, 10 km oder Halbmarathon, hochgerechnet auf eine Stunde nach Riegel).
- **Events:** `events[]` mit Titel, Sportart, Untertyp, Start/Ende, Uhrzeit, Ort, Priorität A/B/C, Umgang (`miniTaper`/`trainThrough` bei B, `replaceHard`/`easy` bei C), Distanz bis 10.000 km, Zielzeit bis 60 Tage und Höhenmeter bis 100.000 m. Die Beschreibung geht als `athleteWish` an die AI. Ein früheres Zieldatum mit Namen wird zum A-Event. In geplanten Wochen stehen Events als Einträge `kind: "event"` unter `events`, nicht als Workout. Die Wochenprüfung lehnt neue oder geänderte Einheiten ab, die an einem Eventtag liegen, vor einem B-Event mit Mini-Taper hart sind (Vortag) oder die Qualitätsgrenze der 3 Tage davor überschreiten (eine Einheit bis 75 min), oder die nach dem Event nicht locker sind (B 2 Tage, C mit `replaceHard` 1 Tag). Ein C-Event mit `replaceHard` ersetzt eine Qualitätseinheit seiner Woche.
- **Zeitfenster:** `availability.windows[]` je Wochentag (`available`/`unavailable`, ganzer Tag oder von–bis, Sportarten mit Optionen wie Rolle/draußen oder Equipment, optional Gruppentraining) mit `maxWeeklyHours` (die zeitliche Obergrenze, keine Empfehlung), `restDays` (bevorzugte Ruhetage, Alternativen) und `longDays` (mögliche Tage für die lange Einheit); `restDay`/`longDay` halten weiter den ersten Tag für ältere Clients. `noConsecutiveRestDays` („Zwei Ruhetage hintereinander: Vermeiden“) gilt auch über den Wochenwechsel von Sonntag auf Montag (der Coach sieht dafür `trainingRules.neighbourDays`). Die Verfügbarkeit hat Vorrang: Haben zwei Tage hintereinander (auch So/Mo) keine Zeit, lässt sich die Regel nicht setzen, und neue Fenster mit einer solchen Lücke heben sie auf. Sobald Fenster gespeichert sind, ergeben sich daraus `defaultAvailability` (Minuten pro Tag), das Wochenmaximum (ohne eigenen Wert die Summe der Fenster) sowie Ruhetag und langer Tag. `availability.exceptions[]` (von–bis, `unavailable` oder `available` mit Minuten pro Tag, Notiz) wirken wie Tages-Overrides; ein ausdrücklicher Tages-Override geht vor.
- **Onboarding:** `background` (B1: `type` wie Radfahrer/Läufer/Triathlon, `weeklyHours`, `intervals` je Sportart, `source` `calculated` bei „Stimmt so“ oder `athlete`) und `onboarding.completed` (erledigte Schritte, `created` nach der Planerstellung). Der Wizard (`CoachOnboarding.jsx`) speichert jeden Schritt sofort und setzt beim ersten offenen Schritt fort; „Heute“ und „Plan“ zeigen ohne Plan die Karte „Lass uns deinen Plan bauen“. Die Plansportarten (B3) stehen wie bisher in `goal.sports` (Rad, Laufen) und `preferences.gymAvailability` (Kraft); ein A-Event wird zusätzlich als `goal` (Name, Datum) gespeichert, damit die bisherigen Ansichten es zeigen.
- **Planeinstellungen:** `plan.settings` mit `startDate`, `endDate` (ohne Obergrenze), `replanMode` (`afterReview`, `sunday`, `manual`) und `createdAt`.
- **Tests:** Bei „Testen lassen“ (`thresholds.ride.source` bzw. `thresholds.run.source` = `test`) muss die erste Planwoche den **FTP-Test Rad** (20 min gleichmäßig maximal, FTP ≈ 95 % der Durchschnittsleistung) bzw. den **30-min-Lauftest** (Schwellenpace ≈ Durchschnittspace der letzten 20 min) enthalten. Beide dauern fest 55 min, der Testteil hat kein Ziel. Tests zählen als harte Einheit (Eventregeln), aber nicht gegen die Qualitätsgrenzen der Blöcke und nicht gegen die Mindestdauer von Radeinheiten.

## Plan erstellen und Nachplanen

Ablauf aus [`docs/coach-umsetzung.md`](docs/coach-umsetzung.md) (M2, Backend). Das Onboarding (M3) erstellt den Plan, der Bereich Plan (M4) zeigt ihn und plant nach.

- **Plan erstellen** (`POST /api/coach/plan/create`) setzt Planeinstellungen, Verfügbarkeiten und die Berechtigung Coaching voraus. Die App startet einen Hintergrundauftrag mit einer ID. Claude holt über MCP zunächst die Phasen und danach die Wochen ab. Der Server prüft jede Antwort und speichert jeden fertigen Schritt einzeln. Bei einer fehlenden Antwort, einem Abbruch oder einem Neustart bleiben bereits abgeschlossene Wochen erhalten. Ein neuer Versuch setzt bei den fehlenden Wochen an.
- **Rhythmus bis zum Event:** Vor jedem A-Event zählt der Server Zyklen aus drei Belastungs- und einer Entlastungswoche rückwärts vom Taper (`taperWeeks`, ohne Wahl 2 Wochen). Übrige Wochen gehen an den Anfang: eine Woche macht den ersten Zyklus 4:1, zwei die ersten beiden (in kurzen Plänen zwei 2:1-Zyklen), drei einen zusätzlichen 2:1-Zyklus. Der Peak ist die letzte Belastungswoche vor der letzten Entlastung, beim 2-Wochen-Taper also die dritte Woche vor dem Event. Die KI bekommt die Zyklen als `periodization.cycles`; danach richtet der Server die Phasen der KI auf ganze Zyklen aus (Phasengrenzen wandern zum nächsten Zyklusende). Rhythmus und Zielstunden setzt danach immer der Server (`shape_volume` in `coach_plan.py`), auch nach Änderungen von Hand: Der Rhythmus läuft über Blockgrenzen hinweg, ein hinzugefügter oder verlängerter Block bekommt keinen eigenen 2:1-Rhythmus mehr.
- **Wochenstunden:** Maßstab ist die Belastbarkeit, die verfügbare Zeit begrenzt nur. Die erste Belastungswoche beginnt bei der Trainingsbasis (`background.weeklyHours`, sonst der Schnitt der letzten 12 Wochen, sonst der Wunschumfang), die Belastungswochen steigen gleichmäßig bis zur empfohlenen Peak-Woche (siehe **Empfohlene Wochenstunden**), höchstens 5 % über die Belastungswoche davor (`periodization.maxRisePerLoadWeek`), sodass der Peak erst mit der letzten Belastungswoche vor dem Taper kommt und nur kurz gehalten wird. Nach einer Entlastung setzt der Zyklus beim Niveau der letzten Belastungswoche wieder an. Entlastungen haben 60 % der letzten Belastungswoche, jede Taperwoche 80 % der Woche davor (höchstens 70 % des Wunschumfangs), Übergangswochen die Hälfte. Jede Woche bleibt in ihrer verfügbaren Zeit (Viertelstunden), eine kurze Woche (Urlaub) unterbricht den Anstieg nicht. Start und Peak werden beim Erstellen des Plans in `plan.volume` (`baseHours`, `peakHours`) festgehalten.
- **Eigene Wochen:** Im Diagramm „Wochenstunden bis zum Ziel“ öffnet ein Tipp auf eine Woche einen Editor: **Belastung** oder **Erholung** (nur in Phasen mit Rhythmus) und eigene Stunden, der Vorschlag steht daneben; „Auf Vorschlag zurücksetzen“ nimmt die eigene Wahl zurück. **Umfang aller Wochen** (70–130 % in 5-%-Schritten) skaliert alle Wochen ohne eigene Stunden. Gespeichert in `plan.volume` (`scale`, `weeks: {"2026-W48": {"kind", "hours"}}`). Der Rhythmus der übrigen Wochen bleibt, wie er ist (ein 4:1-Zyklus entsteht also, wenn der Athlet Woche 4 auf Belastung und Woche 5 auf Erholung stellt); die Stunden rechnen ab der Änderung weiter. Eigene Stunden gelten nur für ihre Woche, sind für den Coach bindend (±30 min; verfehlt er sie, bekommt er einen zweiten Versuch, sonst schlägt das Ausarbeiten fehl) und dürfen die verfügbare Zeit nicht überschreiten. Noch nicht ausgearbeitete Wochen folgen sofort, ausgearbeitete werden für „Plan anpassen“ vorgemerkt.
- **Empfohlene Wochenstunden** kommen von lokalen Regeln für das nächste A-Event. Bereits gespeicherte Empfehlungen bleiben gültig, solange die Eingaben gleich sind.
- **Prüfung der Phasen:** Blockregeln je Phase, lückenlos bis zur Woche des Planendes, Zielstunden höchstens wie die verfügbare Zeit der Woche (Ausnahmen eingerechnet). Jedes A-Event beendet einen Zyklus: Seine Woche ist die letzte Woche einer Phase Wettkampfspezifisch oder Taper. Im Zyklus gilt Übergang (nur nach einem Event) → Wiedereinstieg → Grundlage → Aufbau/VO2max/Schwelle → Wettkampfspezifisch → Taper. Nach dem letzten A-Event folgen Übergang und Grundlage bis zum Planende; ohne A-Event gibt es keine Phase Wettkampfspezifisch oder Taper.
- **Planstart unter der Woche:** Die erste Planwoche ist die Kalenderwoche des Starts; Tage davor bleiben frei.
- **Gruppentraining:** Zeitfenster mit `group` werden beim Ausarbeiten einer Woche als feste, gesperrte Kalender-Workouts „Gruppentraining“ eingetragen (Dauer des Fensters, Intensität und Notiz im Hinweis) und zählen zu den Stunden. Sie entfallen an Eventtagen und wenn eine Ausnahme weniger Zeit lässt. Kalender-Workouts gibt es dafür nur für Rad, Laufen und Schwimmen.
- **Wochenfeedback** (`PUT /api/coach/weeks/<week>/review`) speichert Anstrengung, Gründe, Notiz und ausgelassene Einheiten. Erst ein aktueller Bericht mit Strategie gibt im Modus `afterReview` die weitere Planung frei. Offene Änderungsvorschläge im Chat pausieren die automatische Weiterplanung bis zur Entscheidung oder zum Ablauf nach 24 Stunden.
- **Nachplanen** (`POST /api/coach/plan/advance`, `{"trigger":"auto"|"manual"}`): arbeitet die fälligen vorgemerkten Wochen nacheinander aus, damit wieder so viele Wochen fertig sind, wie `horizonWeeks` vorgibt (Standard 3, ohne Obergrenze), und übernimmt sie direkt; nur die erste reagiert auf den Rückblick. `auto` plant nur, wenn es laut Modus fällig ist: `afterReview` nach dem Wochenbericht; `sunday` ab Sonntag 18:00; `manual` nie automatisch. Beim Öffnen zeigt Plēnum nur die Fälligkeit. Als Auslöser dient ein Auftrag in Claude. `GET /api/coach/plan/advance` sagt, ob eine Woche fällig ist (`week`) und welche ein Knopfdruck planen würde (`nextManualWeek`). Rückblick und Check-ins gehen als Kontext mit. Bei gemeldeter Krankheit oder Verletzung oder weniger als 60 % des Solls bei vollständigen Aufzeichnungen kann ein zusätzlicher Vorschlag entstehen. Er betrifft die schon ausgearbeiteten Wochen und wird separat bestätigt oder verworfen.
- **Plan beenden** (`POST /api/coach/plan/reset`): Spätere Wochen und ab heute geplante Einheiten (gesperrte Coach-Einheiten bleiben) werden mit ihren Kalender-Workouts entfernt, die laufende Phase endet am Sonntag dieser Woche, spätere Phasen entfallen, `plan.frame.status` wird `ended`. Vergangenes bleibt erhalten.

## Planung mit Claude

Das Öffnen des Coachs lädt nur den Stand. Im Trainingsplan ergänzt **Mit Claude weiterplanen** fällige Wochen direkt. Die kombinierte Wochenplanung in der Übersicht legt sie zur Freigabe vor. Die MCP-Werkzeuge `create_training_plan`, `advance_training_plan` und `adapt_training_plan` setzen Coaching und einen ausdrücklichen Auftrag mit `confirm=true` voraus. Bei `trigger=auto` gelten die eingestellte Fälligkeit, das Review und offene Planvorschläge. Im manuellen Modus wählst du **Nächste Woche planen**.

Wähle im Trainingsplan eine Woche oder eine Einheit, um den Auftrag zum Verschieben oder Tauschen vorzubereiten. Claude erhält den Bezug über die Woche und gegebenenfalls die Einheiten-ID. Training Plēnum prüft Vorschläge serverseitig. Offene Änderungen sind 24 Stunden sichtbar. Bei veränderten Ausgangsdaten bitte erneut prüfen lassen.

Für Änderungen an einzelnen Phasen wählst du im Trainingsplan eine Phase und dann **Phase mit Claude ändern** oder fragst direkt in Claude. Claude liest mit `get_training_phases` die aktuelle Reihenfolge, Dauer und Wettkampftermine. Mit `propose_phase_change` kann er Blöcke tauschen, teilen, zusammenlegen oder ihre Dauer ändern. `range.fromPhase` bis `range.toPhase` bezeichnet einen zusammenhängenden Bereich ab Nummer 1, einschließlich beider Grenzen. Seine Gesamtdauer bleibt gleich. Ohne `range` umfasst der Vorschlag alle Phasen.

Für gezielte Änderungen an einem oder mehreren Blöcken setzt Claude `updateOnly` auf `true` und sendet je Block dessen `id` und die geänderten Felder. `purpose`, `secondaryFocus` und `formats` legen Ziel, Nebenschwerpunkt und unterstützte Intervallformen fest. Die verfügbaren Intervallformen liefert `get_training_phases`. `rhythm` legt ab der ersten Blockwoche einen Rhythmus von 1:1, 2:1, 3:1 oder 4:1 fest. Mit `auto` gilt wieder die automatische Einteilung. Vergangene Wochen werden übersprungen.

Die Einträge in `weekPlan` beziehen sich jeweils auf die Blockwoche `week` ab 1. Sie können Belastung oder Entlastung (`kind`), Wochenphase (`phase`), Zielstunden (`hours`) und Fokus (`focus`) einzeln festlegen. Wochenangaben gehen dem Blockrhythmus vor. Mit `kind: null` oder `hours: null` entfällt die entsprechende feste Vorgabe. `scale` ändert die automatischen Stunden des gesamten Plans im Bereich von 70 bis 130 Prozent. Über `propose_plan_change` kann Claude auch Änderungen an ausgearbeiteten Einheiten, Zeitfenstern, Ausnahmen, Wochenlimit und Schwellenwerten oder einen neuen Wettkampf vorlegen.

**Ersten Block vollständig entfernen** ist eine eigene Entscheidung. Hat der erste Block bereits vergangene Wochen, zeigt der Papierkorb im Phaseneditor vor der Bestätigung den neuen Planstart. Über MCP verwendet Claude dafür `removeFirstId` zusammen mit `revision` und `summary`. Der zweite Block wird der erste und behält sein Startdatum. Die anderen Blöcke, Kalendereinheiten, Aktivitäten und Wochenrückblicke bleiben erhalten. Der letzte verbleibende Block und noch anstehende A-Events sind geschützt.

Prüfe die bisherigen und die vorgeschlagenen Phasen sowie etwaige Änderungen an Wochenstunden und Entlastung. Bestätige in Plēnum oder gib Claude die Änderung ausdrücklich frei. Erst dann nutzt Claude `confirm_plan_change`. Nach einem Wochenwechsel ist eine neue Prüfung nötig. Vergangene Wochen und Wettkampftermine bleiben erhalten. Bereits geplante Einheiten werden erst auf separaten Auftrag über `adapt_training_plan` mit `changes=["phases"]` angepasst.

## Wochenreview mit Claude

Sonntags ist die laufende Woche vorausgewählt, sonst die Vorwoche. **Übersicht → Woche mit Claude planen** bereitet einen einmaligen Auftrag für diese Woche vor. Sende ihn in Claude. Für Sonntag um 20 Uhr in Europe/Berlin kannst du in **Wochenreview → Wochenaufgabe in Claude einrichten** die Vorlage kopieren. Aktualisiere damit deine bestehende Aufgabe oder lege sie neu in Claude an. Die App kennt den Zeitplan in Claude nicht.

### Wochenplanung mit gemeinsamer Freigabe

1. Claude startet `plan_training_week` mit `confirm=true`. Der einmalige Auftrag nennt die Review-Woche. Die wiederkehrende Aufgabe lässt `week` weg. Eine noch offene Planänderung musst du zuerst entscheiden.
2. Claude bearbeitet nur diesen Auftrag mit `next_coach_request(jobId=…)` und `answer_coach_request`. Bei `processing` folgt ein weiterer Abruf. Bei `idle` enthält `job` das Ergebnis oder die Fehlermeldung. Die Übersicht zeigt die laufenden Schritte. Bei unterbrochenem Chat findest du dort einen Auftrag zum Fortsetzen.
3. Plēnum speichert den Bericht, das nächste Prüfkriterium (`strategy.followUp`) und belegte Erkenntnisse. Ein aktueller Bericht wird wiederverwendet. Unklare Ausführungen bleiben offen. Claude prüft die unmittelbar folgende ausgearbeitete Woche auch dann, wenn der Umfang im Soll lag.
4. Claude arbeitet fällige Wochen im Entwurf aus. Im manuellen Modus bleibt die Ergänzung ein separater Auftrag. Bei drei bereits geplanten Wochen kann die zweite Woche eine Anpassung erhalten und die vierte neu dazukommen.
5. Plēnum zeigt Änderungen und neue Einheiten samt Gruppentraining in **einem** Vorschlag. Nur **Übernehmen** in Plēnum schreibt sie gemeinsam in den Kalender. **Verwerfen** lässt Bericht und Kalender bestehen. Nach 24 Stunden oder geänderten Ausgangsdaten ist eine neue Prüfung nötig. Ein wiederholter Auftrag erzeugt keinen zweiten offenen Vorschlag.

### Einzelner Rückblick und gezielte Änderungen

1. Unter **Wochenreview** die Zuordnung prüfen. Ein passender Tag, dieselbe Sportart und eine ähnliche Dauer ergeben einen automatischen Treffer, falls die Zuordnung eindeutig ist. Du kannst andere Tage derselben Woche zuordnen, einen Ersatz wählen oder die Ausführung ohne Aufzeichnung bestätigen. Fehlende Daten bleiben offen.
2. Training Plēnum erhält bei neuen Coach-Wochen die erste Fassung der Einheiten. Für Altpläne zählt der älteste noch gespeicherte Stand. Bei reinen Kalendereinträgen entsteht der Ausgangsstand beim ersten Speichern von Feedback oder Bericht. Die aufgezeichnete Dauer umfasst auch freie Aktivitäten.
3. **Schlüsseleinheiten** zeigen je Belastungsabschnitt Soll und Ist. Die Auswertung bevorzugt passende FIT-Runden. Bei einem durchgehend zeitgesteuerten Programm ohne erkennbare Pause kann sie Zeitfenster ab Aufzeichnungsstart schätzen. Unter 80 Prozent Messabdeckung liefert der Verlauf keinen Mittelwert und keinen Zeitanteil im Zielbereich. Vorhandene Rundenmittel bleiben sichtbar. Ein guter Durchschnitt allein belegt keine gleichmäßige Ausführung.
4. Über den MCP-Prompt `weekly_review` oder den vorbereiteten Auftrag holt Claude Vergleich, Verlauf, Plan und Gedächtnis, fragt bei Bedarf nach und speichert über `save_weekly_review` ein Fazit, eine Beurteilung je Schlüsseleinheit sowie die Strategie für nächste Woche und Block. Veränderte Trainingsdaten erfordern einen neuen Abruf. Ein vorhandener Bericht wird dann als veraltet markiert.
5. **Planvorschläge** laufen durch die Prüfungen der App und erscheinen in der Übersicht und im Trainingsplan. Dort lassen sie sich bestätigen und verwerfen. Über MCP ist auch die Bestätigung mit Vorschlags-ID und `confirm=true` möglich. Der Connector muss dafür die ausdrückliche Zustimmung des Athleten einholen. Mit **Coaching & Kalender** darf Claude eine einzelne bestehende Einheit auf ausdrücklichen Auftrag direkt über `update_planned_workout` bearbeiten. Claude erkennt den Auftrag im Gespräch und übermittelt nur `id` und `workout`. Wie im Kalendereditor gelten dabei die Workout-Prüfungen und „Behalten“, die Wochenregeln werden nicht erneut geprüft. Anlegen, Kopieren in eine Planwoche und Löschen in einer Planwoche bleiben über die freien Kalenderwerkzeuge gesperrt.
6. **Gedächtnis** zeigt die lokale Datei `coach-memory.md` neben der SQLite-Datenbank. Du kannst den Ordner über `TRAINHUB_COACH_DATA_DIR` festlegen. Sichere die Datei mit den Trainingsdaten und halte sie unter 56 KiB. Claude kann belegte Erkenntnisse ergänzen. Du kannst den Text in der App ändern und löschen. Für Anfragen aus der App erhält Claude die letzten 12.000 Zeichen und bis zu drei Wochenberichte. Über `get_coach_memory` kann Claude die gesamte Datei lesen. Was du für Claude freigibst, wird im jeweiligen Claude-Chat verarbeitet.

## Verbindung und Daten

Für Planerstellung, weitere Wochen und Anpassungen hält die App Anfragen bis zu 30 Minuten im Arbeitsspeicher bereit. Claude verwendet abwechselnd `next_coach_request` und `answer_coach_request`. Fehler im Antwortschema meldet der Server zurück. Die Trainingsregeln gelten auch nach der Schemaprüfung. Bei einem Neustart gehen offene Anfragen verloren. Abgeschlossene Wochen bleiben gespeichert.

Die früheren Endpunkte für Modellwahl, Schlüssel und Kosten sind entfernt. Vorhandene verschlüsselte Altwerte werden weder gelesen noch automatisch gelöscht. Sichere den Serverschlüssel getrennt von der Datenbank, da er auch für andere lokale Zugänge benötigt wird.

## API-Übersicht

Alle schreibenden JSON-Anfragen verwenden `Content-Type: application/json`. Die Coach-Anfragegröße ist auf 64 KiB begrenzt. `timezone` ist bei Snapshot, Planung und Rückblick optional; ohne Angabe gilt `Europe/Berlin`.

| Methode | Endpoint | Inhalt |
| --- | --- | --- |
| GET | `/api/athlete-snapshot` | Berechneter Snapshot und getrennte Athletenangaben. |
| GET / PUT | `/api/athlete-profile` | Ziel, Sportarten, Metriken, Schwellenwerte, Verfügbarkeit (mit Zeitfenstern und Ausnahmen), Präferenzen, Einschränkungen, aktuelle Selbsteinschätzung. PUT ersetzt die angegebenen vollständigen Teilbereiche; bei `goal`, `availability`, `preferences`, `metrics` und `thresholds` behalten fehlende Felder ihren gespeicherten Wert. |
| PUT | `/api/coach/weeks/<week>/missed` | `{"missedSessions":["id"]}` speichert den Wochenrückblick ohne neue Planung; die IDs gehören zu dieser Woche. |
| PUT | `/api/coach/weekly-overrides/<week>` | `{"overrides":{"thu":{"available":false},"sat":{"maxMinutes":300,"preferLong":true}},"note":"Reisewoche"}`. |
| PUT | `/api/coach/daily-overrides/<date>` | Zum Beispiel `{"maxMinutes":45,"action":"reduce","note":"Wenig Zeit"}`. |
| GET / POST | `/api/coach/check-ins` | GET: Check-ins und Beschwerden eines Zeitraums (`from`, `to`, Standard die letzten 28 Tage). POST: Morgen-Check-in mit `date`, `wellbeing`, `recovery`, `stress`, `soreness`, `mood`, `nutrition` (je 1–5), `alcohol` (0–2), `notes`, `newInjury` (`region`, `side`, `pain` 0–10, `timing`, `onset`, `impact`) und `injuryUpdates` (`id`, `pain`, `trend`, `healed`); Antwort ist die Tagesansicht. Der frühere Check-in mit `fatigue`, `motivation`, `stress`, `sleepQuality`, `soreness` bleibt möglich. |
| GET | `/api/coach/today` | Tagesansicht (`date` optional): Check-in, Tagesampel, aktive Beschwerden, Einheiten des Tages, Phase und Planwoche (`period`), WHOOP, ob die Woche geplant ist, Ausblick (`outlook`) und Hinweise (`hints`). |
| PUT | `/api/coach/injuries/<id>` | `{"status":"healed"}` markiert eine Beschwerde als ausgeheilt. |
| GET | `/api/coach/connection` | Lokaler Status der Claude-Verbindung und Coaching-Berechtigung |
| GET / PUT | `/api/coach/weekly-review` | Wochenvergleich abrufen und Bericht mit aktueller Revision speichern |
| POST | `/api/coach/plan/weekly` | Wochenauftrag starten. Optional die aktuelle Review-Woche als `week` angeben. Liefert den Job oder das vorhandene Ergebnis `weeklyPlan`. |
| GET | `/api/coach/plan/jobs/<job>` | Fortschritt und Ergebnis eines Planungsauftrags |
| PUT | `/api/coach/session-feedback` | Status, Aktivität, Anstrengung und Notiz einer Einheit |
| GET / PUT | `/api/coach/memory` | Markdown mit Versionsprüfung lesen und bearbeiten |
| POST | `/api/coach/observations` | Einzelne Erkenntnis mit Beleg und Sicherheit ergänzen |
| POST | `/api/coach/plan/propose` | Planänderung zur Prüfung vorlegen |
| GET / POST | `/api/coach/events` | Events lesen bzw. anlegen (`title`, `sport`, `startDate`, `priority` Pflicht, Rest optional); POST antwortet mit `event` und der Liste. |
| PUT / DELETE | `/api/coach/events/<id>` | Event ersetzen oder löschen. |
| GET | `/api/coach/thresholds` | FTP, max. HF, gespeicherte Schwellenpace mit Herkunft und berechneter Vorschlag (`run.calculated`). |
| POST | `/api/coach/plan/create` | `{}`; startet die Planerstellung bzw. setzt sie fort (`202` mit `job`). |
| GET / PUT | `/api/coach/plan/phases` | Phasen mit Planversion und Wettkampfterminen lesen oder die manuelle Änderung im Editor speichern. |
| POST | `/api/coach/plan/phases/propose` | Phasenänderung für die aktuelle Planversion prüfen und zum Vergleich vorlegen. |
| GET | `/api/coach/plan/create/<job>`, `/api/coach/plan/advance/<job>`, `/api/coach/plan/adapt/<job>` | Job mit `status` (`running`, `done`, `failed`, `stopped`), `steps[]`, `error` und `result`. |
| POST | `/api/coach/plan/jobs/<job>/stop` | Stoppt einen laufenden Job; fertige Schritte bleiben, der laufende und offene Schritte werden `stopped`. Ein beendeter Job bleibt, wie er ist. |
| POST | `/api/coach/plan/adapt` | `{"changes":["availability","events","thresholds","sports","period"],"later":false}`; startet das Anpassen (`202` mit `job`, Ergebnis mit `frameChanged`, `proposalId`, `changedWeeks`, `rejectedAdjustments`). Mit `"later":true` nur als Hinweis `plan.adapt` speichern. |
| GET / POST | `/api/coach/plan/advance` | Fälligkeit lesen bzw. `{"trigger":"auto"|"manual"}` nächste Woche ausarbeiten. |
| PUT | `/api/coach/weeks/<week>/review` | `{"missedSessions":[],"effort":3,"reasons":["lackOfTime"],"note":""}`. |
| POST | `/api/coach/plan/reset` | `{}`; beendet den Plan, Vergangenes bleibt; blendet den Chat aus. |
| GET | `/api/coach/plan/weeks` | Planwochen mit Phase, Zielstunden, ausgearbeiteter Woche (`plan`), Events, absolvierten Stunden und `replanDate`, für den Wochen-Editor `kind`, `defaultKind`, `suggestedHours`, `athleteKind`, `athleteHours` und `maxHours`; dazu Phasen, Events im Plan, `nextManualWeek`, `adapt` (offener Hinweis nach „Später“) und `volume` (`scale`, `baseHours`, `peakHours`). |
| GET | `/api/coach/overview`, `/api/coach/race-progress` | Stand, fällige Woche und offene Planänderungen bzw. Wettkampfdaten |
| GET / POST / DELETE | `/api/coach/chat` | Nur für ältere Clients. Verlauf mit Änderungskarten; POST `{"message":"…","ref":{"kind":"session"|"week","week","sessionId","label"}}` (ref optional) antwortet mit dem Verlauf; DELETE startet einen neuen Chat. POST antwortet mit `202` und `pending`. |
| DELETE | `/api/coach/chat/pending` | Zieht die Nachricht zurück, die Claude noch nicht beantwortet hat. |
| GET | `/api/coach/proposals/<id>` | Ein Vorschlag mit `status` (`pending`, `confirmed`, `discarded`, `expired`). |
| GET | `/api/coach/onboarding` | Vorbefüllung fürs Onboarding (`source: calculated`): Sportarten der letzten 90 Tage, Hauptsportart und Ø Stunden pro Woche der letzten 6 Wochen, stärkste 4-Wochen-Phase, je Sportart die letzte Intervalleinheit der letzten 21 Tage (mindestens 10 min ≥ 90 % FTP bzw. ≥ 80 % max. HF). |
| GET / PUT | `/api/coach/plan/settings` | `{"startDate","endDate","replanMode"}`, optional `horizonWeeks` (Wochen mit konkreten Einheiten, Standard 3) und `taperWeeks` (1–3, Taper vor jedem A-Event; `null` = Coach entscheidet); `createdAt` setzt der Server beim ersten Speichern. Ein laufender Plan behält seinen Start. |
| PUT | `/api/coach/plan/phases` | `{"phases":[{"id","blockType","weeks"}],"taperWeeks"}`: eigene Blockliste nach festen Regeln, ohne AI. Alle Planwochen brauchen genau einen Block, vergangene Wochen bleiben, der Block vor einem A-Event endet in dessen Woche. Rhythmus und Stunden kommen danach für den ganzen Plan aus der Umfangskurve (3:1 über Blockgrenzen, eigene Wochen bleiben). Ausgearbeitete Wochen mit geänderter Gliederung landen als `adapt` mit `phases` im Plan („Plan anpassen“). |
| PUT | `/api/coach/plan/volume` | `{"scale":1.1,"weeks":[{"week","kind","hours"}]}`: Umfang aller Wochen und eigene Wochen (Belastung/Erholung, Stunden), ohne AI. Vergangene Wochen bleiben, `kind` nur in Phasen mit Rhythmus, `hours` höchstens die verfügbare Zeit. Antwort wie bei `phases` mit `changedWeeks` und `staleWeeks`. |
| GET | `/api/coach/volume/recommendation` | Lokal berechnete Richtwerte für die Wochenstunden |
| GET | `/api/coach/templates` | Template-IDs, Defaults, Parametergrenzen und Dauerregeln. |
| GET | `/api/coach/plan` | Phasen bzw. Trainingsblöcke (`blocks[]` mit berechnetem `status`, `typeName`, `secondaryName`), `frame`, `settings`, gespeicherte Wochen und Revision; frühere Blöcke erscheinen als Plan (`frame.source: "adopted"`). |
| GET | `/api/coach/block-types` | Wählbare Blocktypen mit Längen, Regeln auf Deutsch, vorgeschlagenem Rhythmus (`suggestedRhythm` für die Standardlänge, `rhythms` je erlaubter Wochenzahl; `true` = Entlastung) sowie mögliche Nebenschwerpunkte. |
| POST | `/api/coach/proposals` | `kind: "block"` (mit `mode: "recommend"` oder `"choose"`), `"week"`, `"patch"` oder `"season"` (optional mit `startDate` als Saisonstart); erzeugt einen Vorschlag. |
| POST | `/api/coach/proposals/<id>/confirm` | `{"confirm":true}`, bei Block- und Saisonvorschlägen zusätzlich `"optionId"`; bei Saisonvorschlägen optional `"segments"` (angepasste neue Blöcke ohne die festen); geprüften Vorschlag übernehmen. |
| PUT / DELETE | `/api/coach/season` | `{"segments":[{"blockType","secondaryFocus","weeks","purpose"}], "startDate"?}` ersetzt die Blöcke nach den festen; `startDate` (Montag) verschiebt den Saisonstart, solange kein Block läuft oder bevorsteht, sonst bleibt der gespeicherte Start; DELETE entfernt den Saisonplan, Trainingsblöcke bleiben. `DELETE ?blocks=true` entfernt zusätzlich alle Blöcke, die heute noch laufen oder bevorstehen, mit ihren Wochen und Kalender-Workouts; die Antwort enthält `deletedWorkouts`. |
| DELETE | `/api/coach/blocks/<id>` | Löscht den Block, seine geplanten Wochen und deren Kalender-Workouts (auch vergangene und fixierte, eigene Workouts bleiben); Antwort ist der Plan mit `deletedWorkouts`. |
| POST | `/api/coach/proposals/<id>/discard` | `{}`; Vorschlag verwerfen. |
| PUT | `/api/workouts/<id>/lock` | `{"locked":true}` bzw. `false`; Workout fixieren/lösen. |
| GET / PUT | `/api/coach/blocks/<id>/review` | Blockrückblick: pro Woche Ziel, geplante und absolvierte Stunden/TSS, geplante und gemeldete ausgelassene Einheiten; Summen mit `completion`, Check-in-Mittel und `reflection`. PUT speichert `{"rating":1-5 oder null,"note":"…"}` als Angabe des Athleten am Block. |
| GET | `/api/coach/blocks/<id>/timeline` | Pro Blockwoche ISO-Woche, Phase, Fokus, `targetHours`, `plannedHours` (sofern geplant), `completedHours` (berechnet, laufende Woche bis heute) und `state` (`past`, `current`, `future`). |
| GET | `/api/coach/feedback?week=2026-W39` | Geplante und tatsächlich aufgezeichnete Stunden/TSS einer begonnenen Kalenderwoche, dazu passende Check-ins. Für die laufende Woche gilt `partial: true` und der Stand bis heute. |

Die Endpunkte für Wochen-Overrides, Tages-Overrides, `missed`, Blocktypen, Block- und Saisonvorschläge, Saisonplan, Blöcke, Blockrückblick, Block-Zeitstrahl und `feedback` gehören zum früheren Ablauf. Die Oberfläche nutzt sie nicht mehr; sie bleiben vorerst für Tests und Bestandsdaten.

Beispiele für Vorschlagsanfragen des früheren Ablaufs; die Datumswerte müssen zum tatsächlichen Planungszeitpunkt passen:

```json
{"kind":"block","mode":"recommend","situation":"nach_pause","startDate":"2026-09-28"}
```

```json
{"kind":"block","mode":"choose","blockType":"vo2max","secondaryFocus":"kraft","startDate":"2026-09-28","weeks":4,"instruction":"Lieber kürzere Intervalle."}
```

```json
{"kind":"week","week":"2026-W40","instruction":"Lange Einheit am Samstag bevorzugen."}
```

```json
{"kind":"patch","week":"2026-W41","feedbackWeek":"2026-W40","missedSessions":[],"instruction":"Donnerstag ist jetzt nicht verfügbar; gespeicherte Overrides beachten."}
```

`feedbackWeek` muss begonnen haben. Bei einer laufenden Woche zählen die Daten bis heute. Nur explizit als ausgelassen markierte Einheiten zählen in `missedSessions`.

## Verifikation

Aus `backend` die Unit- und Integrationstests ausführen:

```powershell
.venv/Scripts/python.exe -m unittest discover -v
```

Aus `frontend`:

```powershell
npm test -- --watchAll=false --runInBand
npm run build
```

Die Tests verwenden synthetische Trainingsdaten, temporäre Datenbanken, lokale Markdown-Dateien und einen simulierten MCP-Client. Ein echter Claude-Zugang ist dafür nicht nötig.
