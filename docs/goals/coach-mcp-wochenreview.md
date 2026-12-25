# Claude über MCP und Wochenreview

Ziel ist eine wöchentliche Entscheidung für die nächste Trainingswoche auf Basis der tatsächlichen Einheiten. Das dauerhafte Gedächtnis gehört dem Athleten in Training Plēnum.

- AK-1 Claude über den vorhandenen MCP-Server ist der einzige Coach. Bestehende Verbindungen und Pläne bleiben nutzbar. Es gibt keine Provider-Schlüssel-Eingabe und keine ausgehenden Modellaufrufe.
- AK-2 Die Wochenansicht zeigt ursprünglichen Plan, aktuelle Termine, aufgezeichnetes Training und offene Zuordnungen. Mehrdeutiges lässt sich korrigieren.
- AK-3 Bei Intervallen werden Belastungsabschnitte einzeln mit ihren Zielen verglichen. Datenlücken und Schätzungen bleiben sichtbar.
- AK-4 Claude kann den Review direkt über MCP durchführen. Schlussfolgerungen und Strategie sind pro Woche abrufbar. Dauerhafte Erkenntnisse stehen in einer lokal editierbaren Markdown-Datei und werden beim Planen berücksichtigt.
- AK-5 Lesen, Coaching und freier Kalenderzugriff sind getrennt. Planänderungen durchlaufen die Planprüfung vor der Bestätigung. Fixierte Einheiten bleiben geschützt.
- AK-6 Tests mit synthetischen Trainingsdaten, MCP-Aufrufen, UI und Produktionsbuild prüfen den Ablauf.
