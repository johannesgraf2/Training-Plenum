# Claude & Fernzugriff (Tailscale, MCP)

Training Plēnum lässt sich von unterwegs öffnen und mit Claude verbinden, ohne dass die App selbst im Internet steht:

- **Von unterwegs:** [Tailscale](https://tailscale.com) verbindet Rechner und Handy zu einem privaten Netz (Tailnet). Training Plēnum ist dann unter `https://<rechner>.<tailnet>.ts.net` erreichbar, mit gültigem Zertifikat, aber nur für deine eigenen Geräte.
- **Claude:** Training Plēnum ist ein [MCP-Server](https://modelcontextprotocol.io). Claude liest darüber Aktivitäten, Umfang, Fitness, Bestwerte, geplante Einheiten und WHOOP-Erholung und plant auf Wunsch Einheiten in den Kalender.

Alles Nötige steht in der App: in der Seitenleiste unter **Claude & Fernzugriff**. Dort siehst du, ob Tailscale läuft und was freigegeben ist. Die Befehle und Adressen zum Kopieren stehen ebenfalls dort.

## 1. Von unterwegs öffnen

1. Tailscale auf dem Rechner mit Training Plēnum und auf dem Handy installieren und mit **demselben Konto** anmelden ([Download](https://tailscale.com/download)).
2. Auf dem Rechner einmalig im Terminal (Windows: PowerShell):

   | Training Plēnum läuft als | Befehl |
   |---|---|
   | Windows-App | `tailscale serve --bg 5000` |
   | Docker (`docker-compose.yml`) | `tailscale serve --bg 80` |

   Beim ersten Mal fragt Tailscale, ob HTTPS-Zertifikate für dein Tailnet eingeschaltet werden sollen: dem Link folgen und zustimmen. Die Freigabe überdauert Neustarts. Abschalten: `tailscale serve --https=443 off`.
3. Auf dem Handy in der Tailscale-App verbinden und `https://<rechner>.<tailnet>.ts.net` im Browser öffnen. Die genaue Adresse steht im Dialog.

`tailscale serve` macht die App **nur im Tailnet** sichtbar. Alle Geräte und Personen in deinem Tailnet haben vollen Zugriff, denn Training Plēnum hat keine eigene Anmeldung. Teile den Rechner deshalb nicht mit fremden Tailnets.

Mit `start-local.ps1` oder `npm start` liefern Seite und API zwei verschiedene Ports. Für den Zugriff von unterwegs deshalb die Windows-App oder Docker nehmen.

## 2. Claude verbinden

Unter **Claude & Fernzugriff** legst du fest, was alle verbundenen Clients dürfen.

- **Nur lesen** ist die Voreinstellung. Claude kann Training, Wochenanalysen, Check-ins, WHOOP-Erholung und das Gedächtnis einsehen.
- **Coaching** erlaubt zusätzlich das Erstellen und Erweitern von Trainingsplänen, Beantworten offener Coach-Anfragen, Speichern von Feedback und Wochenberichten, Ergänzen von Erkenntnissen und geprüfte Planvorschläge mit Bestätigung.
- **Coaching & Kalender** erlaubt zusätzlich das direkte Anlegen, Ändern und Löschen freier Workouts und Vorlagen. Auf deinen ausdrücklichen Auftrag kann Claude eine bestehende Einheit auch in einer Planwoche sofort ändern. „Behalten“ schützt sie vor Änderungen. Kalenderänderungen können mit Garmin synchronisiert werden.

Sag zum Beispiel „Verschiebe die Radeinheit von morgen auf heute und ändere sie auf zwei Stunden mit 4 × 4 Minuten und je vier Minuten Pause dazwischen.“ Claude kann Datum und Ablauf in einem Schritt speichern. Die Einheit behält ihre ID. Wenn mehrere Einheiten infrage kommen, soll Claude nachfragen. Für Empfehlungen und die Wochenplanung bleibt die Vorschau mit Freigabe erhalten.

### Zwei-Faktor-Anmeldung für den Claude-Connector

In dieser Docker-Installation verlangt der Connector ein eigenes Training-Plēnum-Passwort und einen sechsstelligen zeitbasierten Code (TOTP). Exo behält seinen eigenen Eintrag. Der Schutz gilt für die OAuth-Anmeldung des Connectors. Die Web-App im Heimnetz behält ihren bisherigen Zugriff.

1. Im lokalen Compose-Override unter `backend.environment` den Wert `TRAINHUB_MCP_REQUIRE_2FA=1` setzen und das Backend mit `docker compose up -d --build backend` starten. Bis zur Einrichtung ist die Anmeldung gesperrt.
2. Zur Ersteinrichtung **eine** der beiden Varianten auf dem Mac im Projektverzeichnis starten.

   **Direkt auf dem iPhone** mit dem separaten Plēnum-Knoten aus diesem Projekt und der lokalen Docker-Datenbank

   ```bash
   ./deploy/claude/start-mobile-setup.sh
   ```

   Auf dem iPhone Tailscale mit dem Konto des Plēnum-Knotens verbinden. Den ausgegebenen privaten HTTPS-Link in Safari öffnen. „In Authenticator öffnen“ wählen. Falls eine andere App startet, unter „Schlüssel von Hand eingeben“ den Schlüssel kopieren und in der gewünschten App als zeitbasierten Eintrag hinzufügen. Der Assistent lauscht nur auf Loopback im Plēnum-Knoten. Nur das zugehörige Tailscale-Konto kann ihn über Serve auf Port 8443 erreichen. Der öffentliche Funnel bleibt auf Port 443. Zum Abbrechen `docker stop plenum-authenticator-mobile` ausführen.

   **Am Mac mit QR-Code**

   ```bash
   docker compose run -d --rm --no-deps --name plenum-authenticator-setup -p 127.0.0.1:5187:5187 backend python mcp_setup.py --docker
   ```

   [Lokale Einrichtung](http://127.0.0.1:5187/) direkt auf dem Mac öffnen. In der Authenticator-App am Handy den QR-Code scannen oder den zeitbasierten Schlüssel eingeben.

3. Ein eigenes Passwort mit mindestens zwölf Zeichen festlegen und den aktuellen Code bestätigen. Sind die AI-Features aus, fragt der Assistent vor dem Einschalten nach. Der Einrichtungsschlüssel bleibt beim Neuladen 15 Minuten lang gleich. Nach Ablauf die Seite neu öffnen und den neuen Schlüssel übernehmen.
4. Die Aktivierung widerruft frühere Plēnum-Tokens und Freigaben. Der Assistent beendet sich danach. Für die Anmeldung in Claude den nächsten Code verwenden. Ein Code kann nur einmal genutzt werden. Nach fünf Fehlversuchen pausiert die Anmeldung fünf Minuten.
5. Beim Wechsel oder Verlust des Handys den Assistenten mit der Mac-Variante erneut starten und am Ende des Befehls `--replace` ergänzen. Erst die bestätigte Neueinrichtung ersetzt die bisherigen Zugangsdaten. Das Passwort ist als Argon2id-Hash gespeichert, der TOTP-Schlüssel verschlüsselt. Den Server-Schlüssel getrennt von der Datenbank sichern.

Die folgenden persönlichen Tokens und Freigabecodes sind nur für Installationen ohne Zwei-Faktor-Anmeldung verfügbar.

| Programm | Verbindet sich von | Anmeldung | Erreicht |
|---|---|---|---|
| Claude Code | deinem Gerät | persönliches Token | lokal oder über das Tailnet |
| Claude Desktop mit Konfigurationsdatei | deinem Gerät | persönliches Token | lokal oder über das Tailnet |
| claude.ai, Claude-App (Handy), Connectors in Claude Desktop | der Cloud von Anthropic | Passwort und Authenticator-Code oder Freigabecode (OAuth) | nur über Tailscale Funnel |

### Claude Code und Claude Desktop (Token)

Im Dialog **Token erzeugen**. Das Token wird nur einmal angezeigt, gespeichert wird nur sein Hash. Der Dialog zeigt die fertigen Befehle, wahlweise für diesen Rechner (`http://127.0.0.1:5000`) oder für ein anderes Gerät im Tailnet.

**Claude Code:**

```bash
claude mcp add --transport http training-plenum https://<rechner>.<tailnet>.ts.net/mcp --header "Authorization: Bearer <TOKEN>"
```

**Claude Desktop** (Einstellungen → Entwickler → Konfiguration bearbeiten, also `claude_desktop_config.json`; braucht [Node.js](https://nodejs.org)):

```json
{
  "mcpServers": {
    "training-plenum": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "http://127.0.0.1:5000/mcp", "--header", "Authorization:${AUTH}"],
      "env": { "AUTH": "Bearer <TOKEN>" }
    }
  }
}
```

Danach Claude Desktop neu starten. Ein neues Token macht das alte ungültig; **Token löschen** sperrt beide Programme aus.

### claude.ai, Claude-App und Connectors (Freigabe)

Diese Apps verbinden sich aus der Cloud von Anthropic und erreichen dein Tailnet nicht. Dafür gibt es einen eigenen **Claude-Port (5001)**: Er beantwortet ausschließlich `/mcp` und die OAuth-Anmeldung, alles andere gibt es dort nicht. Nur er kommt per Tailscale Funnel ins Internet.

[Claude benötigt für Remote-Connectoren HTTPS auf Port 443](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp). Ein eigener Tailscale-Knoten für Training Plēnum erlaubt den Parallelbetrieb mit anderen Diensten wie Exo auf demselben Rechner. Die Namen, OAuth-Anmeldungen und Freigaben bleiben getrennt.

#### Separater Funnel mit Docker

1. Training Plēnum wie gewohnt mit Docker starten. Im Projektverzeichnis zusätzlich `docker compose -f deploy/claude/compose.yaml up -d` ausführen. Die Konfiguration verwendet das Docker-Netz `training-plenum_default`.
2. Über `docker compose -f deploy/claude/compose.yaml exec tailscale tailscale status` die Anmeldeadresse aufrufen und das Gerät **training-plenum** im eigenen Tailnet bestätigen. Falls erforderlich, in Tailscale Funnel für dieses Gerät erlauben. Die Anmeldung bleibt im Docker-Volume `plenum-claude_identity` erhalten.
3. Mit `docker compose -f deploy/claude/compose.yaml exec tailscale tailscale funnel status` die tatsächliche HTTPS-Adresse prüfen. Sie gehört zum neuen Gerät. Die Tailscale-Befehle direkt auf dem Mac verwalten einen anderen Knoten. Dort keine bestehenden Freigaben ändern.
4. In Claude unter **Connectors → Eigenen Connector hinzufügen** den Namen **Training Plēnum** und die URL `https://training-plenum.<tailnet>.ts.net/mcp` eintragen. Bei abweichendem Gerätenamen die Adresse aus Schritt 3 mit angehängtem `/mcp` verwenden. **OAuth** und **Automatisch registrieren (DCR)** wählen.
5. In Training Plēnum unter **Claude & Fernzugriff** die Rechte prüfen. Auf der Freigabeseite das Plēnum-Passwort und den aktuellen Authenticator-Code eingeben und **Erlauben** wählen. Nur bei Installationen ohne Zwei-Faktor-Anmeldung den zehn Minuten gültigen Freigabecode aus der App erzeugen.

Der lokale Proxy lässt nur MCP, die Anmeldung und die OAuth-Metadaten an den separaten Backend-Port 5001 durch. Die App selbst bleibt außerhalb des Funnels. Mit `docker compose -f deploy/claude/compose.yaml stop` lässt sich nur dieser Zugang abschalten. Die übrigen Dienste laufen weiter.

Der Connector gilt dann für claude.ai, die Desktop-App und das Handy. Verbundene Apps stehen im Dialog und lassen sich dort einzeln **trennen**. Die Anmeldung erneuert sich selbst: Zugriffstokens gelten eine Stunde, das Erneuerungstoken 60 Tage und wird bei jeder Erneuerung ersetzt.

## 3. Wochenreview und Coach

1. Verbinde Claude wie in Abschnitt 2 und wähle **Coaching**. **Claude & Fernzugriff** zeigt die Berechtigung und den letzten Zugriff.
2. Bereite den Plan unter **Coach → Übersicht** vor. Schicke den Auftrag über **Weiter zu Claude** in Claude ab. Claude erstellt den Plan über MCP. Plēnum prüft und speichert Phasen und neue Wochen direkt.
3. Prüfe ab Sonntag unter **Coach → Wochenreview** die Zuordnungen. Für einen einzelnen Durchlauf wählst du **Übersicht → Woche mit Claude planen** und sendest den Auftrag in Claude. Für einen reinen Rückblick gibt es weiterhin den MCP-Prompt `weekly_review`.
4. Für die automatische Auswertung wählst du **Wochenreview → Wochenaufgabe in Claude einrichten**. Übernimm die Vorlage in die bestehende Claude-Aufgabe oder lege sie dort einmalig an. Prüfe in Claude den Termin (Sonntag, 20 Uhr, Europe/Berlin) und die Connector-Berechtigung. Plēnum muss dann erreichbar sein.
5. Claude speichert den Bericht und belegte Erkenntnisse, überprüft die direkt folgende Woche und ergänzt fällige Wochen im Entwurf. Prüfe die gemeinsame Vorschau unter **Übersicht** oder **Trainingsplan**. Die Freigabe dieses Vorschlags erfolgt ausschließlich in Plēnum.

Du kannst Claude auch direkt bitten, eine Phase zu ändern. Mit der Berechtigung **Coaching** kannst du zum Beispiel Folgendes schreiben.

> Tausche in Training Plēnum die nächste VO₂max-Phase mit der darauffolgenden Schwellenphase. Zeig mir vorher, welche Wochen sich ändern, und warte auf meine Freigabe.

> Passe nur meinen nächsten VO₂max-Block an. Plane zwei Belastungswochen und eine Entlastungswoche im Wechsel. Gib jeder Woche ein Ziel und zeig mir, was sich bei den Stunden und Intervallen ändert.

Claude kann den Vorschlag über MCP anlegen und nach deiner Freigabe übernehmen. Dazu muss kein Browser geöffnet sein. Die Einheiten im Kalender bleiben erhalten, bis du ihre Anpassung separat beauftragst.

**Gut zu wissen**

- MCP verbindet nur in eine Richtung: Claude ruft Training Plēnum auf, nie umgekehrt. Deshalb musst du Claude anstoßen. Mit dem Zusatz „Frag weiter nach, auch wenn gerade nichts offen ist“ kann Claude Code eine Weile auf neue Anfragen warten.
- Claude fragt je nach Programm vor jedem Werkzeugaufruf um Erlaubnis. Für `next_coach_request` und `answer_coach_request` lohnt sich „Immer erlauben“.
- Eine Anfrage wartet 30 Minuten. Danach meldet der Coach das und bietet einen neuen Versuch an. Mit **Stoppen** endet das Warten sofort. Startet Training Plēnum neu, gehen offene Anfragen verloren.
- Bricht der Chat in Claude ab, denselben Satz noch einmal schicken: Claude bekommt die offene Anfrage erneut.
- Die Trainingsregeln prüft weiterhin Training Plēnum. Verletzt eine Antwort eine Regel, bekommt Claude sie einmal mit Begründung zurück.
- Die empfohlenen Wochenstunden in den Verfügbarkeiten sind mit Claude ein fester Richtwert, denn die Seite fragt sie von selbst ab. Ein Token-Verbrauch wird nicht angezeigt.

## Was Claude sieht

| Werkzeug | Inhalt |
|---|---|
| `get_training_overview` | Profil (FTP, HFmax, Gewicht), Umfang und Intensität der letzten 7/28/42 Tage, 365-Tage-Verlauf, Bestwerte, Ziele, Wettkämpfe, Verfügbarkeit, Beschwerden, Check-ins der letzten 14 Tage |
| `list_activities` | Aktivitäten mit Dauer, Distanz, Puls, Leistung, Höhenmetern und Notizen |
| `get_activity` | Runden, Normalized Power, TSS, Minuten je Zone, auf Wunsch der gemittelte Verlauf (Puls, Leistung, Tempo, Kadenz, Höhe) |
| `get_training_load` | Wochenumfang, TSS, Zeit je Zone und Fitness (CTL) |
| `get_best_efforts` | Bestwerte Rad und Laufen |
| `list_planned_workouts`, `get_today` | Kalender, Tagesform-Ampel, Hinweise des Coachs |
| `get_recovery` | WHOOP: Schlaf, HRV, Ruhepuls, Readiness, Strain |
| `get_coach_briefing`, `get_training_plan`, `get_training_progress` | Ziel, Phasen, Kalenderregeln, Belastung und bisherige Strategien |
| `get_weekly_review`, `compare_workout` | Wochenvergleich und Details der einzelnen Intervalle |
| `plan_training_week` | Wochenbericht, Zielvergleich, Prüfung der Folgewoche und Vorschlag für die fälligen Wochen |
| `get_coach_memory` | Lokales Markdown-Gedächtnis |
| `save_session_feedback`, `save_weekly_review`, `save_coach_observation` | Feedback, Bericht und belegte Erkenntnisse |
| `propose_plan_change`, `confirm_plan_change` | Planänderung prüfen und nach Freigabe übernehmen |
| `get_training_phases`, `propose_phase_change` | Reihenfolge, Dauer, Schwerpunkte, Intervallformen, Belastungsrhythmus, Wochenstunden und Taper prüfen und Änderungen vorschlagen |
| `create_training_plan`, `adapt_training_plan`, `advance_training_plan` | Auf ausdrücklichen Auftrag Plan erstellen, anpassen oder ergänzen |
| `next_coach_request`, `answer_coach_request` | Offene Anfragen der App abholen und beantworten |
| `get_planned_workout` | Einzelne Einheit mit Intervallen, Zielbereichen und Sperrstatus |
| `update_planned_workout` | Für eine direkte Änderung genügen auch in Planwochen `id` und `workout`. In `workout` stehen nur geänderte Felder, etwa `date` und `steps` zusammen. |
| `create_planned_workout`, `copy_planned_workout`, `delete_planned_workout` | Freie Einheiten außerhalb von Planwochen anlegen, kopieren oder löschen. Eine Kopie erhält eine neue ID. |
| `list_workout_templates`, `get_workout_template` | Eigene Vorlagen durchsuchen und den vollständigen Ablauf lesen |
| `create_workout_template`, `update_workout_template`, `delete_workout_template`, `schedule_workout_template` | Eigene Vorlagen verwalten und für ein Datum einplanen. Vorlagenänderungen lassen bereits geplante Einheiten unverändert. |

**GPS-Positionen gehen nie an Claude**, auch nicht im Verlauf einer Aktivität. Originaldateien werden nicht übertragen. Was Claude abruft, verarbeitet Anthropic nach seinen Datenschutzbedingungen. Wer das nicht möchte, verbindet Claude nicht oder bleibt bei „Nur lesen“ und fragt gezielt.

## Sicherheit

- **Tailnet:** Die App lauscht weiter nur auf `127.0.0.1`. `tailscale serve` reicht sie verschlüsselt an deine Tailnet-Geräte weiter.
- **Funnel:** Nur der Claude-Port 5001 gehört ins Internet. Zusätzlich lehnt Training Plēnum jede Anfrage ab, die Tailscale als Funnel-Anfrage markiert (`Tailscale-Funnel-Request`) und die nicht zu MCP oder OAuth gehört. Das gilt auch dann, wenn versehentlich der App-Port per Funnel freigegeben wurde. Der Dialog warnt in diesem Fall und nennt den Befehl zum Abschalten.
- **Ursprungsprüfung:** Coach-, Garmin-, WHOOP- und Claude-Einstellungen beantworten Browser nur von `localhost`, von der per `tailscale status` erkannten Tailnet-Adresse dieses Rechners und von Adressen aus `TRAINHUB_REMOTE_URL`. Andere `*.ts.net`-Adressen werden nie akzeptiert, denn jedes Tailnet kann Seiten unter dieser Domain veröffentlichen.
- **Coach-Anfragen** lassen sich ab der Stufe Coaching beantworten. Ein Aufruf von `confirm_plan_change` mit der Vorschlags-ID und `confirm=true` gilt als Freigabe. Lass das Werkzeug in Claude vor der Ausführung bestätigen, wenn du jede Übernahme selbst kontrollieren willst.
- **Tokens:** Gespeichert werden nur SHA-256-Hashes. Die Anmeldung der Claude-Apps ist OAuth 2.1 mit Dynamic Client Registration und PKCE (S256), die Codes gelten einmal. Die Freigabeseite lässt sich nicht einbetten und zeigt, wohin sie zurückleitet.

## Docker

Der separate Claude-Knoten braucht keine Freigabe als App-Ursprung. Optional lässt sich im lokalen Compose-Override unter `frontend.environment` mit `REACT_APP_CLAUDE_MCP_URL=https://training-plenum.<tailnet>.ts.net/mcp` die eigene Connector-Adresse für den Dialog hinterlegen. Das Frontend zeigt die konfigurierte Adresse an und prüft keine externe Erreichbarkeit.

Für die **private Web-App** kann das Backend eine eigene erlaubte Adresse über `TRAINHUB_REMOTE_URL` erhalten. Nur die tatsächlich im Tailnet genutzte App-Adresse eintragen. Bei bestehenden Diensten zuerst `tailscale serve status` auf dem Host prüfen und belegte Ports unverändert lassen.

## Einstellungen

| Variable | Standard | Bedeutung |
|---|---|---|
| `TRAINHUB_REMOTE_URL` | – | Zusätzliche erlaubte Adressen, kommagetrennt (z. B. die Tailnet-Adresse im Docker-Betrieb). `TRAINHUB_COACH_ORIGINS` gilt weiterhin. |
| `TRAINHUB_MCP_REQUIRE_2FA` | `0` | `1` sperrt den Connector bereits vor der Ersteinrichtung. Eine eingerichtete Zwei-Faktor-Anmeldung bleibt auch ohne diese Variable aktiv. |
| `TRAINHUB_CLAUDE_PORT` | `5001` | Port nur für MCP und OAuth; `0` schaltet ihn ab. |
| `TRAINHUB_CLAUDE_HOST` | `127.0.0.1` | Adresse des Claude-Ports (im Container `0.0.0.0`). |
| `TRAINHUB_APP_PORT` | Windows-App `5000` | Port, der Seite und API gemeinsam liefert; nur für den Befehlsvorschlag im Dialog. |
| `TRAINHUB_TAILSCALE_CLI` | automatisch | Pfad zur Tailscale-CLI, falls sie nicht gefunden wird. |

## Fehlersuche

| Meldung | Ursache und Lösung |
|---|---|
| „Diese Adresse ist hier nicht freigegeben“ über die Tailnet-Adresse | Tailscale wurde nicht erkannt (Docker, ungewöhnlicher Installationsort). Im Dialog **Erneut prüfen** oder die Adresse in `TRAINHUB_REMOTE_URL` eintragen. |
| Claude: „Couldn't reach the MCP server“ | Im separaten Container `tailscale funnel status` prüfen. Die HTTPS-Adresse muss auf `/mcp` enden und Port 443 verwenden. |
| „Der Claude-Port 5001 läuft nicht“ | Ein anderes Programm nutzt den Port. `TRAINHUB_CLAUDE_PORT` auf einen freien Port setzen und den Funnel-Befehl anpassen. |
| `tailscale serve` meldet „Access denied“ | Windows: PowerShell als Administrator starten. Linux: `sudo` voranstellen oder einmalig `sudo tailscale set --operator=$USER`. |
| Die Freigabeseite sagt „keinen gültigen Freigabecode“ | Der Code ist abgelaufen, verbraucht oder wurde 5-mal falsch eingegeben: einen neuen erzeugen. |
| Eine gestartete Planung stockt | In Claude den MCP-Prompt `coach` ausführen. Kennt Claude die Werkzeuge nicht, ist die Verbindung älter als diese Funktion: den Connector in Claude trennen und neu verbinden bzw. Claude Code neu starten. |
| „Die AI-Features sind ausgeschaltet“ | Im Menü oben rechts (dein Name) **AI-Features** einschalten. Token und Freigaben gelten danach weiter. |
| Claude kann keinen Bericht speichern | „Coaching“ freigeben, den Connector aktualisieren und die Woche erneut abrufen. |
| Claude Desktop zeigt den Server nicht an | Node.js installiert? `npx -y mcp-remote …` einmal im Terminal starten; Fehler stehen dort und im Log von Claude Desktop. |

Technik: Der MCP-Endpunkt (`backend/mcp_server.py`) spricht Streamable HTTP ohne Sitzungen und beantwortet jede Anfrage als JSON. Die Werkzeuge lesen über die eigene API der App, mit denselben Prüfungen. Tailscale-Erkennung, Origin-Regeln und der Claude-Port stehen in `backend/remote_access.py`, die Warteschlange der Coach-Anfragen in `backend/claude_bridge.py`.
