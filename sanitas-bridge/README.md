# Sanitas SBF 72 mit Training Plēnum verbinden

Der Mac empfängt Messungen per Bluetooth Low Energy und liefert sie an das lokale Backend auf Port 5000. Der Browser kann dabei geschlossen bleiben. Der Dienst läuft als LaunchAgent des angemeldeten Benutzers, auch wenn Training Plēnum in Docker läuft.

## Einmal einrichten

1. Richte deinen Benutzerplatz in **Sanitas HealthCoach** ein, falls noch keiner existiert. Merke dir die Nummer auf dem Waagendisplay (z. B. **U:2**). Schließe HealthCoach danach vollständig, damit die App die Waage beim Aufwachen nicht belegt.
2. Starte Training Plēnum auf dem Mac. Für die Installation brauchst du die Xcode Command Line Tools mit Swift. Im Projektordner genügt einmal `bash sanitas-bridge/install-mac.sh`. Das Skript baut „Plēnum Waage“ aus dem Quellcode, installiert den Dienst und startet ihn. Es funktioniert auch zum Aktualisieren. Nach einem Update fragt macOS eventuell erneut nach der Bluetooth-Freigabe. Die Zuordnung zum Speicherplatz bleibt erhalten.
3. Öffne auf dem Mac **Profil → Waage → Waage suchen**. Erlaube „Plēnum Waage“ den Bluetooth-Zugriff. Tippe die Trittfläche kurz an. Die Suche läuft zwei Minuten. Wenn mehrere SBF 72 angezeigt werden, wecke bei einer neuen Suche nur deine.
4. Wähle **deinen Speicherplatz** und die Waage aus. Entscheide, ob neue Messungen das Profilgewicht aktualisieren sollen. Bestätige bei Bedarf die macOS-Kopplung am Mac. Gib den vierstelligen Benutzer-Code vom Waagendisplay im Waagendialog ein. Eine etwaige Bluetooth-Kopplungsnummer ist davon unabhängig.
5. Beim nächsten regulären Wiegen erscheint der übertragene Wert unter **Letzte Messung**. Der Mac wartet auch bei geschlossener App auf die Waage.

## Gewicht auf der Startseite

Unter **Erholung** zeigt die Karte **Gewicht** die letzte Messung mit lokaler Uhrzeit. Bei mehreren Messungen am selben Tag zeigt sie zunächst den Tagesverlauf. Sobald mehrere Messtage vorliegen, stehen 7, 30 und 90 Tage zur Wahl. Der Zeitraum endet am letzten Messtag und zeigt jeweils den letzten Wert eines Tages. Die Änderung bezieht sich auf den ersten sichtbaren Wert. Einzelne Punkte lassen sich per Maus, Berührung oder Pfeiltasten auswählen.

Die Karte aktualisiert sich bei sichtbarer Startseite alle 30 Sekunden und beim Zurückkehren zum Fenster. Über **Waage** kommst du zum vollständigen Messprotokoll der letzten 30 Messungen.

## Wiederverbindung

Nach der Kopplung hört der Mac auf Bluetooth-Signale der gespeicherten Waage. Parallel versucht er, die bekannte Gerätekennung direkt zu erreichen. Nach 22 Sekunden ohne Antwort bricht er den Versuch ab und startet die Suche neu. In den ersten acht Sekunden dieser neuen Suche verwendet er nur frisch erkannte Geräte. Meldet sich die Waage während eines laufenden Versuchs, erhält der Verbindungsaufbau eine eigene Frist. Die Funksuche endet erst, wenn die Verbindung steht.

Bestätigt die Waage den Speicherplatz, verarbeitet der Dienst auch Messpakete, die während der Freigabe ankamen. Jede Messnachricht verlängert die Wartezeit. Schaltet die Waage sich aus, beginnt die Suche wieder. Bleibt die Verbindung ohne weitere Daten bestehen, startet der Dienst nach drei Minuten Funkstille einen neuen Versuch.

Unter **Profil → Waage** stehen die letzten Kontaktzeiten seit dem Start des Dienstes. **Signal** zeigt die letzte erkannte Funkmeldung der verknüpften Waage. **Verbindung** zeigt, wann macOS die Verbindung hergestellt hat. Bei einer direkten Verbindung kann der erste Zeitpunkt fehlen. **Gewicht empfangen** bezeichnet die Ankunft auf dem Mac. Die Uhrzeit im Messverlauf stammt von der Waage und kann bei nachträglicher Übertragung früher liegen. Die Kontaktzeiten liegen nur im Arbeitsspeicher. Ein anderes Gerät mit demselben Namen bekommt keinen Code.

## Betrieb und Grenzen

- Der Mac muss wach, angemeldet und in Bluetooth-Reichweite sein. Bei einer Unterbrechung der Verbindung zum Backend puffert der laufende Dienst empfangene Werte lokal. Er nimmt die Übertragung nach dem nächsten erfolgreichen Kontakt wieder auf. Nach einem Neustart braucht der Dienst zuerst das Backend.
- Der Dienst liest Gewicht und, soweit mitgesendet, BMI, Körperfett, Wasser, Muskelanteil und Grundumsatz. Die Anzeige berechnet den Wasseranteil aus Wassermasse und Gewicht. Bei der SBF 72 enthält die Gewichtsmeldung die Benutzerkennung und die Uhrzeit. Ein direkt anschließendes Körperanalysepaket ohne eigene Kennung gehört nur innerhalb derselben Verbindung zu dieser Messung. Ohne eindeutige Zuordnung erfolgt kein Import. Der Dienst stellt die Waagenuhr nach der Freigabe auf die lokale Zeit des Macs, sofern die Waage den Bluetooth-Zeitdienst anbietet. Gespeicherte Messungen behalten ihren ursprünglichen Zeitstempel.
- Training Plēnum zeigt die letzten 30 Messungen. Der Dienst fragt kein Archiv bei Sanitas ab. Bereits auf der Waage gespeicherte Messungen können nur ankommen, wenn die Waage sie beim Verbinden überträgt. Werte von vor der Einrichtung ändern das Profilgewicht nicht.
- Unter **Profil → Waage** lässt sich die automatische Übernahme ins Profil jederzeit ausschalten. **Waage trennen** löscht die Verknüpfung und den hinterlegten Code. Der bisherige Verlauf und das Profilgewicht bleiben erhalten. Noch ausstehende Messungen dieser Verbindung werden nach dem Trennen verworfen.
- Der Dienst ist für die SBF 72 mit vorhandenem Benutzerplatz ausgelegt. Er legt keine Plätze an und schreibt keine Profildaten auf die Waage. Die konkrete Firmware und die Bluetooth-Kopplung müssen am Gerät geprüft werden.

## Bei Problemen

- **Kein Gerät gefunden** – Bluetooth am Mac einschalten, die Freigabe unter **Systemeinstellungen → Datenschutz & Sicherheit → Bluetooth** prüfen, HealthCoach schließen und die Waage erneut aufwecken.
- **Andere Gerätekennung** – Der Mac hat eine weitere SBF 72 gesehen. Bestehende Kopplungen bleiben unverändert. Nur wenn die eigene Waage tatsächlich eine neue Kennung hat, unter **Profil → Waage** die Verknüpfung lösen und das Gerät erneut auswählen.
- **Kein Code oder keine Messung** – Zuordnung zum angezeigten Speicherplatz in HealthCoach prüfen und die App wieder schließen. Gegebenenfalls die Waage in Training Plēnum trennen und erneut auswählen. Ein Zurücksetzen der Waage ist nicht erforderlich.
- **Mac-Dienst offline** – Mit `launchctl print gui/$(id -u)/com.trainingplenum.sanitas` den Zustand prüfen. Dieselbe Installation erneut ausführen, wenn die App, der Dienst oder das lokale Zugangsrecht fehlt. Das Backend muss unter `http://127.0.0.1:5000` erreichbar sein.
- **Deinstallieren** – Erst im Profil trennen und anschließend `bash sanitas-bridge/install-mac.sh --uninstall` ausführen. Das stoppt den Dienst, entfernt seinen Autostart und widerruft den lokalen Zugang. Programm und Puffer bleiben unter `~/.trainingplenum-sanitas/`.

## Daten und Tests

Der Mac hält sein lokales Zugriffstoken und den Puffer im privaten Ordner `~/.trainingplenum-sanitas/`. Das Backend erhält nur den Token-Hash in `backend/data/sanitas.sha256`. Es speichert den Waagencode verschlüsselt, wie andere Zugangsdaten in Training Plēnum. Der Messverlauf liegt in der lokalen Trainingsdatenbank. Nur das optionale Profilgewicht gelangt in das bestehende Athletenprofil. Die übrigen Körperwerte werden weder an den Coach noch an externe Dienste übertragen. Wie die übrige App gehört der Zugang in ein vertrauenswürdiges Netz.

Mit `bash sanitas-bridge/test-mac.sh` auf dem Mac die synthetischen Bluetooth-Pakete und den Puffer testen. Der Test prüft den Produktionscode gegen CoreBluetooth und simuliert dann mit Testgeräten unbeantwortete Verbindungsversuche, einen veralteten Geräteeintrag, eine gleichnamige Waage, den Bluetooth-Neustart und vorzeitig eintreffende Daten. Im Backend prüft `python -m unittest test_scale` den Import mit einer temporären Datenbank. Auf dem Mac schließt dieser Test die vom Swift-Decoder erzeugten Werte ein.

Apple beschreibt die unbegrenzte Dauer eines [direkten Verbindungsversuchs](https://developer.apple.com/documentation/corebluetooth/cbcentralmanager/connect%28_%3Aoptions%3A%29) und die [erneute Gerätesuche](https://developer.apple.com/library/archive/documentation/NetworkingInternetWeb/Conceptual/CoreBluetooth_concepts/BestPracticesForInteractingWithARemotePeripheralDevice/BestPracticesForInteractingWithARemotePeripheralDevice.html).

Die [Sanitas-Anleitung](https://sanitas-online.de/media/download/747-30_sbf72_2020-01-14_02_im1_san_de.pdf) beschreibt die Benutzerplätze. Das Datenformat folgt den Bluetooth-Profilen für [Gewicht](https://www.bluetooth.com/wp-content/uploads/Files/Specification/HTML/WSS_v1.0.1/out/en/index-en.html) und [Körperzusammensetzung](https://www.bluetooth.com/specifications/specs/body-composition-service-bcs/). Die gerätespezifischen Kennungen für Codeanzeige und Messanforderung sind auch im [SBF-72-Treiber von openScale](https://github.com/oliexdev/openScale/blob/master/android_app/app/src/main/java/com/health/openscale/core/bluetooth/scales/SanitasSbf72Handler.kt) dokumentiert.
