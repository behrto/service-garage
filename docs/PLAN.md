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

## 3.3 Offline-App und Erinnerungen

**Service Worker:** ohne Paket. Ein kleiner eigener Build-Schritt in `vite.config.ts` erzeugt `sw.js` mit Dateiliste und Versionskennung. Anmeldung nur im Produktions-Build, mit `updateViaCache: 'none'`.
- Jede Version liegt vollständig in einem eigenen Cache (`index.html`, JS, CSS, Icons, Manifest) und wird nur als Ganzes gewechselt. Navigation kommt aus dem Cache der aktiven Version, nicht zuerst aus dem Netz: Sonst liefe offline alter Code gegen eine bereits umgestellte Datenbank. (Ersetzt die frühere Festlegung „zuerst aus dem Netz“.)
- Schlägt beim Installieren eine Datei fehl, bleibt die alte Version vollständig aktiv. Der vorige Cache bleibt eine Generation lang, damit offene Tabs ihre Programmteile noch finden.
- Texterkennung (13 MB) wird nicht vorab geladen, sondern erst nach der ersten Nutzung behalten.
- Nur GET auf eigene Dateien im eigenen Pfad. Anfragen an Google und alles andere gehen unberührt durch und werden nie gespeichert.
- Neue Version: Hinweis mit „Jetzt aktualisieren“, erst danach `skipWaiting` und genau ein Neuladen. Kein Neuladen bei der ersten Installation und nicht, solange irgendwo ein Formular offen ist (`EDITING_LOCK`). Sind alle Tabs geschlossen, darf der Browser die neue Version beim nächsten Start selbst aktivieren.
- Nach Updates suchen: beim Start, bei Rückkehr in den Vordergrund (höchstens stündlich) und per Knopf in den Einstellungen.
- Bloßes Neuladen bringt keine neue Version mehr. Alle Stellen, die das bisher raten, lösen stattdessen die Aktualisierung aus: `staleApp.ts`, Abgleichstatus `update` / `NewerFormat`, Fehlerseite beim Öffnen der Datenbank (auch `VersionError`).
- Notausgang dokumentieren: ein `sw.js`, das sich abmeldet und die Caches leert (nie IndexedDB).

**Installation:** Hinweise für iOS (Teilen → „Zum Home-Bildschirm“) und Android (`beforeinstallprompt`), ausgeblendet in der installierten App. Auf iOS hat die installierte App einen eigenen Speicher: vorher Backup oder Abgleich, sonst wirkt sie leer. Aussagen an offiziellen Quellen prüfen.

**Erinnerungen:** reine Berechnung in `lib/calc/reminders.ts` über alle aktiven Fahrzeuge, mit Tests.
- Arten: Ölwechsel, Inspektion, Wartungsaufgaben, HU/AU, Reifenwechsel, Profiltiefe, Versicherung, Kfz-Steuer, Garantieablauf, Dokumentenablauf, Eintragungen, eigene Aufgaben. Vorhandene Berechnungen nutzen (`evaluateTask`, `fixed`, `treadLimit`, `documents`, `modifications`), nichts doppelt rechnen; jede Frist erscheint genau einmal.
- Reifenwechsel nur, wenn es Sommer- und Winterradsatz gibt und der andere montiert ist; Stichtage sind eigene Einstellungen, keine gesetzliche Aussage. Eintragungen haben kein Datum und stehen als „offen“.
- Je Art: an/aus, Vorwarnung in Tagen (1, 3, 7, 14, 30, 60, 90, eigener Wert) und, wo sinnvoll, in km (100, 500, 1.000, 2.000, eigener Wert). Ohne Angabe gelten `soonDays` und `soonKm`. Gespeichert als optionales Feld in den Einstellungen (Backup, Import, Abgleich, Validierung).
- Einzeln ausblenden, bis sich die Frist ändert. Das sowie Ruhezeiten, „schon gezeigt“ und die Zustimmung gelten je Gerät und liegen in `localStorage`; „Alle Daten löschen“ entfernt sie mit.
- Seite „Erinnerungen“ (lazy, unter „Mehr“) mit Liste und Einstellungen, optionale Dashboard-Kachel.

**Systemhinweise:** nur nach Klick auf „Hinweise erlauben“. Sie erscheinen ausschließlich, während die App geöffnet ist oder in den Vordergrund kommt, und werden genau so beschrieben. Je Frist und Stufe (bald, überfällig) einmal, auch bei mehreren Tabs; mehrere zusammengefasst; Ruhezeit in Ortszeit, auch über Mitternacht; Testhinweis; standardmäßig neutraler Text ohne Fahrzeug und Titel.

**Push bei geschlossener App entfällt:** Das bräuchte einen Server mit Fristen und Geräteadressen der Nutzer und widerspricht der Festlegung in 3.1. Ersatz ist der Kalenderexport, denn der Kalender erinnert auch bei geschlossener App.

**Kalenderdatei (`.ics`):** ganztägige Termine (`VALUE=DATE`, damit unabhängig von Zeitzone und Sommerzeit), feste `UID` je Frist, `VALARM` nach der Vorwarnzeit, CRLF, Zeilenumbruch nach 75 Oktetten, maskierte Texte. Auswahl der Termine vor dem Export, neutrale Titel wählbar, nie Kennzeichen, FIN oder Vertragsnummern. Aus Kilometern geschätzte Termine nur auf Wunsch und als „geschätzt“ gekennzeichnet. Ob ein erneuter Import vorhandene Termine ersetzt, hängt vom Kalender ab; das so sagen.

## 3.4 Fahrzeugwert

**Daten:** Tabelle `valuations` (Dexie-Version 6, Index `id, vehicleId`, `SCHEMA_VERSION` mitziehen), Typ `Valuation`: `date`, `km`, `market` (geschätzter Marktwert), `dealer` (Händlerankauf), `private` (Privatverkauf), `source`, `notes`. Mindestens einer der drei Beträge, alle ≥ 0.
Am Fahrzeug optional: `listPrice` sowie flach `valueBest`, `valueReal`, `valueWorst` (jährliche Änderung in %) und `valueYears`. Flach, damit der Abgleich feldweise zusammenführen kann. Kaufdatum, Kaufpreis und Kilometerstand bei Übernahme gibt es schon und werden nicht doppelt geführt.
`FORMAT` des Abgleichs bleibt 1: Ältere Stände halten bei einer unbekannten Tabelle bereits an (`NewerFormat`) und schreiben nichts.

**Werte:** nur eigene Eingaben, keine Marktpreise und keine voreingestellten Prozentsätze. Die Wertkurve nutzt ausschließlich `market`; Händler- und Privatpreis stehen als eigene Angaben daneben und werden nie vermischt. Bewertungen in der Zukunft oder vor dem Kauf zählen nicht. Beim verkauften Fahrzeug ist der Verkaufspreis der Endwert.

**Rechnung** (`lib/calc/value.ts`), immer für denselben Zeitraum vom Kauf bis zur letzten Bewertung (nicht bis heute):
- Wertverlust = Kaufpreis − Wert. Ein negatives Ergebnis heißt „Wertzuwachs“. Der Listenpreis ist nur ein Vergleich, nie die Basis.
- Je Monat ab 30 Tagen, je Jahr und durchschnittliche jährliche Entwicklung in % ab 365 Tagen, je Kilometer ab 100 km. Darunter keine Zahl, sondern der Grund.
- Wirtschaftliche Kosten = laufende Ausgaben im Zeitraum (`collectCosts`) + Wertverlust. Der Kaufpreis geht nicht zusätzlich ein.
- Zahlungen = Kaufpreis + laufende Ausgaben − Verkaufspreis, getrennt gezeigt und nie mit dem Wertverlust addiert.
- Finanzierungsraten kennt die App nicht; Hinweis, dass als Ausgabe erfasste Tilgung doppelt zählen würde (Zinsen nicht).
- Ausgaben ohne Datum oder fehlende Beträge: Ergebnis als „mindestens“ kennzeichnen. Fehlt Kaufpreis oder Bewertung, sagt die Seite, was fehlt.

**Szenarien:** optimistisch, realistisch, pessimistisch mit eigenem Prozentsatz und 1–10 Jahren: Wert × (1 + p)^Jahre ab der letzten Bewertung. Die bisherige eigene Entwicklung wird nur als Vorschlag auf Knopfdruck übernommen. Immer als Annahme beschriftet, gestrichelt dargestellt.

**Oberfläche:** Seite „Fahrzeugwert“ (`#/wert`, lazy, bei „Kosten“). Diagramme: Wert im Zeitverlauf samt Szenarien, kumulierter Wertverlust, Wertverlust gegen Laufleistung, Betriebskosten gegen Wertverlust, monatliche Gesamtkosten (Wertverlust zwischen zwei Bewertungen gleichmäßig nach Tagen verteilt und so beschriftet). Ein Diagramm erscheint erst, wenn genug Punkte da sind.
Optionale Kacheln, nur bei vorhandener Bewertung: Fahrzeugwert, Wertverlust, Gesamtkosten inklusive Wertverlust, effektive Kosten pro Kilometer.
Zu berücksichtigen: Backup, Import, automatische Sicherung, Abgleich samt Konfliktanzeige, CSV/Excel, Löschen und Umbenennen von Fahrzeugen, Trennung mehrerer Fahrzeuge.

Abweichungen bei der Umsetzung:
- Die Backup-Prüfung verlangt nicht „mindestens einen Betrag“ (nur `save()`): Nach dem Zusammenführen zweier Geräte darf kein Datensatz das ganze Backup unlesbar machen.
- Die Druckansicht enthält weder Bewertungen noch Annahmen oder Listenpreis, weil sie an Kaufinteressenten gehen kann (Auswahl folgt in 3.5).
- Die Umstellung auf Dexie-Version 4 nutzt jetzt eine feste Tabellenliste; mit `OWNED_TABLES` wäre sie an der neuen Tabelle gescheitert.
- Das Diagramm der monatlichen Kosten zeigt höchstens die letzten 24 Monate.

## 3.5 Verkaufsbericht

- Ausbau von `Report.tsx` und der Druckansicht, kein PDF-Paket. Auswahl der Inhalte über eine Erlaubnisliste: Neue Felder sind ausgeblendet, bis sie freigegeben werden.
- FIN und Kennzeichen gekürzt, Kosten, Notizen und Originaldokumente standardmäßig aus.
