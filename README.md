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

Alle Fotos werden als **ein** Scan-PDF (Schatten ausgeglichen, benannt nach Maßnahme und Datum) an den Eintrag gehängt und lassen sich dort herunterladen. Das gilt auch für „Rechnung / Dokument anhängen“. Die Originalfotos speichert die App dabei nicht. PDFs, etwa ein Scan aus der Notizen-App, bleiben unverändert.

## Dokumente und Anhänge

Unter **Dokumente** (mobil unter **Mehr**) liegen alle Dateien an einem Ort, auch die Anhänge der Einträge. Möglich sind PDF (bis 8 MB), JPG, PNG und HEIC. Bei mehreren Bildern wählst du „ein gemeinsames PDF“ oder „einzelne Dateien“; einzeln bleiben die Originale unverändert.

Ein Dokument kann mit mehreren Einträgen oder dem Fahrzeug verknüpft sein. Fehlen Titel, Kategorie oder Datum, zeigt die App die Angaben des verknüpften Eintrags an, ohne sie zu speichern. Betrag und Kilometerstand am Dokument dienen nur zur Information: Sie zählen nicht zu den Kosten und ändern den Fahrzeugstand nicht.

Einen Eintrag zu löschen oder eine Datei dort zu entfernen, löst nur die Verknüpfung. Endgültig wird eine Datei auf der Seite „Dokumente“ gelöscht, ebenso in der Galerie, wenn ein Foto nur dort verknüpft ist. Beides fragt vorher nach. Dort gibt es auch den ZIP-Export und unter „Speicher und Aufräumen“ den belegten Platz.

## Phase 1 – Alltag

- Unter **Einstellungen → Automatische Sicherung** in einem unterstützten Browser eine neue JSON-Datei außerhalb des Projekts auswählen. Der erste Stand und spätere Änderungen einschließlich Anhängen werden in dieselbe Datei geschrieben. Vor dem Schließen „Gesichert um …“ abwarten. Bei Import, Zurücksetzen oder Neuladen endet die Sitzung. Die Datei enthält persönliche Daten im Klartext. Zusätzlich gelegentlich getrennte manuelle Sicherungen aufbewahren.
- Unter **Aufgaben** bei Bedarf „Einmalige Aufgabe“ auswählen. Datum und Kilometerziel sind optional. Erledigte Einzelaufgaben lassen sich wieder öffnen.
- **km aktualisieren** auf dem Dashboard pflegt den Verlauf. Für die Prognose nutzt die App den Kilometerzuwachs über mindestens 30 Tage innerhalb eines Jahres vor dem letzten Messpunkt. Sonst gilt die eingetragene Jahresfahrleistung. Aktuelle Kilometerstände verbessern die Schätzung.
- Auf dem iPhone in Safari über **Teilen → Zum Home-Bildschirm** hinzufügen (siehe [Offline-App](#offline-app-und-installation)).

## Phase 2 – Fahrzeugmanagement

Unter **Tankbuch** (mobil unter **Mehr**) Datum, Kilometerstand, Liter, Betrag und Füllung erfassen. Der erste volle Tank setzt den Startpunkt. Die nächste Volltankung schließt die Strecke ab. Alle dazwischen getankten Liter und Kosten einschließlich der abschließenden Tankung zählen für diese Strecke. Der Durchschnitt gewichtet nach gefahrenen Kilometern. Fehlende Tankstopps können die Werte verfälschen.

Das Tankbuch zeigt dieselben Kraftstoffausgaben wie die Kostenübersicht. Alte Einträge bei Bedarf ergänzen. JSON-Backups und das Tabellenblatt **Ausgaben** enthalten die neuen Angaben.

Unter **Kosten & Auswertungen → Versicherung & Kfz-Steuer** einen Zahlungsplan mit dem Betrag je Rate und dem ersten Fälligkeitstag anlegen. Die App rechnet monatlich, vierteljährlich, halbjährlich oder jährlich. Ab Fälligkeit zählt die Rate in der Kostenübersicht und im Dashboard. Eine tatsächliche Abbuchung wird dabei nicht geprüft. Keine zusätzlichen Einzelbuchungen für dieselben Raten anlegen.

Für einen Beitragswechsel das Enddatum des alten Plans vor die erste neue Rate setzen. Das Enddatum selbst zählt mit. Bearbeiten oder Löschen betrifft die gesamte Reihe einschließlich vergangener Raten. JSON sichert die Pläne. CSV und Excel führen sie unter **Fixkosten** separat von den Einzelausgaben auf.

Unter **Dashboard** oder **Aufgaben** über **HU eintragen** den Monat der Prüfplakette auswählen. Die Erinnerung nutzt das Monatsende und die Vorwarnzeit aus den Einstellungen. Nach **HU bestanden** das Prüfdatum und den nächsten Plakettenmonat prüfen. Die 24 Monate sind ein änderbarer Vorschlag. Die App speichert die letzte Prüfung und die nächste Frist als Aufgabe. Push-Nachrichten gibt es nicht (siehe [Erinnerungen](#erinnerungen-und-kalender)).

## Fahrzeugwert

Unter **Fahrzeugwert** (mobil unter **Mehr**) trägst du ein, was dein Fahrzeug nach eigener Schätzung, Angebot oder Gutachten wert ist. Die App ermittelt keine Marktpreise. Für die Auswertung braucht sie Kaufpreis und Kaufdatum aus den Fahrzeugdaten, für Werte je Kilometer auch den Kilometerstand bei Übernahme und bei der Bewertung.

- Alle Kennzahlen gelten vom Kauf bis zur letzten Bewertung, beim verkauften Fahrzeug bis zum Verkauf. Die Wertkurve nutzt nur den Marktwert. Bewertungen vor dem Kauf oder in der Zukunft zählen nicht.
- Werte je Monat gibt es ab 30 Tagen, je Jahr ab 365 Tagen (ein Jahr = 365 Tage), je Kilometer ab 100 km.
- Wirtschaftliche Kosten sind laufende Ausgaben plus Wertverlust. Zahlungen (Kaufpreis plus Ausgaben minus Verkaufspreis) stehen getrennt daneben. Finanzierungsraten kennt die App nicht; als Ausgabe erfasste Tilgung würde doppelt zählen.
- Szenarien schreiben die letzte Bewertung mit deinen Prozentsätzen fort. Sie sind Annahmen, keine Vorhersage.

## Mehrere Fahrzeuge

Unter **Garage** (mobil unter **Mehr**) lassen sich weitere Fahrzeuge anlegen. Ab zwei Fahrzeugen erscheint die Auswahl in der Navigation. Alle Seiten, Aufgaben, Dokumente und Exporte beziehen sich auf das gewählte Fahrzeug; die Akzentfarbe, Warnschwellen und Kachelreihenfolge gelten für alle. Beim Start gilt das Standardfahrzeug, sonst das zuletzt gewählte.

Archivierte und verkaufte Fahrzeuge bleiben einsehbar und erzeugen in Dashboard und Garage keine fälligen Aufgaben. Löschen ist endgültig und entfernt alle Einträge und Dateien dieses Fahrzeugs. Vorher nennt die App deren Anzahl, bietet ein Backup an und verlangt den Fahrzeugnamen. Das letzte aktive Fahrzeug lässt sich nicht löschen.

Kennzeichen und FIN sind nur in den Fahrzeugdaten sichtbar. CSV, Excel und Druckansicht enthalten sie nur nach ausdrücklicher Auswahl. Das JSON-Backup enthält sie immer.

## Geräte abgleichen

Unter **Einstellungen → Geräte abgleichen**:

- **Google Drive** (wenn eingerichtet, siehe [docs/GOOGLE_DRIVE.md](docs/GOOGLE_DRIVE.md)): Nach „Verbinden“ gleicht die App im Ordner „Service Garage“ deines Drive ab. Die Anmeldung gilt etwa eine Stunde und nicht über ein Neuladen hinaus; danach genügt ein Tippen auf „Erneut anmelden“. Dazwischen bleibt alles lokal nutzbar.
- **Abgleichdatei** für iCloud und jeden anderen Speicher: auf einem Gerät sichern, auf dem anderen laden. Es wird zusammengeführt, nicht ersetzt. Automatisch geschieht dabei nichts.

Bei widersprüchlichen Änderungen entscheidest du; bis dahin bleiben beide Fassungen gespeichert. Der Abgleich ersetzt kein Backup.

## Offline-App und Installation

Nach dem ersten vollständigen Laden startet die App auch ohne Internet. Die Texterkennung wird erst nach der ersten Nutzung gespeichert. Google Drive braucht weiterhin eine Verbindung.

Eine neue Version meldet sich mit „Jetzt aktualisieren“ und wird erst danach übernommen, nicht solange in einem Tab ein Formular offen ist. Werden alle Tabs geschlossen, darf der Browser sie beim nächsten Start selbst aktivieren. Unter **Einstellungen → App** lässt sich von Hand nach Updates suchen.

Installieren: auf dem iPhone und iPad in Safari über **Teilen → Zum Home-Bildschirm**, unter Android über das Angebot der App oder das Browsermenü. Auf iOS hat die App auf dem Home-Bildschirm einen eigenen Speicher, getrennt von Safari ([WebKit](https://webkit.org/tracking-prevention/)). Sie kann zunächst leer wirken: vorher ein Backup speichern oder abgleichen.

## Erinnerungen und Kalender

Unter **Erinnerungen** (mobil unter **Mehr**) stehen die Fristen aller aktiven Fahrzeuge: Ölwechsel, Inspektion (Aufgaben mit „Inspektion“ im Namen), Wartungsaufgaben, HU/AU, Reifenwechsel nach eigenen Stichtagen, Profiltiefe, nächste Rate von Versicherung und Kfz-Steuer, Garantien, Dokumente, offene Eintragungen und eigene Aufgaben. Je Art lassen sich Vorwarnzeit und An/Aus einstellen; einzelne Fristen kann man ausblenden, bis sie sich ändern.

**Systemhinweise** erscheinen nur, während die App geöffnet ist oder in den Vordergrund kommt. Bei geschlossener App kommt nichts an; Push gibt es nicht, weil dafür ein Server die Fristen kennen müsste. Auf iPhone und iPad sind Hinweise ab iOS 16.4 für Web-Apps auf dem Home-Bildschirm vorgesehen ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)). Der Text ist standardmäßig neutral.

**Kalenderdatei (.ics):** ganztägige Termine mit Erinnerung, wahlweise mit neutralen Titeln. Kennzeichen, FIN und Rechnungsnummern werden entfernt; was du selbst in Aufgabentitel schreibst, steht darin. Änderungen werden nicht nachgetragen, und ob ein erneuter Import Termine ersetzt oder verdoppelt, hängt vom Kalender ab.

## Notausgang: Service Worker zurücknehmen

Falls eine veröffentlichte Version wegen des Offline-Speichers hängt: in [vite.config.ts](vite.config.ts) `SERVICE_WORKER = false` setzen und veröffentlichen. Dann liefert der Build als `sw.js` die Datei [scripts/sw-notausgang.js](scripts/sw-notausgang.js) und meldet nichts mehr an. Beim nächsten Aufruf mit Verbindung meldet sich der alte Service Worker ab und leert die Caches dieser App. **IndexedDB, also deine Daten, bleibt unberührt.** `sw.js` nie einfach löschen: Bereits installierte Versionen blieben sonst aktiv.

## Phase 3 – Weitere Erweiterungen (geplant)

Wertentwicklung und ein Verkaufsbericht. Einzelheiten stehen in [docs/PLAN.md](docs/PLAN.md).

## Daten und Datenschutz

- Ruhezeit, ausgeblendete und schon gemeldete Fristen sowie die Erlaubnis für Hinweise liegen je Gerät in `localStorage`, nicht im Backup.
- Alle Daten liegen in IndexedDB in diesem Browser. Ohne Verbindung verlassen sie das Gerät nicht, und es werden keine fremden Server angefragt.
- Wer Google Drive verbindet, überträgt Einträge, Fahrzeugdaten (einschließlich Kennzeichen und FIN) und Dokumente direkt aus dem Browser in den eigenen Drive. Es gibt keinen eigenen Server; der Betreiber der Seite hat keinen Zugriff. Das Zugriffstoken bleibt im Arbeitsspeicher.
- Abgleichdatei und JSON-Backup sind unverschlüsselt.
- „Trennen“ entzieht die Freigabe und lässt die Dateien im Drive; „Cloud-Dateien löschen“ entfernt sie. Endgültig gelöschte Dokumente bleiben sonst als Inhalt im Drive. Einzelheiten zeigt die App auf der Seite „Datenschutz“.
- Dateiinhalte liegen getrennt von ihren Angaben, sind aber im JSON-Backup enthalten. Viele große Dateien machen das Backup entsprechend groß. Das ZIP enthält nur die Dateien und ersetzt kein Backup.
- Fehlt zu einem Dokument der Inhalt, meldet das die App beim Sichern.
- Regelmäßig unter *Einstellungen* ein JSON-Backup speichern.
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
| `src/lib/sync` | Abgleich: reine Logik, Ablauf, Dienst und Anbieter |
| `src/data` | Neutrale Startwerte |

Entscheidungen:

- **HashRouter**, damit Neuladen auf Unterseiten bei GitHub Pages funktioniert.
- **Schreibzugriffe nur über `lib/repo.ts`**. Datensätze haben UUID, Zeitstempel und Löschmarkierung. Der Abgleich erkennt Änderungen durch Vergleich mit dem zuletzt abgeglichenen Stand und führt Versionen je Gerät.
- **Service Worker** ohne Paket: `scripts/sw.js` als Vorlage, Dateiliste und Version setzt der Build ein. Jede Version wird nur als Ganzes gewechselt. Bei einer neuen Datenbankversion `SCHEMA_VERSION` in `lib/db.ts` mitziehen.
- **PDF** entsteht über die Druckansicht des Browsers.
