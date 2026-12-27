# Aktivitäten berichtigen und einzeln zu Strava senden

[Issue #37](https://github.com/johannesgraf2/Training-Plenum/issues/37) enthält beide Meilensteine.
Die Originalaufzeichnung bleibt die Quelle für jeden neuen Export.

## Startzeit und Export

- AK-Z1 – Start in der Aktivitätsansicht, per PUT und mit Schreibrecht per MCP ändern. Ungültige Eingaben bleiben ohne Wirkung.
- AK-Z2 – Messpunkte, Abschnitte und Runden um denselben Betrag verschieben. Eigene Titel, Messwerte, Pausen und Dauer erhalten.
- AK-Z3 – Kalender, Analyse, Bestwerte und Planabgleich folgen dem neuen Start. Garmin-ID und Datei-Hash bleiben erhalten.
- AK-Z4 – Original und korrigierte Aufzeichnung getrennt anbieten. Den Export erneut einlesen und mit den Messwerten vergleichen.

## Strava

- AK-S1 – Über OAuth verbinden und trennen. Zugangsdaten verschlüsseln und erneuern.
- AK-S2 – Erst auf ausdrücklichen Wunsch eine einzelne Datei mit dem aktuellen Start senden.
- AK-S3 – Vorher den ursprünglichen und den neuen Zeitpunkt prüfen. Duplikate, laufende Verarbeitung und Fehler verständlich anzeigen.
