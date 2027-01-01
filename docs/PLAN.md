# Umsetzungsplan ab Phase 2.5

Verbindliche Entscheidungen für die Umsetzung. Abweichungen hier begründen.

## Reihenfolge

2.5 → 2.6 → **3.2 → 3.1** → 3.3 → 3.4 → 3.5.
Mehrere Fahrzeuge (3.2) kommen vor der Synchronisierung (3.1), damit das Serverschema von Anfang an `vehicleId` enthält und nicht gleich wieder umgebaut werden muss.

## Regeln für jede Phase

- Schreiben nur über `lib/repo.ts`, Rechnen nur in `lib/calc` (rein, mit Tests), Felder nur in `features/fields.ts`.
- Neue Tabellen: `db.version(n+1)` ergänzen, bestehende Versionen nie ändern. Zusätzlich anpassen: `TABLE_NAMES`, Backup-Schema, `useLoadData`, `sheets()`.
- Neue Felder sind optional. Backup-Format bleibt `version: 1`, solange alte Dateien ohne Umrechnung lesbar sind.
- Fehlende Werte nie als 0 behandeln. Unsichere Summen kennzeichnen.
- Optionale Kacheln über `OPTIONAL_TILES` und `visibleTiles` in `lib/tileOrder.ts`.
- Neue Seiten und Diagramme per `lazy()` laden. Prüfen bei 375, 390, 430, 768 und 1440 px.

## 2.5 Umbauten und Zubehör

**Daten:** Tabelle `modifications` (Dexie-Version 2, Index `id`), Typ `Modification`.
Felder: `title`, `category`, `status`, `maker`, `model`, `partNumber`, `purchaseDate`, `installDate`, `km`, `price`, `installCost`, `otherCost`, `vendor`, `link`, `place`, `workshop`, `warrantyEnd`, `notes`, `soldDate`, `soldPrice`, `refundDate`, `refund`, `linkedIds: string[]`, `noAutoTasks`, `checkDate` (Nachkontrolle), `plannedDate`.
Zulassung: je Angabe `'Ja' | 'Nein' | 'Unbekannt'`, ohne Angabe gilt „Unbekannt“; dazu `registeredDate`. Die Oberfläche macht keine Aussage zur Zulässigkeit.
Produktlink nur mit `http:` oder `https:` speichern und anzeigen (`rel="noopener noreferrer"`).

**Kosten** (`collectCosts`):
- „Geplant“ und „Bestellt“ zählen nicht, sie erscheinen nur als geplante Investition.
- Alle anderen Status: `price` zum Kaufdatum, `installCost` und `otherCost` zum Einbaudatum (ersatzweise Kaufdatum), als getrennte Posten.
- „Verkauft“: `soldPrice` negativ zum Verkaufsdatum. „Retourniert“: `refund` negativ; die Erstattung ist dann Pflichtfeld.
- Kostenkategorie „Zubehör“ für die Kategorie Zubehör, sonst die neue Kategorie „Umbauten“.
- `linkedIds` verweist auf vorhandene Ausgaben oder Wartungen. Existiert mindestens ein verknüpfter Datensatz, zählen dessen Kosten und nicht die eigenen Kauf- und Einbaukosten. Erlöse zählen weiter.

**Aufgaben:** echte Einträge in `tasks` (`once: true`) mit fester ID `mod-<id>-<art>` und `sourceId`. Arten: Eintragung, Garantie, Einbau, Nachkontrolle. Beim Speichern in derselben Transaktion anlegen. Vom Nutzer gelöschte Aufgaben nicht neu anlegen, bearbeitete nicht überschreiben (`autoTitle`/`autoDate` merken und vergleichen). Entfällt der Anlass, unbearbeitete Aufgabe entfernen. `noAutoTasks` schaltet alles ab. Löschen des Umbaus entfernt seine unbearbeiteten Aufgaben.

**Anhänge:** `Attachments` aus `Maintenance.tsx` nach `components/Attachments.tsx` ziehen und für Umbauten nutzen (`entryId`). Fotos für die Galerie als verkleinertes JPEG (längste Seite 1600 px) mit `kind: 'photo'` und `stage: 'Vorher' | 'Nachher' | undefined` ablegen, HEIC über die vorhandene Umwandlung. `remove()` löscht Anhänge bei Wartung und Umbauten.

**Oberfläche:** Route `/umbauten`, in der Navigation nach Fahrzeugpflege. Kopf mit Gesamtausgaben, geplanten Investitionen, verbauten Änderungen, offenen Eintragungen, auslaufenden Garantien (Vorwarnzeit aus den Einstellungen, mindestens 30 Tage). Suche, Kategorie, Status und Sortierung in einer Zeile, mobil umbrechend. Karten aufklappbar; Umbauhistorie als zweiter Reiter nach Datum. Das lange Formular in Abschnitte gliedern (`Field.section`).

## 2.6 Zentrale Dokumente

- `attachments` wird zur Dokumentenliste (Metadaten und `links: { table, id }[]`), der Inhalt wandert in die neue Tabelle `files` (`id`, `dataUrl`). So lädt die Liste keine ganzen Dateien.
- Dexie-Upgrade: `entryId` → `links`, `dataUrl` → `files`, IDs bleiben gleich. Im JSON-Backup steht `dataUrl` weiter am Anhang; der Import versteht `entryId` und `links`.
- Datensatz löschen entfernt nur die Verknüpfung. Die Datei verschwindet nur beim ausdrücklichen Löschen des Dokuments. Dokumente ohne Verknüpfung bleiben sichtbar.
- ZIP ohne neue Abhängigkeit (unkomprimiert, CRC32). Speicheranzeige über `navigator.storage.estimate()`.
- OCR und Prüfdialog aus `lib/invoice` wiederverwenden, um die Rechnungsnummer erweitern.

## 3.2 Mehrere Fahrzeuge

- Jede fahrzeugbezogene Tabelle erhält `vehicleId` mit Index. Das vorhandene Fahrzeug behält die ID `vehicle`, alle Datensätze werden ihm zugeordnet.
- Feste IDs (`vehicle`, `t-oil-change`, `t-hu` …) gelten nur noch fürs erste Fahrzeug. Neue bekommen `<fahrzeugId>:<schlüssel>`; erkannt wird über ein Feld `key`, nicht über die ID.
- `useLoadData` filtert zentral nach dem aktiven Fahrzeug, `save()` setzt `vehicleId` zentral. Ein Test prüft beides für alle Tabellen.
- Löschen eines Fahrzeugs ist endgültig, verlangt die Eingabe des Namens und bietet vorher ein Backup an.

## 3.1 Synchronisierung über den eigenen Cloud-Speicher

Kein zentrales Backend: Die App soll auch von Familie und Freunden genutzt werden, deren Daten nicht beim Betreiber liegen sollen.

**Wege:** Google Drive automatisch (Scope `drive.file`, sichtbarer Ordner „Service Garage“). iCloud und jeder andere Speicher von Hand: Abgleichdatei teilen oder sichern, auf dem anderen Gerät öffnen und zusammenführen. Beide nutzen dieselbe Logik.

**Ablage ohne Schreibkonflikte:** Jedes Gerät schreibt nur seine eigene Datei `geraet-<id>.json` mit allen Datensätzen (ohne Dateiinhalte) und liest die der anderen. So kann kein Gerät die Datei eines anderen überschreiben. Dokumentinhalte liegen einmalig und unveränderlich als `dateien/<id>`. Die Abgleichdatei für iCloud enthält dasselbe plus Inhalte.

**Versionen:** Je Datensatz ein Versionsvektor `{ geräteId: zähler }` in einer eigenen lokalen Tabelle, dazu der zuletzt abgeglichene Inhalt als Basis. Lokale Änderungen werden beim Abgleich durch Vergleich mit der Basis erkannt, nicht durch Eingriffe an jeder Schreibstelle.
- Eine Fassung ist neuer: übernehmen.
- Beide geändert, verschiedene Felder, gemeinsame Basis bekannt: feldweise zusammenführen.
- Sonst Konflikt: Beide Fassungen bleiben gespeichert, lokal gilt bis zur Entscheidung die eigene. Löschen gegen Ändern ist ebenfalls ein Konflikt.
- Endgültig Gelöschtes wird als Löschvermerk mit Version weitergegeben.

**Schutz vor Massenlöschung:** Nach dem Einspielen eines Backups, beim ersten Verbinden und wenn ungewöhnlich viele Datensätze fehlen, wird nicht automatisch abgeglichen. Der Nutzer wählt ausdrücklich zwischen Zusammenführen, Cloud übernehmen und diesem Gerät, mit Backup-Angebot. Unveränderte Standardwerte eines neuen Geräts verlieren immer ohne Konflikt.

**Gerätebezogen, nie abgeglichen:** Auswahl des Fahrzeugs, letztes Backup, Verbindungsdaten.

**Anmeldung:** Google Identity Services, erst nach Klick auf „Verbinden“ geladen. Zugriffstoken nur im Arbeitsspeicher. Nach Ablauf bleibt alles lokal nutzbar, ein Hinweis bietet die erneute Anmeldung an. Client-ID über `VITE_GOOGLE_CLIENT_ID` (Repository-Variable). Ohne sie ist nur der Weg über die Datei sichtbar.

## 3.3 Offline-App und Benachrichtigungen

- Eigener Service Worker ohne Plugin: Programmdateien im Cache, `index.html` zuerst aus dem Netz. Neue Version erst nach Bestätigung aktivieren.
- Erinnerungen in der App funktionieren ohne Konto. Push bei geschlossener App bräuchte einen Server und entfällt mit 3.1. Ersatz: Termine als Kalenderdatei (`.ics`) exportieren.

## 3.4 Fahrzeugwert

- Tabelle `valuations`, nur eigene Eingaben, keine automatischen Marktpreise.
- Wirtschaftliche Kosten = laufende Ausgaben + Wertverlust. Kaufpreis und Finanzierungsraten gehen nicht zusätzlich ein. Zahlungen und wirtschaftliche Kosten getrennt zeigen.

## 3.5 Verkaufsbericht

- Ausbau von `Report.tsx` und der Druckansicht, kein PDF-Paket. Auswahl der Inhalte über eine Erlaubnisliste: Neue Felder sind ausgeblendet, bis sie freigegeben werden.
- FIN und Kennzeichen gekürzt, Kosten, Notizen und Originaldokumente standardmäßig aus.
