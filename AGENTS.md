# Service Garage

- Jedes Feature auf einem eigenen Branch entwickeln, prüfen und mit `git merge --no-ff` in main übernehmen. Pull Requests sind nicht nötig.
- Architektur und Datenmodell kommender Phasen stehen in docs/PLAN.md.
- Bestehendes Design und mobile Navigation beibehalten.
- Fahrzeugdaten lokal halten. Keine persönlichen Beispieldaten einchecken.
- Bei Datenänderungen alte Backups, Import und Tabellenexport berücksichtigen.
- Vor dem Merge npm test und npm run build ausführen und geänderte Ansichten prüfen.
- ROADMAP.md, TODO.md und CHANGELOG.md bei Änderungen am Projektstand aktualisieren.
