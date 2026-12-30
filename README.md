# Training Plēnum — Training Data Platform

**Deine Trainingsdaten, lokal gespeichert und nachvollziehbar ausgewertet.**
Training Plēnum ist eine selbst gehostete Trainingsplattform für Radfahren und Laufen. Importiere FIT-Dateien, analysiere Leistung, Puls und Pace, plane Routen auf der Karte und strukturierte Workouts (auf Wunsch KI-gestützt) und exportiere beides für deinen Garmin. Kein Abo, kein Cloud-Zwang, und die Daten gehören dir. Der optionale KI-Coach nutzt Claude über MCP für Wochenreviews, Trainingsblöcke und Planvorschläge.

## Warum Training Plēnum?

| Vorteil | Was das konkret bedeutet |
|---------|--------------------------|
| 🔒 **Deine Daten bleiben bei dir** | Läuft auf deinem Rechner, per Windows-Launcher oder Docker. Datenbank und Originaldateien liegen auf deiner Festplatte. Tracks und FIT-Dateien gehen an keinen Kartendienst, die Route wird im Browser gezeichnet. Nur wenn du selbst eine Route planst, gehen deren Punkte an den [Routendienst von OpenStreetMap](#routen-planen). |
| 🤖 **KI-Coach** | Claude vergleicht den Plan mit deinen Aufzeichnungen, bewertet einzelne Intervalle und schlägt eine Strategie für die nächste Woche vor. Erkenntnisse bleiben in deiner lokalen Markdown-Datei. |
| 📚 **Über 500 Workout-Vorlagen** | Mehr als 500 fertige Einheiten für Rad, Lauf und Schwimmen, von Grundlage, Sweetspot und Schwelle bis VO2max, Mikrointervalle und Tests, viele als Steigerung über Block-Start, -Mitte und -Ende. Nach Stichwort, Trainingsart und Blockphase durchsuchbar; Watt- und Pulsziele passen sich an deine FTP und maximale HF an. Eigene Workouts lassen sich als Vorlage dazu speichern. Selbst auswählen oder vom KI-Coach passende Einheiten planen lassen. |
| 📦 **Umzug von TrainingPeaks oder Garmin Connect in Minuten** | Den entpackten Export als ganzen Ordner per Drag & Drop importieren. FIT, FIT.GZ, GPX und TCX werden nacheinander verarbeitet, Duplikate übersprungen und fehlerhafte Dateien einzeln gemeldet, ohne dass der Import abbricht. |
| 📈 **Die Kennzahlen, die du kennst** | Bestwerte (Leistung 30 s bis 60 min, Laufzeiten 400 m bis 21 km), Normalized Power und TSS, Zeit in HF- und Leistungszonen, Wochenumfänge, Sportarten-Mix und Jahresvergleiche. Jedes Diagramm zeigt exakte Werte. |
| ⚡ **Schnell, auch mit Jahren an Daten** | Berechnungen werden pro Aktivität zwischengespeichert. Filter und Jahreswechsel reagieren sofort. Nach einer FTP-Änderung werden nur die Zonen neu berechnet, ohne alle Dateien erneut einzulesen. |
| 📱 **Von unterwegs und mit Claude** | Über [Tailscale](https://tailscale.com) öffnest du Training Plēnum auch auf dem Handy, ohne die App ins Internet zu stellen. Als MCP-Server liefert sie Claude Trainingsdaten (ohne GPS); auf Wunsch plant Claude auch Einheiten. Siehe [Claude & Fernzugriff](CLAUDE-UND-TAILSCALE.md). |
| 🧪 **Nachvollziehbar und getestet** | Alle Formeln sind offen und mit Quellen belegt. Automatische Tests prüfen Backend und Frontend, und jede exportierte FIT-Datei wird vor dem Download noch einmal eingelesen und geprüft. |

### Für wen?

- **Ambitionierte Radfahrer:innen und Läufer:innen**, die ihre Daten besitzen und genau verstehen wollen, wie Kennzahlen entstehen.
- **Umsteiger:innen von TrainingPeaks & Co.**, die ihre komplette Historie mitnehmen möchten.
- **Garmin-Nutzer:innen**, die strukturierte Workouts ohne Umweg über eine Cloud aufs Gerät bringen wollen.

> **Hinweis:** Training Plēnum ist aktuell eine lokale Anwendung für eine:n Athlet:in. Für den Betrieb auf einem entfernten oder geteilten Server fehlen noch Authentifizierung und Härtung (siehe [Geplante Features](#geplante-features-v2)). Für den Zugriff von unterwegs gibt es deshalb [Tailscale](CLAUDE-UND-TAILSCALE.md): Die App bleibt in deinem privaten Netz.

**Schnell loslegen:** [Windows-App](#windows-app) · [Start mit Docker](#mit-docker-empfohlen) · [Coach einrichten](AI-COACH.md) · [Claude & Fernzugriff](CLAUDE-UND-TAILSCALE.md)

## Plēnum OS

Auf **Heute** siehst du oben dein Saisonziel mit Countdown und das geplante Workout. Sobald für heute eine Aktivität derselben Sportart vorliegt, stehen ihre Messwerte im Vordergrund. Den Plan kannst du weiterhin öffnen. Die Anzeige verändert keine Zuordnung im Wochenrückblick. Darunter findest du die Erholung aus WHOOP, die Aufzeichnung und den Wochenumfang. **Tour** führt durch die sechs Bereiche. Ein Klick oder Esc beendet den Rundgang. Über das Menü links oben erreichst du auch Routen, Datenquellen und den Coach.

Der Erholungswert in einer Aktivität öffnet **Körper** für den Trainingstag. Der Pfeil oben links führt zurück zur Aktivität und von dort zur vorherigen Übersicht.

- **Körper** und **WHOOP** öffnen direkt die NOOP-Übersicht, wenn der Webdienst eingerichtet ist. Das Kalendersymbol führt zum ausgewählten Trainingstag. Im Auswahlfeld **NOOP** rechts oben wechselst du zu **Plēnum** für die lokale Auswertung desselben Tages. Ein Prozentwert steht für die Erholung aus NOOP. Die Readiness berechnet Plēnum selbst.
- Im **Kalender** wechselst du auf dem Handy zwischen **Woche** und **Monat**. Volle Punkte stehen für Aufzeichnungen, leere für geplante Workouts. Tippe im Monat auf einen Tag, um seine Einträge zu öffnen oder eine Einheit zu planen. Der Wert neben dem Datum öffnet den zugehörigen WHOOP-Tag. In **Saison** führt ein Wochenbalken zum Kalender.
- **Entwicklung → Dashboard** enthält die [gesamten Statistiken](#dashboard). Der Leistungsverlauf verbindet einzelne Einheiten mit den Messwerten vom selben Tag. In der Wochenübersicht findest du auch Gewicht, Trainingsphasen und Bestwerte.
- Im **Journal** siehst du die Tagesform und Aktivitäten für das ausgewählte Datum. Darunter kannst du alle aufgezeichneten Einheiten durchsuchen.

Die Streckenlinie auf der Startseite entsteht lokal. Erst beim Öffnen der Karte werden [Kartenbilder](#aktivitäten-ansehen) angefragt. Mit „Strecke abspielen“ oder dem Schieberegler folgst du den aufgezeichneten GPS-Punkten.

Im Profil wechselst du unter **Oberfläche** zwischen Plēnum OS und der klassischen Ansicht. Die Landschaft lässt sich dort durch ein eigenes Foto ersetzen oder ausblenden. Das Hintergrundfoto stammt von [Dennis Zhang auf Unsplash](https://unsplash.com/photos/P7lvNgPDmCo).

## So sieht es aus

> Die Screenshots zeigen die klassische Ansicht mit erfundenen Daten („Demo Athlet“). Zum Vergrößern ein Bild anklicken.

**Startseite:** das heutige Workout als Leistungsprofil, die Woche in Zahlen, Wettkampfziel mit Countdown, Erholung und Bestwerte. Links die Seitenleiste mit allen Bereichen, den letzten Einheiten und den Datenquellen.

[![Startseite mit Seitenleiste, heutigem Workout, Wochenzahlen, Wettkampfziel und Bestwerten](docs/screenshots/startseite.png)](docs/screenshots/startseite.png)

<table>
  <tr>
    <td width="50%"><a href="docs/screenshots/kalender.png"><img src="docs/screenshots/kalender.png" alt="Monatskalender mit absolvierten und geplanten Einheiten sowie Wochensummen"></a><br><b>Kalender:</b> absolvierte und geplante Einheiten (gestrichelt), rechts die Wochensummen je Sportart. Geplante Workouts lassen sich per Drag &amp; Drop verschieben.</td>
    <td width="50%"><a href="docs/screenshots/aktivitaeten.png"><img src="docs/screenshots/aktivitaeten.png" alt="Liste aller Aktivitäten nach Kalenderwochen mit Streckenumriss, Verlauf und Belastung"></a><br><b>Aktivitäten:</b> alle Einheiten nach Kalenderwochen mit Streckenumriss, Verlauf und Belastung, filterbar nach Sportart und durchsuchbar.</td>
  </tr>
  <tr>
    <td colspan="2"><a href="docs/screenshots/routen.png"><img src="docs/screenshots/routen.png" alt="Routenplaner mit einer Rundtour auf der OpenStreetMap-Karte, Höhenprofil, Distanz, Zeit und Anstieg"></a><br><b>Routen:</b> Punkte auf die Karte setzen, die Route folgt den Straßen. Die Linie lässt sich greifen und auf eine andere Straße ziehen; Distanz, Zeit, Anstieg und Höhenprofil rechnen mit.</td>
  </tr>
  <tr>
    <td><a href="docs/screenshots/aktivitaet.png"><img src="docs/screenshots/aktivitaet.png" alt="Aktivität mit Karte, Kennzahlen, Verlauf, erkannten Intervallen, Runden und Zeit in Zonen"></a><br><b>Aktivität:</b> Karte, Kennzahlen, der Verlauf ohne Pausen, erkannte Intervalle, Runden und die Zeit in Zonen.</td>
    <td><a href="docs/screenshots/dashboard.png"><img src="docs/screenshots/dashboard.png" alt="Dashboard mit Jahreskennzahlen, Sportarten-Mix, Jahresvergleich, Bestwerten und Trainingsumfang"></a><br><b>Dashboard:</b> Jahreszahlen, Sportarten-Mix, Jahresvergleich, Bestwerte und der Wochenumfang.</td>
  </tr>
  <tr>
    <td><a href="docs/screenshots/dashboard-wochen.png"><img src="docs/screenshots/dashboard-wochen.png" alt="Wöchentliche Diagramme für Kalorien, TSS, Herzfrequenz- und Leistungszonen"></a><br><b>Trainingswochen:</b> Kalorien, TSS sowie die Zeit in Herzfrequenz- und Leistungszonen pro Woche.</td>
    <td><a href="docs/screenshots/workout-editor.png"><img src="docs/screenshots/workout-editor.png" alt="Workout-Editor mit Vorlagen und Leistungsprofil eines Intervall-Workouts"></a><br><b>Workout-Editor:</b> Vorlagen, Intervalle mit Watt-/Pace-/HF-Zielen und die Gesamtübersicht. Direkt als Garmin-FIT-Datei exportierbar.</td>
  </tr>
  <tr>
    <td><a href="docs/screenshots/workout-vorlagen.png"><img src="docs/screenshots/workout-vorlagen.png" alt="Vorlagen-Bibliothek mit 528 Beispiel-Einheiten, Filtern nach Trainingsart und Blockphase sowie VO2max-Progressionen"></a><br><b>Workout-Vorlagen:</b> über 500 Einheiten für Rad, Lauf und Schwimmen, filterbar nach Trainingsart und Blockphase. Progressionen zeigen Start, Mitte und Ende eines Trainingsblocks.</td>
    <td><a href="docs/screenshots/import.png"><img src="docs/screenshots/import.png" alt="Importdialog zum Ablegen von Dateien oder ganzen Ordnern"></a><br><b>Import:</b> einzelne Dateien oder einen ganzen Exportordner per Drag &amp; Drop übernehmen.</td>
  </tr>
  <tr>
    <td><a href="docs/screenshots/ai-coach.png"><img src="docs/screenshots/ai-coach.png" alt="Coach mit Phasenleiste bis zum Wettkampf und Stunden je Woche"></a><br><b>Coach:</b> der Plan bis zum Wettkampf mit Phasen, Belastungs- und Erholungswochen. Phasen und Umfang lassen sich direkt ändern.</td>
    <td><a href="docs/screenshots/handy.png"><img src="docs/screenshots/handy.png" alt="Aktivitätenliste und Aktivität mit Karte auf dem Handy"></a><br><b>Auf dem Handy:</b> die Liste und jede Aktivität mit Karte, Intervallen und Verlauf.</td>
  </tr>
</table>


## Aktivitäten importieren

Alles rund um Daten liegt an einer Stelle: In der Seitenleiste unter **Daten** auf **Import und Export** klicken. Darunter steht bei **Garmin Connect**, wann zuletzt abgeglichen wurde. Der Dialog zeigt alle Wege, Aktivitäten zu holen und Workouts aufs Gerät zu bringen, und darunter die zuletzt importierten Aktivitäten mit ihrer Herkunft.

| Weg | Wann | So geht's |
|-----|------|-----------|
| **Garmin Connect** | Laufend, ohne Kabel | Einmal verbinden, danach kommen neue Aktivitäten automatisch. **Jetzt abgleichen** holt sie sofort. Siehe [Garmin Connect](#garmin-connect). |
| **Garmin per USB** | Ohne Garmin-Konto oder offline | Garmin anschließen, **Garmin-Ordner wählen** und den Ordner `GARMIN` auf dem Gerät wählen. Gelesen wird nur `GARMIN/Activity`, der Import startet sofort. In Chrome und Edge merkt sich Training Plēnum den Ordner; beim nächsten Mal reicht **Erneut einlesen**. Auf dem Gerät sind meist nur die letzten Aktivitäten gespeichert. |
| **Dateien & Exporte** | Einzelne Dateien oder die komplette Historie | Dateien oder einen ganzen Ordner ins Fenster ziehen, oder **Dateien auswählen** bzw. **Ordner auswählen**. Unterordner werden mitgelesen. Dann auf **Dateien importieren** klicken. |
| **Manuell eintragen** | Einheiten ohne Aufzeichnung | Sportart, Datum, Startzeit und Dauer eingeben, optional Distanz, Puls und Notizen. |

Gelesen werden **FIT**, **FIT.GZ**, **GPX** und **TCX**. Die Originaldatei bleibt erhalten, jeder Messpunkt wird gespeichert. Dateien lassen sich auch einfach irgendwo ins Fenster ziehen.

**Woher kommen Exporte?**

- **Garmin Connect (komplette Historie):** Im Garmin-Konto unter **Datenverwaltung** den Datenexport anfordern. Der Download-Link kommt per E-Mail. Die ZIP-Datei entpacken und darin auch die weiteren ZIPs mit den Aktivitäten.
- **TrainingPeaks:** Export herunterladen und entpacken.
- **Strava:** Datenexport anfordern, entpacken und den Ordner `activities` importieren (FIT- und GPX-Dateien).
- **Garmin-Gerät, das nicht als Laufwerk erscheint:** Den Ordner `GARMIN/Activity` zuerst auf den Rechner kopieren (auf dem Mac z. B. mit OpenMTP) und die Kopie unter **Garmin per USB** wählen.

**Gut zu wissen:**

- **ZIP-Dateien zuerst entpacken.** Direkt lesen kann Training Plēnum nur die entpackten Dateien.
- **Doppelte Dateien** werden erkannt und als **schon vorhanden** übersprungen, egal über welchen Weg sie kommen. Denselben Ordner oder dasselbe Gerät nochmal einzulesen schadet also nicht.
- **Eine kaputte Datei** stoppt den Import nicht. Sie wird in der Liste als Fehler angezeigt und lässt sich mit **Fehler erneut versuchen** nochmal probieren.
- **Anhalten:** **Nach aktueller Datei stoppen** beendet den Import sauber. Bereits importierte Aktivitäten bleiben gespeichert.
- **Tab offen lassen**, solange der Import läuft.

Eine Aktivität löschen: Aktivität öffnen, oben rechts im Menü **⋯** auf **Aktivität löschen** und dann auf **Endgültig löschen** klicken.

## Aktivitäten ansehen

Unter **Aktivitäten** stehen alle Einheiten nach Kalenderwochen, mit Streckenumriss, kleinem Verlauf und Belastung. Du kannst nach Sportart filtern und in Titel und Notizen suchen.

Ein Klick öffnet die Aktivität:

- **Karte und Kennzahlen:** Route, Zeit, Distanz, normalisierte Leistung oder Pace, Belastung (TSS) und alle weiteren gemessenen Werte.
- **Verlauf:** Leistung in Zonenfarben, Puls, Tempo, Kadenz und Höhe über derselben Zeitachse. Pausen sind herausgeschnitten, die Kurven laufen ohne Lücken durch. Zeigst du auf eine Stelle, erscheinen alle Werte dazu und der Punkt auf der Karte springt mit.
- **Intervalle:** Aus den Runden erkennt Training Plēnum strukturierte Einheiten, zum Beispiel „4 × 8 min bei 267 W“, und stellt die Intervalle nebeneinander. Automatische Runden gleicher Länge zählen nicht als Intervalle.
- **Runden und Zeit in Zonen:** Für die Zonen braucht es FTP und maximale Herzfrequenz (siehe [Dashboard](#dashboard)).

**Karte:** Die Karte erscheint nur, wenn die Aktivität GPS hat, und basiert auf OpenStreetMap.

Die Route wird in deinem Browser gezeichnet. An OpenStreetMap gehen nur die Anfragen für die Kartenbilder des sichtbaren Ausschnitts, nie deine Tracks oder FIT-Dateien. Für die Karte braucht es daher Internet. Einen anderen Kartendienst kannst du über `REACT_APP_MAP_TILE_URL` einstellen (dann die Quellenangabe in `mapTiles.js` anpassen).

## Routen planen

Unter **Routen** planst du eigene Strecken auf der OpenStreetMap-Karte:

1. **Route planen** klicken und **Rennrad**, **Gravel** oder **Laufen** wählen.
2. Auf die Karte klicken: Der erste Klick setzt den Start, jeder weitere den nächsten Punkt. Die Route folgt den Straßen und Wegen dazwischen.
3. Gefällt dir ein Stück nicht, **zieh die Linie auf eine andere Straße**. Auf dem Handy hältst du sie dafür kurz gedrückt. Alle gesetzten Punkte bleiben, wo sie sind.
4. **Route speichern** oder **Als GPX herunterladen**.

- **Punkte** lassen sich ebenfalls ziehen. Ein Klick darauf bietet **Löschen** und **Hierher zurück** an (die Route führt noch einmal dorthin). **Zurück zum Start** macht eine Runde daraus, **Umkehren** dreht die Richtung. Jeder Schritt lässt sich zurücknehmen, auch mit Strg+Z bzw. Cmd+Z.
- **Distanz, geschätzte Zeit, Anstieg, Abstieg und Höhenprofil** rechnen nach jeder Änderung mit. Zeigst du auf eine Stelle im Profil, erscheint sie auf der Karte.
- **Gravel** hält sich von Verkehr fern und nimmt auch unbefestigte Wege, kann sie aber nicht gezielt bevorzugen. Soll es ein bestimmter Waldweg sein, zieh die Linie dorthin.
- **Auf den Garmin bringen:** Die GPX-Datei in Garmin Connect (im Web) unter **Strecken** mit **Importieren** hochladen und ans Gerät senden ([Anleitung von Garmin](https://support.garmin.com/en-US/?faq=wKuZXCaZRP4mWPX5aRz5h5)). Oder den Garmin per USB anschließen und sie in den Ordner `GARMIN/NewFiles` kopieren.

**Was geht nach außen?** Die Wege findet der Routendienst des FOSSGIS e. V. (Valhalla), den auch openstreetmap.org nutzt. Er bekommt nur die gesetzten Punkte und die Art der Route, keine Namen und keine Aufzeichnungen. Der Dienst ist kostenlos und verlangt dafür höchstens eine Anfrage pro Sekunde und keine intensive Nutzung ([Regeln](https://routing.openstreetmap.de/about.html)); den Abstand hält Training Plēnum selbst ein. Lieber ein eigener [Valhalla](https://github.com/valhalla/valhalla)-Server? Dessen Adresse in `TRAINHUB_ROUTING_URL` eintragen, zum Beispiel `http://localhost:8002/route`.

## Bestwerte

Auf der **Startseite** zeigt die Karte **Bestwerte** deine besten Leistungen, wahlweise für **Radfahren** oder **Laufen** und für ein Jahr oder **All-Time**. Ein Klick aufs Datum öffnet die passende Aktivität.

- **Rad:** höchste Durchschnittsleistung über 30 s sowie 1, 3, 5, 10, 20 und 60 min.
- **Laufen:** schnellste Zeit über 400 m, 1 km, 5 km, 10 km und 21 km.

Es zählen nur echte, zusammenhängende Aufzeichnungen. Lücken über 30 Sekunden, fehlende Werte oder ein Sportwechsel unterbrechen die Suche. Reichen die Daten nicht, steht ein Strich da. Es sind Trainingsbestwerte, keine offiziellen Wettkampfzeiten.

## Dashboard

Unter den Jahreszahlen und Bestwerten steht deine **Fitness**: wie fit du heute bist, über alle Sportarten, mit Veränderung und Verlauf für 1 Monat bis 2 Jahre (ähnlich wie bei Strava).

Außerdem zeigt das **Dashboard** für ein Jahr oder **All-Time**:

- Anteil der Sportarten an deiner Trainingszeit
- Rad-Kilometer und Höhenmeter im Jahresvergleich
- Trainingsstunden und Kalorien pro Woche
- TSS pro Woche und pro Tag
- Zeit in Puls- und Leistungszonen pro Woche

Jedes Diagramm zeigt die genauen Werte, wenn du darüberfährst oder es antippst.

**FTP und maximale Herzfrequenz** trägst du im Menü oben rechts (dein Name) unter **Profil und Leistungswerte** ein. Ohne diese Werte können Fitness, Zonen und TSS nicht berechnet werden.

## Workouts planen und auf den Garmin bringen

**Workout erstellen:**

1. Oben rechts auf **Workout planen** klicken, oder im **Kalender** bei einem Tag auf **+**.
2. Sportart wählen und Schritte bauen: Aufwärmen, Intervalle mit Pause, Erholung, Abwärmen. Ziele gehen nach Watt, Pace, Tempo, Puls oder Kadenz.
3. Oder eine fertige Einheit aus der **Vorlagen-Bibliothek** übernehmen (über 500 Vorlagen). Alle Werte bleiben änderbar.
4. **Workout speichern**. Es erscheint dann im Kalender.
5. Optional **Als Vorlage speichern**: Das Workout landet ohne Datum in der Vorlagen-Bibliothek unter **Meine Vorlagen** und lässt sich dort an jedem Tag wieder übernehmen oder löschen.

Die **Gesamtübersicht** unten im Editor zeigt das ganze Workout als Leistungsprofil mit Dauer, Belastung und Erholung. Ein Klick auf einen Block springt direkt zu seinen Einstellungen.

**Im Kalender verschieben:** Geplante Workouts einfach per Drag & Drop auf einen anderen Tag ziehen.

**Auf den Garmin bringen:**

1. Im Editor auf **Garmin FIT herunterladen** klicken. Mehrere Workouts auf einmal: unter **Daten → Per USB als FIT-Datei** auswählen (z. B. **Nächste 7 Tage**) und als ZIP herunterladen.
2. Garmin per USB anschließen und die `.fit`-Datei(en) in den Ordner `GARMIN/NewFiles` kopieren (ZIP vorher entpacken).
3. Garmin sicher auswerfen. Das Workout findest du im Trainingsmenü des Geräts. Das Datum steht im Namen, z. B. `24.09.2026 · 30 min konstant`.

Mit verbundenem [Garmin Connect](#garmin-connect) geht es auch ohne Kabel: Geplante Einheiten landen dann automatisch im Garmin-Kalender.

Getestet auf dem Edge 1050. Welche Ziele und Funktionen unterstützt werden, hängt vom Gerät ab. Es entsteht kein Eintrag im Garmin-Kalender, nur ein Workout auf dem Gerät. Mehr dazu in [Garmins Anleitung](https://support.garmin.com/en-GB/?faq=AXV7LuWgc73v21nq6nbDa6).

## Start einer Aktivität korrigieren

Über **Weitere Aktionen → Startzeit ändern** gibst du Datum und Uhrzeit in der angezeigten Ortszeit ein. Runden und Messpunkte verschieben sich gemeinsam. Nur bei einem großen Uhrsprung in einer einzelnen FIT-Einheit erscheint zusätzlich eine Reparaturoption. Verwende sie nur, wenn der letzte Messpunkt dem Ende der Aufnahme entspricht und die Gesamtzeit inklusive Pausen stimmt.

**Mit aktueller Startzeit laden** exportiert eine Kopie (FIT, auch aus FIT.GZ, GPX oder TCX). **Originaldatei herunterladen** behält alle ursprünglichen Zeiten. Die Änderung bleibt lokal und wird nicht zu Garmin zurückgeschrieben.

Über die API funktioniert das mit `PUT /api/activities/<id>` und z. B. `{"date":"2026-04-12T18:05:12+02:00"}`. FIT braucht eine Zeitzone. Für die zusätzliche Uhrsprung-Reparatur kann bei `canRepairClockJump` auch `repairClockJump: true` gesendet werden. Die Kopie steht unter `GET /api/activities/<id>/export` bereit. Mit Schreibfreigabe kann MCP die Startzeit über `set_activity_start` ändern.

## Garmin Connect

Training Plēnum holt neue Aktivitäten selbst aus Garmin Connect, als originale FIT-Datei mit allen Messpunkten, und schickt geplante Einheiten in deinen Garmin-Kalender. Kostenlos, aber über die **inoffizielle** Schnittstelle (Bibliothek [garminconnect](https://github.com/cyberjunky/python-garminconnect)), denn Garmin bietet für private Nutzer keine offizielle API an. Ändert Garmin den Login, kann der Abgleich vorübergehend ausfallen; Datei- und USB-Import funktionieren weiter.

1. In der Seitenleiste unter **Daten** auf **Garmin Connect** klicken.
2. E-Mail und Passwort des Garmin-Kontos eingeben. Ist die Zwei-Faktor-Anmeldung aktiv, danach den Code von Garmin eingeben.
3. Der erste Abgleich holt die letzten 90 Tage, danach läuft er beim Start und alle 6 Stunden (`GARMIN_SYNC_INTERVAL_HOURS`, `0` schaltet ihn ab) oder per **Jetzt synchronisieren**.
4. Optional: Unter **Ältere Aktivitäten nachladen** 1, 2, 3 oder 5 Jahre oder **Alles** wählen und **Nachladen** klicken.

- **Ältere Aktivitäten** kommen in Etappen von etwa einem Monat, rückwärts und mit einer Sekunde Pause zwischen den Downloads, damit Garmin nicht bremst. Abgleich und Workouts laufen zwischen den Etappen weiter, der Dialog darf zu. Der Fortschritt wird gespeichert: Nach **Anhalten**, einem Neustart oder wenn Garmin „zu viele Anfragen“ meldet, macht **Fortsetzen** an derselben Stelle weiter. Ein größerer Zeitraum setzt unterhalb des schon geprüften an. Für sehr lange Historien ist der Garmin-Datenexport (siehe [Aktivitäten importieren](#aktivitäten-importieren)) die Alternative ohne Last auf der Schnittstelle.

- **Geplante Einheiten ab heute** landen als strukturiertes Workout (Watt, Pace, Puls, Kadenz, Wiederholungen) am geplanten Tag im Garmin-Connect-Kalender; Garmin überträgt sie wie gewohnt aufs Gerät (**Training → Kalender**). Neu planen, Verschieben, Ändern und Löschen in Training Plēnum, im Kalender oder durch den KI-Coach werden sofort übernommen. Vergangene Einheiten bleiben in Garmin stehen. Änderungen direkt in Garmin Connect kommen nicht zurück.
- **Nur eigene Workouts:** Training Plēnum ändert oder löscht in Garmin nur, was es selbst angelegt hat. Beim Abschalten des Sendens oder beim Trennen lassen sich diese Workouts auf Wunsch wieder aus Garmin löschen.
- **Doppelte Aktivitäten** werden übersprungen: gleiche Datei oder gleiche Startzeit (±2 min), etwa aus einem früheren TrainingPeaks-Export.
- **Das Passwort wird nicht gespeichert.** Nur der Anmelde-Token bleibt, verschlüsselt mit dem lokalen Serverschlüssel (`.run/ai-encryption-key.txt`). **Trennen** löscht die Anmeldung, importierte Aktivitäten bleiben.
- Braucht **Python 3.12 oder neuer** (im Docker-Image enthalten).

## Strava

1. [Bei Strava eine API-Anwendung einrichten](https://www.strava.com/settings/api). Als Authorization Callback Domain den Host der Plēnum-API eintragen, lokal z. B. `localhost`.
2. Im Backend `STRAVA_CLIENT_ID` und `STRAVA_CLIENT_SECRET` setzen. Bei Docker Compose können beide Werte in die lokale, nicht versionierte `.env` neben `docker-compose.yml`. Danach das Backend neu erstellen. Das Secret gehört ausschließlich auf den Server.
3. Der Standard für `STRAVA_REDIRECT_URI` ist `http://localhost:5000/api/strava/callback`. Für ein anderes Gerät eine im Browser erreichbare HTTPS-Adresse mit diesem Pfad verwenden. Den Host wie bei Garmin über `TRAINHUB_REMOTE_URL` freigeben. Die private Plēnum-Instanz muss dafür nicht öffentlich erreichbar sein.
4. Unter **Import und Export → Strava** verbinden und im neuen Tab beide Aktivitätsrechte bestätigen. Plēnum speichert Zugangs- und Erneuerungstoken mit dem lokalen Serverschlüssel verschlüsselt. Hier kannst du die Verbindung wieder trennen.
5. Prüfe vor dem Upload die [Standardsichtbarkeit bei Strava](https://www.strava.com/settings/privacy). In einer Aktivität **Zu Strava hochladen** wählen. Dabei gehen Titel und die einzelne Aufzeichnung (FIT, FIT.GZ als FIT, TCX oder GPX) einschließlich GPS und Messwerten an Strava. Ist die Startzeit korrigiert, verwendet Plēnum den korrigierten Export.

Vor jedem Upload prüft Plēnum vorhandene Aktivitäten im Zeitfenster von zwei Minuten um den Start. Bei korrigierten FIT-Dateien wird zusätzlich der ursprüngliche Start geprüft. Dafür braucht die App auch Leserechte für private Aktivitäten. Ein Treffer oder eine fehlgeschlagene Prüfung stoppt den Upload. Prüfe bei größeren Zeitabweichungen auch selbst, ob Garmin die Aktivität schon übertragen hat. Bei unbestätigtem Empfang zuerst bei Strava nachsehen. Die App sendet nie automatisch erneut.

Technische Referenz zu [Strava OAuth](https://developers.strava.com/docs/authentication/) und [Uploads](https://developers.strava.com/docs/uploads/).

## Coach

Verbinde [Claude über MCP](CLAUDE-UND-TAILSCALE.md) und wähle unter **Claude & Fernzugriff** die Berechtigung **Coaching**.

1. **Übersicht** zeigt den aktuellen Block, den Stand zum Wettkampfziel und offene Planänderungen. Prüfe Vorschläge und übernimm oder verwirf sie hier.
2. **Trainingsplan** zeigt die Phasen, Wochenstunden und Einheiten. Zum Erstellen und Ergänzen des Plans schickst du den vorbereiteten Auftrag in Claude ab.
3. **Wochenreview** vergleicht Soll und Ist. Unter **Wochenaufgabe in Claude einrichten** findest du die Vorlage für Sonntag um 20 Uhr. Aktualisiere damit eine bestehende Aufgabe oder lege sie in Claude an.
4. **Gedächtnis** öffnet die lokale Datei `coach-memory.md`. Du kannst Erkenntnisse ergänzen oder korrigieren. Sichere die Datei zusammen mit der Trainingsdatenbank.

Mit **Übersicht → Woche mit Claude planen** startest du denselben Ablauf einmalig. Sende den vorbereiteten Auftrag in Claude. Claude bewertet deine Zielentwicklung und prüft die direkt folgende Woche. Fällige weitere Wochen und Anpassungen bekommst du zusammen zur Freigabe. Erst **Übernehmen** schreibt die Einheiten in den Kalender.

Originaldateien und GPS-Tracks bleiben lokal. Claude kann über den Connector Trainingsdaten, berechnete Werte, Feedback und das Gedächtnis lesen.

**Lieber ohne KI?** Im Menü oben rechts (dein Name) schaltet **AI-Features** alles auf einmal aus: Coach, Check-ins, Vorschläge auf der Startseite und den Zugang für Claude. Danach geht keine Anfrage mehr an einen KI-Anbieter. Kalender, Workout-Vorlagen, Wettkämpfe und Export bleiben, du planst selbst. Pläne, Einstellungen und Verbindungen sind beim Einschalten wieder da.

Alle Details zur Einrichtung: [AI-COACH.md](AI-COACH.md)

## Von unterwegs und mit Claude

In der Seitenleiste unter **Claude & Fernzugriff** steht alles, was dafür nötig ist: der Tailscale-Status, die Befehle zum Kopieren, das Token und der Freigabecode.

- **Von unterwegs:** Tailscale auf Rechner und Handy installieren, einmal `tailscale serve --bg 5000` (Windows-App) oder `tailscale serve --bg 80` (Docker) ausführen und auf dem Handy `https://<rechner>.<tailnet>.ts.net` öffnen. Die App ist nur in deinem Tailnet sichtbar.
- **Claude Code und Claude Desktop** verbinden sich mit einem Token, das im Dialog erzeugt wird. Der Dialog zeigt dazu den fertigen Befehl bzw. die Konfiguration.
- **claude.ai und die Claude-App auf dem Handy** erreichen Training Plēnum über einen [eigenen Tailscale Funnel auf Port 443](CLAUDE-UND-TAILSCALE.md#separater-funnel-mit-docker). Nur MCP und die Anmeldung sind öffentlich erreichbar. Für den Connector „Training Plēnum“ kannst du ein eigenes Passwort und eine Authenticator-App einrichten.
- **Nur lesen** ist die Voreinstellung. **Coaching** erlaubt Wochenberichte, Feedback, Gedächtnis und die Arbeit mit dem Trainingsplan. **Coaching & Kalender** erlaubt zusätzlich freie Workouts und Vorlagen. Auf deinen ausdrücklichen Auftrag kann Claude auch eine einzelne ungesperrte Einheit im Trainingsplan direkt verschieben und bearbeiten.

Einrichtung, Sicherheit, Docker und Fehlersuche: [CLAUDE-UND-TAILSCALE.md](CLAUDE-UND-TAILSCALE.md)

## Sanitas SBF 72

Unter **Profil → Waage** oder **Import und Export → Körperwerte** kannst du deine Sanitas SBF 72 mit einem Mac in Bluetooth-Reichweite verbinden. Der Mac empfängt die Messungen auch bei geschlossenem Browser. Du siehst die letzten 30 Messungen und kannst neue Werte automatisch als Profilgewicht übernehmen.

Auf der Startseite zeigt **Gewicht** unter **Erholung** den aktuellen Wert und die Veränderung. Am ersten Messtag siehst du die einzelnen Messzeiten. Ab dem zweiten Messtag kannst du zwischen 7, 30 und 90 Tagen wechseln. Für jeden Tag zählt die letzte Messung.

Installiere den lokalen Dienst auf dem Mac einmal mit `bash sanitas-bridge/install-mac.sh`. Wähle anschließend im Waagendialog deinen vorhandenen Benutzerplatz aus. Die [Anleitung für die SBF 72](sanitas-bridge/README.md) beschreibt die Kopplung, den ersten Test und das Trennen.

## WHOOP

### Über NOOP auf dem Mac

Mit `TRAINHUB_NOOP_WEB_URL` zeigt **Körper** direkt die laufende NOOP-Oberfläche. Melde dich dort beim ersten
Öffnen mit dem NOOP-Web-Passwort an. Unter **Erholung** steht die HFV in Millisekunden. Über **NOOP → Plēnum**
wechselst du zur lokalen Tagesansicht. Sie springt auch ein, wenn der NOOP-Server fehlt oder gerade neu startet.

Plēnum prüft die Oberflächenversion beim Öffnen, bei der Rückkehr in den Tab und alle 30 Sekunden, solange die Seite sichtbar
ist. Neue Versionen aus `main` erscheinen nach dem Update von `noop-web` automatisch. Ein offener Eingabedialog wartet
bis zum nächsten Abgleich. Der Versionscheck ruft keine Gesundheitsdaten ab. Er führt auch keinen Git-Pull aus.

#### Lokale Tagesansicht

Wähle im Kalender ein Datum oder blättere mit den Pfeilen. Tippe auf einen der drei Ringe, um den Verlauf für diesen Messwert zu sehen. Die Mittelwerte berücksichtigen nur Tage mit Messwerten.

Der Pulsverlauf zeigt Mittelwert und Spanne je zehn Minuten. Bewege den Zeiger über die Kurve oder nutze die Pfeiltasten im Diagramm. Bei importierten Nächten ohne genaue Phasenzeiten zeigt ein Balken die Anteile der Schlafphasen.

Wenn NOOP den Strap bereits per Bluetooth ausliest, kann Training Plēnum die lokale SQLite-Kopie von `noop-web` verwenden. Der Mac aktualisiert sie standardmäßig alle fünf Minuten. Unter **WHOOP** siehst du den Zeitpunkt der Kopie und den letzten gemessenen Puls getrennt. Ist die Kopie älter als 30 Minuten oder nicht lesbar, erscheint dort eine Warnung. Bei einem Lesefehler bleiben die zuletzt geladenen Werte bis zum Neustart im Speicher.

Ergänze in der lokalen `docker-compose.override.yml` die folgenden Einträge und starte die Dienste mit `docker compose up -d --no-deps frontend backend` neu. Die URL muss aus dem Frontend-Container erreichbar sein. Binde den ganzen Snapshot-Ordner schreibgeschützt ein, damit Docker den atomaren Dateiaustausch sieht. Verwende dafür ausschließlich die fertige Kopie. Die aktive SQLite-Datei in `OpenWhoop` gehört zusammen mit ihren WAL-Dateien auf den Mac.

```yaml
services:
  frontend:
    environment:
      - TRAINHUB_NOOP_WEB_URL=http://host.docker.internal:8790
  backend:
    volumes:
      - "${HOME}/Library/Application Support/noop-web/snapshot:/noop-snapshot:ro"
    environment:
      - TRAINHUB_NOOP_SNAPSHOT=/noop-snapshot/whoop.sqlite
```

Die Docker-Oberfläche leitet `/noop/` an den eingetragenen Server weiter. Verwende dafür nur deinen eigenen, vertrauenswürdigen
NOOP-Server mit Unterstützung für `/embed`. Die Sitzung gilt nur unter `/noop/`. Für die reine Plēnum-Ansicht genügt der
Backend-Eintrag. Statische Frontend-Builds benötigen für die NOOP-Ansicht einen entsprechenden Reverse Proxy.

Training Plēnum kombiniert pro Datum die importierte Historie (`my-whoop`) mit ergänzenden NOOP-Werten (`my-whoop-noop`). Strain wird auf 0–21 umgerechnet. Readiness und Schlafschuld berechnet Training Plēnum selbst. Die Recovery aus NOOP wird separat angezeigt, sofern vorhanden. Die Tageswerte stehen auch im Kalender, im Dashboard, im Coach und über den bestehenden MCP-Zugriff zur Verfügung. Die Rohdaten bleiben bei NOOP.

Solange `TRAINHUB_NOOP_SNAPSHOT` gesetzt ist, ruhen die Bridge und ihre Schreibfunktionen im Backend. Entferne die Variable und den Mount und starte das Backend neu, um zur Bridge zurückzukehren.

### WHOOP 4.0 über die Bridge

Training Plēnum liest einen **WHOOP 4.0** direkt aus, ohne WHOOP-App. Eine kleine Bridge auf dem Mac hält die Bluetooth-Verbindung und schickt die Rohdaten an Training Plēnum; Einrichtung und Status findest du in der Seitenleiste unter **WHOOP**.

- **Stand (Phase 2):** Herzfrequenz, R-R-Abstände und Bewegung kommen an. Daraus berechnet Training Plēnum pro Tag Schlafdauer, nächtliche HRV (RMSSD), Ruhepuls, eine Readiness von 0 bis 100 gegenüber deiner persönlichen Baseline, Strain (0–21) und Schlafschuld. Die Readiness erscheint nach 4 Nächten (vorläufig) und ist ab 14 Nächten verlässlich. Die Werte stehen auf der Startseite (Kachel **Erholung** und ein Hinweis, wenn eine harte Einheit auf einen schlechten Erholungstag fällt), im Kalender (Punkt und Readiness je Tag, Wochenmittel) und im Dashboard (HRV mit Normalbereich und Readiness auf derselben Zeitachse wie die Fitness). Der KI-Coach folgt.
- Alle Werte sind eigene Näherungen, keine offiziellen WHOOP-Scores und kein Medizinprodukt. Methoden: [RESEARCH-ANALYTICS.md](docs/whoop-integration/RESEARCH-ANALYTICS.md).
- Der Strap muss dafür von der WHOOP-App getrennt werden. Danach erhalten WHOOP-App und WHOOP-Cloud keine Daten mehr.
- Die Rohdaten jedes Uploads bleiben 30 Tage erhalten (`WHOOP_RAW_RETENTION_DAYS`), damit Decoder-Korrekturen per **Rohdaten neu einlesen** nachträglich greifen.

Einrichtung und Fehlersuche: [whoop-bridge/README.md](whoop-bridge/README.md). Plan und Protokoll-Recherche: [docs/whoop-integration/](docs/whoop-integration/).

## Startseite anpassen

Im Menü oben rechts (dein Name) unter **Hintergrund** wählst du **Landschaft**, ein eigenes **Foto** (JPEG, PNG oder WebP bis 10 MB) oder **Aus** (Standard). Die Wettkampfziel-Karte hat ein eigenes Foto: Kamera-Symbol zum Hinzufügen, Mülleimer zum Entfernen. Fotos bleiben auf deinem Rechner.

## Installation

### Windows-App

Am einfachsten: `TrainingPlenum-Setup-<Version>.exe` von der [Releases-Seite](../../releases) laden und ausführen. Admin-Rechte sind nicht nötig. Danach startet Training Plēnum über das Startmenü in einem eigenen Fenster, ohne Python, Node.js oder Browser-Tab.

- **Daten** liegen in `%LOCALAPPDATA%\Training Plenum`: Datenbank, Originaldateien, der Serverschlüssel (`data\ai-encryption-key.txt`) und ein Log der letzten Sitzung. Updates und Deinstallieren lassen sie stehen. Zum Sichern diesen Ordner kopieren.
- **Update:** neuen Installer einfach drüber installieren.
- **Voraussetzung:** Windows 10 oder 11 (64 Bit) mit der Microsoft Edge WebView2-Runtime, die dort normalerweise schon installiert ist. Die App nutzt Port 5000 auf `127.0.0.1`; die Version per `start-local.ps1` darf nicht gleichzeitig laufen.
- **Bisherige Daten übernehmen** (vorher per `start-local.ps1` genutzt): beide Versionen beenden, dann nach `%LOCALAPPDATA%\Training Plenum` kopieren: `backend\data\trainhub.db` und `.run\ai-encryption-key.txt` in den Unterordner `data`, den Inhalt von `backend\uploads` in den Unterordner `uploads`.
- Windows SmartScreen kann beim ersten Start warnen, weil der Installer nicht signiert ist: **Weitere Informationen → Trotzdem ausführen**.

**Installer selbst bauen** (Python 3.12, Node.js und [Inno Setup 6](https://jrsoftware.org/isdl.php)): `.\desktop\build-windows.ps1 -Version 1.2.3`, das Ergebnis liegt in `dist/`. GitHub Actions baut ihn bei jedem Tag wie `v1.2.3` oder `1.2.3` und hängt ihn an das Release; für ein schon bestehendes Release den Workflow „Windows-App“ von Hand mit dem Tag als „release“ starten (`.github/workflows/windows-app.yml`).

### Start unter Windows (aus dem Quellcode)

**Einmalig einrichten** (im Projektordner, mit Python 3.12 oder neuer für Garmin Connect):

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
cd frontend
npm install
npm run build
cd ..
```

**Starten:**

```powershell
.\start-local.ps1
```

Dann im Browser http://localhost:3000 öffnen. Die Server laufen unsichtbar im Hintergrund; Logs und Prozess-IDs liegen in `.run/`. Beenden mit `Stop-Process -Id <ID>`. Ist ein Port schon belegt, zuerst das andere Programm beenden.

Nach Änderungen an der Oberfläche in `frontend` erneut `npm run build` ausführen.

### Mit Docker (empfohlen)

```bash
docker-compose up --build
```

Danach im Browser öffnen:

- App: http://localhost:3000
- API: http://localhost:5000/api/health

### Ohne Docker (Linux/macOS)

```bash
# Backend
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python app.py            # läuft auf http://localhost:5000

# Frontend (zweites Terminal)
cd frontend
npm install
npm start                # läuft auf http://localhost:3000
```

## Wie wird gerechnet?

Alle Formeln sind offen im Code nachlesbar. Die wichtigsten:

- **Normalized Power (NP):** berechnet aus dem gleitenden 30-Sekunden-Durchschnitt der Leistung, nach der [Methode von TrainingPeaks](https://help.trainingpeaks.com/hc/en-us/articles/204071804-Normalized-Power).
- **TSS (Rad):** `Stunden × (NP / FTP)² × 100`. Nur für Radfahrten, bei denen fast die ganze Zeit Leistung aufgezeichnet wurde. Sonst bleibt der Wert leer statt geschätzt.
- **Fitness (CTL):** über 42 Tage gewichteter Durchschnitt der Tagesbelastung: `Fitness heute = Fitness gestern + (Belastung heute − Fitness gestern) / 42`. Belastung ist der Leistungs-TSS einer Radfahrt, sonst ein Puls-TSS: `Stunden × (Puls / Schwellen-HF)² × 100` mit Schwellen-HF = 90 % der HFmax. Einheiten, bei denen der Puls weniger als die halbe Zeit aufgezeichnet wurde, zählen nicht.
- **Pulszonen (5):** Grenzen bei 60, 70, 80 und 90 % der maximalen Herzfrequenz.
- **Leistungszonen (7):** Grenzen bei 55, 75, 90, 105, 120 und 150 % der FTP.
- **Geplante Routen:** Der Anstieg kommt aus den Höhen alle 30 m, über 300 m gemittelt; ein Auf und Ab unter 5 m zählt nicht. Ohne das würde das grobe Höhenmodell aus einer flachen Strecke Hunderte Höhenmeter machen. Die Zeit stammt vom Routendienst, der Steigungen berücksichtigt, umgerechnet auf dein übliches Tempo (Median deiner letzten 20 Einheiten im Freien; bei weniger als drei Einheiten 23 km/h auf dem Rad, 10 km/h beim Laufen).
- **Lücken:** Fehlende Werte werden nie als Null gezählt. Lücken über 30 Sekunden und Sportwechsel trennen die Daten.
- **Wochen** beginnen am Montag, Datumsangaben richten sich nach der Zeitzone deines Browsers.

Berechnungen werden pro Aktivität zwischengespeichert. Deshalb sind Filter schnell, und nach einer FTP-Änderung werden nur die Zonen neu eingeteilt.

## Für Entwickler

**Tests ausführen:**

```powershell
cd backend
.venv/Scripts/python.exe -m unittest -v
cd ../whoop-bridge
python -m unittest -v
cd ../frontend
npm test -- --watchAll=false --runInBand
npm run build
```

Die Tests nutzen eine temporäre Datenbank und verändern keine eigenen Aktivitäten.

**Speicherorte:** Datenbank und Uploads liegen standardmäßig in `backend/data` und `backend/uploads`. Mit `DATABASE_URL` und `UPLOAD_FOLDER` lassen sie sich ändern. Beim Start ergänzt das Backend fehlende Tabellen und Spalten, ohne vorhandene Daten zu ersetzen. Persönliche Aufzeichnungen und Datenbanken sind von Git ausgeschlossen.

**Technik:** React 18 (Frontend), Python Flask (Backend), SQLite (Datenbank), fitparse, gpxpy und lxml (Dateien lesen), Garmin FIT SDK (Workout-Export), Leaflet mit OpenStreetMap (Karten), Valhalla (Wege für geplante Routen), Docker Compose und Nginx.

**Workout-Export:** `backend/workout_export.py` erzeugt die FIT-Datei mit dem offiziellen [Garmin FIT SDK](https://github.com/garmin/fit-python-sdk). Jede Datei wird vor dem Download erneut eingelesen und auf Schritte, Wiederholungen und Zielwerte geprüft.

**Wichtige API-Endpunkte:**

| Methode | Endpunkt | Zweck |
|---------|----------|-------|
| GET | `/api/health` | Läuft der Server? |
| GET / PUT | `/api/user` | Profil, FTP, max. Herzfrequenz und der Schalter `aiEnabled` für die AI-Features |
| GET | `/api/activities` | Alle Aktivitäten |
| GET / PUT / DELETE | `/api/activities/:id` | Eine Aktivität ansehen, ändern, löschen |
| GET | `/api/activities/previews?ids=` | Streckenumriss, kleiner Verlauf und Belastung für die Liste |
| POST | `/api/upload` | Datei hochladen |
| POST | `/api/activities/manual` | Aktivität von Hand anlegen |
| GET | `/api/analytics` | Daten für das Dashboard |
| GET | `/api/best-efforts` | Bestwerte |
| GET / POST | `/api/workouts` | Geplante Workouts |
| PUT / DELETE | `/api/workouts/:id` | Workout ändern oder löschen |
| POST | `/api/workouts/export` | Workout als Garmin-FIT-Datei |
| GET / POST | `/api/routes` | Geplante Routen auflisten, eine speichern |
| GET / PUT / DELETE | `/api/routes/:id` | Eine Route mit Punkten und Wegen öffnen, ändern, löschen |
| POST | `/api/routes/calculate` | Wege zwischen den Punkten (`points`) für `profile` `road`, `gravel` oder `run` |
| GET | `/api/routes/start` | Wo die Karte öffnet und das übliche Tempo |

| GET / DELETE | `/api/whoop` | WHOOP-Status; trennen (`?deleteData=1` löscht auch die Daten) |
| POST | `/api/whoop/token` | Bridge-Token erzeugen oder erneuern (wird nur einmal angezeigt) |
| POST | `/api/whoop/sync` | Bridge um sofortigen Sync bitten |
| POST | `/api/whoop/recompute` | Rohdaten neu dekodieren und alle Tage neu berechnen |
| GET | `/api/whoop/days?from=&to=` | Tageswerte: Schlaf, HRV, Ruhepuls, Readiness, Strain, Schlafschuld |
| GET | `/api/whoop/dashboard?date=JJJJ-MM-TT` | NOOP-Tagesdashboard mit Pulsverlauf, Schlafphasen, Aktivitäten und 30 Tagen Verlauf |
| POST | `/api/whoop/bridge/heartbeat`, `/api/whoop/bridge/frames` | Nur für die Bridge (Bearer-Token) |
| GET / DELETE | `/api/garmin` | Garmin-Status; trennen (Aktivitäten bleiben, `?deleteWorkouts=1` löscht gesendete Workouts aus Garmin) |
| POST | `/api/garmin/login`, `/api/garmin/mfa` | Mit Garmin anmelden, ggf. Zwei-Faktor-Code bestätigen |
| POST | `/api/garmin/sync` | Abgleich sofort starten (Aktivitäten holen, Einheiten senden) |
| PUT | `/api/garmin/settings` | Senden geplanter Einheiten an/aus (`removeWorkouts` löscht gesendete) |
| POST | `/mcp` | MCP-Server für Claude (Streamable HTTP, Bearer-Token oder OAuth) |
| GET | `/api/mcp` | Claude-Zugang: Token-Status, Schreibrecht, verbundene Apps |
| POST / DELETE | `/api/mcp/token` | Persönliches Token erzeugen (wird nur einmal angezeigt) oder löschen |
| PUT | `/api/mcp/settings` | `allowCoach` für Coaching und `allowWrite` für den zusätzlichen Kalenderzugriff |
| POST | `/api/mcp/pairing` | Freigabecode für die Anmeldung der Claude-Apps (10 min, einmal) |
| DELETE | `/api/mcp/connections[/:id]` | Verbundene Claude-Apps trennen |
| GET | `/api/remote-access` | Tailscale-Status, Freigaben und Befehle (`?refresh=1` prüft neu) |
| GET / POST | `/.well-known/oauth-*`, `/oauth/register`, `/oauth/authorize`, `/oauth/token` | OAuth 2.1 für Claudes Connectors |

Die Endpunkte des KI-Coachs stehen in [AI-COACH.md](AI-COACH.md).

## Geplante Features (v2+)

- [ ] Fitness / Ermüdung / Form (CTL/ATL/TSB)
- [ ] Coach-Accounts mit Zugriff auf Athleten
- [ ] Erweiterte Analysen (Leistungskurve, Zonentabellen)
- [x] Garmin Connect (Aktivitäten abholen, geplante Einheiten in den Garmin-Kalender)
- [x] [Strava](#strava) verbinden und einzelne Aufzeichnungen hochladen
- [ ] WHOOP 4.0: Rohdaten per Bridge ✓, Erholung/HRV/Schlaf/Belastung ✓, Planungshinweise ✓, Coach-Kontext
- [x] TSS fürs Radfahren mit einstellbarer FTP (TSS fürs Laufen folgt)
- [ ] Trainingsplan-Builder
- [ ] Benutzeranmeldung (JWT)
- [ ] PostgreSQL für den Produktivbetrieb
- [ ] DSGVO-konforme Datenverwaltung

## Lizenz

[MIT](LICENSE): Du darfst Training Plēnum kostenlos nutzen, verändern und weitergeben, auch kommerziell, solange der Lizenzhinweis erhalten bleibt. Verwendete Bibliotheken wie das Garmin FIT SDK stehen unter ihren eigenen Lizenzen.
