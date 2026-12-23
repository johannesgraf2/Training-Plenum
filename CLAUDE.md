<!-- code-prinzipien:start -->
## Code-Prinzipien (verbindlich)

- Jede unabhängige Task: neue Session, eigener Branch vom aktuellen `origin/main`, klares Ziel und Akzeptanzkriterien vor dem Coden.
- Größere Vorhaben (mehrere PRs, neues Feature, Sicherheits- oder Architekturthema): zuerst GoalEngine. Goal-Dokument liegt unter `docs/goals/<slug>.md`, Meilensteine werden Issues, PRs referenzieren Kriterien-IDs (`AK-…`).
- Ein PR pro zusammenhängender, prüfbarer Änderung; mehrere Commits sind okay. Große Features aufteilen, unabhängige Refactorings und Bugfixes in separaten PRs.
- Nie direkt auf `main` committen oder pushen. Merge nur per PR mit grünen CI-Pflichtchecks; kein Self-Merge ohne ausdrückliche Freigabe.
- Gibt es keine CI: zuerst eigenen PR `ci/setup` mit Lint, Typecheck, Tests, Build anlegen. CI-Fehler beheben, nicht umgehen (kein `--no-verify`, keine deaktivierten Tests).
- Vor dem Push lokal Lint/Tests/Build laufen lassen.
- Autofix: Schlägt die CI im eigenen PR fehl, Fehler selbstständig analysieren (`gh run view --log-failed`), auf demselben Branch beheben, pushen und erneut prüfen – ohne auf Aufforderung zu warten. Max. 3 Fix-Runden, dann stoppen und dem User Ursache und Stand melden.
- Branch-Präfixe `feat/`, `fix/`, `refactor/`, `chore/`, `docs/`, `ci/`, `test/`; Conventional Commits.
- Fremde Arbeit, die unterwegs auftaucht, nicht mit erledigen: als Issue oder Follow-up im PR festhalten, neue Session empfehlen.
- Arbeitsstand und offene Punkte im PR oder Issue dokumentieren; bei Abbruch Draft-PR mit Stand.
- Parallele lokale Sessions: separate Git Worktrees.
<!-- code-prinzipien:end -->
