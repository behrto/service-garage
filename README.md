# Service Garage

Digitales Fahrzeug- und Wartungsbuch. Läuft komplett im Browser, ohne Server.

## Lokal starten

Voraussetzung: Node.js 22.12 oder neuer.

```bash
npm install
npm run dev       # Entwicklung: http://localhost:5173/service-garage/
npm test          # Tests
npm run build     # Produktionsversion in dist/
npm run preview   # Produktionsversion ansehen
```

## Veröffentlichen mit GitHub Pages

1. Auf GitHub ein Repository mit dem Namen `service-garage` anlegen (im kostenlosen Tarif **öffentlich**).
2. Im Repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Code auf den Branch `main` pushen:
   ```bash
   git remote add origin git@github.com:<GITHUB-USERNAME>/service-garage.git
   git add -A && git commit -m "Service Garage"
   git push -u origin main
   ```
4. Unter **Actions** den Lauf abwarten. Die Seite liegt dann unter `https://<GITHUB-USERNAME>.github.io/service-garage/`.

Heißt das Repository anders, muss `base` in `vite.config.ts` angepasst werden.

## Aus Rechnung übernehmen

In der Wartungshistorie lassen sich Fotos (auch HEIC) oder PDFs einlesen. Die Texterkennung läuft im Browser, nichts wird hochgeladen. Die erkannten Werte werden vor dem Speichern geprüft.

Alle Fotos werden als **ein** Scan-PDF (Schatten ausgeglichen, benannt nach Maßnahme und Datum) an den Eintrag gehängt und lassen sich dort herunterladen. Das gilt auch für „Rechnung / Dokument anhängen“. Die Originalfotos speichert die App nicht. PDFs, etwa ein Scan aus der Notizen-App, bleiben unverändert.

## Geplante Features

- [ ] Optional: Änderungen automatisch in eine selbst gewählte Backup-Datei sichern (Chrome/Edge am Computer). Die Datei liegt außerhalb des Projekts.

## Daten und Datenschutz

- Alle Daten liegen in IndexedDB, nur in diesem Browser. Es gibt keine Synchronisierung.
- Regelmäßig unter *Einstellungen* ein JSON-Backup speichern. Auf ein anderes Gerät kommt man über Backup und Import.
- Persönliche Daten und Backups gehören nicht ins Repository.

## Architektur

| Ordner | Inhalt |
|---|---|
| `src/pages` | Ein Bereich der App pro Datei |
| `src/components` | Wiederverwendbare Bausteine (Formular, Liste, Layout) |
| `src/features` | Feldbeschreibungen für Formulare und Export |
| `src/hooks` | Datenzugriff für React |
| `src/lib` | Datenbank, Backup, Export |
| `src/lib/calc` | Reine Berechnungen mit Tests |
| `src/data` | Neutrale Startwerte |

Entscheidungen:

- **HashRouter**, damit Neuladen auf Unterseiten bei GitHub Pages funktioniert.
- **Schreibzugriffe nur über `lib/repo.ts`**. Datensätze haben UUID, Zeitstempel und Löschmarkierung, sodass später ein Backend (z. B. Supabase) ergänzt werden kann.
- **PDF** entsteht über die Druckansicht des Browsers.
