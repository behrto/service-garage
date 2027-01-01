# Änderungen

## Phase 3.4 – Fahrzeugwert und Wertentwicklung

- Neue Seite „Fahrzeugwert“ mit eigenen Bewertungen (Marktwert, Händlerankauf, Privatverkauf). Die App kennt keine Marktpreise und gibt keine Prozentsätze vor.
- Wertverlust oder Wertzuwachs je Monat, Jahr und Kilometer, wirtschaftliche Kosten und Zahlungen getrennt, fünf Diagramme und drei Szenarien als gekennzeichnete Annahmen.
- Neue optionale Angaben am Fahrzeug: Listenpreis und die Annahmen der Szenarien. Vier optionale Dashboard-Kacheln.
- Backup, Abgleich samt Konfliktanzeige, CSV und Excel enthalten die neuen Angaben. Die Druckansicht lässt Bewertungen, Annahmen und Listenpreis weg.
- Datenmodell: Datenbank-Version 6 mit der Tabelle `valuations`. Backup bleibt Version 1, Abgleichformat bleibt 1. Ältere App-Stände halten den Abgleich an, sobald er Bewertungen enthält. Ein neues Backup nicht in einen älteren Stand einspielen: Dort gehen die Bewertungen verloren.

## Phase 3.3 – Offline-App, Erinnerungen und Kalenderexport

- Die App startet nach dem ersten Laden auch offline. Neue Versionen werden erst nach „Jetzt aktualisieren“ übernommen; bloßes Neuladen genügt nicht mehr. Offene Formulare verhindern die Aktualisierung.
- Hinweise zur Installation auf iPhone, iPad und Android.
- Neue Seite „Erinnerungen“ für alle aktiven Fahrzeuge, mit Vorwarnzeit je Art, Stichtagen für den Reifenwechsel, Ausblenden und optionaler Dashboard-Kachel.
- Systemhinweise auf Wunsch, nur solange die App geöffnet ist oder in den Vordergrund kommt; je Frist und Stufe einmal, mit Ruhezeit. Keine Push-Nachrichten.
- Kalenderdatei (`.ics`) mit ganztägigen Terminen.
- Schutz: Die App startet nicht mehr auf einer Datenbank, die eine neuere Version angelegt hat.
- Datenmodell: keine neue Datenbankversion. Neues optionales Einstellungsfeld `reminders`; Backup bleibt Version 1, Abgleichformat bleibt 1. Ältere Stände behalten das Feld.

## Phase 3.1 – Synchronisierung über den eigenen Cloud-Speicher

- Neuer Abschnitt „Geräte abgleichen“ in den Einstellungen. Es gibt keinen eigenen Server; die lokale Nutzung ohne Konto bleibt unverändert.
- Google Drive: automatischer Abgleich nach Änderungen, beim Zurückkehren in die App und beim Wiederherstellen der Verbindung, solange die Anmeldung gilt (etwa eine Stunde, nach einem Neuladen erneut antippen). Nur der Scope `drive.file`. Sichtbar nur, wenn die App mit `VITE_GOOGLE_CLIENT_ID` gebaut wurde ([Einrichtung](docs/GOOGLE_DRIVE.md)).
- Abgleichdatei für iCloud und andere Speicher: von Hand sichern oder teilen, auf dem anderen Gerät laden. Laden führt zusammen.
- Gleichzeitige Änderungen an verschiedenen Feldern werden zusammengeführt. Sonst bleiben beide Fassungen erhalten und werden nebeneinander zur Entscheidung gezeigt, auch Löschen gegen Ändern.
- Vor dem ersten Verbinden mit vorhandenen Daten, nach einem Backup-Import, bei ungewöhnlich vielen fehlenden Datensätzen und bevor viele Einträge entfernt werden, fragt die App, wie abgeglichen werden soll. Zwei verschiedene Autos unter derselben ID lassen sich getrennt behalten.
- Neue Seite „Datenschutz“.
- Datenmodell: Datenbank-Version 5 mit drei lokalen Tabellen für den Abgleich. Vorhandene Daten bleiben unberührt; die Tabellen gehören nicht ins Backup. Nach der Aktualisierung alte, noch offene Tabs neu laden.

## Phase 3.2 – Mehrere Fahrzeuge

- Neue Seite „Garage“ mit Karten je Fahrzeug: Bild, Kilometerstand, Kosten dieses Jahr und gesamt, nächste Wartung und HU, offene Aufgaben. Wahlweise Gesamtkosten aller Fahrzeuge.
- Fahrzeuge hinzufügen, wechseln, als Standard festlegen, archivieren, reaktivieren, als verkauft markieren und endgültig löschen. Die Auswahl in der Navigation erscheint ab zwei Fahrzeugen.
- Jedes Fahrzeug hat eigene Einträge, Standardaufgaben, HU-Erinnerung und Dokumente. Ein Wechsel schließt offene Dialoge; er gilt nur im jeweiligen Tab.
- Neue optionale Angaben: Bezeichnung, Kennzeichen, FIN, Kaufdatum und -preis, Verkaufsdaten, Fahrzeugbild. Kauf- und Verkaufspreis zählen nicht zu den laufenden Kosten. Bei verkauften Fahrzeugen zählen Zahlungspläne nur bis zum Verkaufsdatum.
- Kennzeichen und FIN erscheinen weder im Dashboard noch in der Garage und in CSV, Excel und Druckansicht nur nach ausdrücklicher Auswahl.
- CSV, Excel, Druckansicht und Dokumente-ZIP enthalten das gewählte Fahrzeug; bei mehreren steht sein Name im Dateinamen. Das JSON-Backup enthält alle.
- Datenmodell: Datenbank-Version 4 mit `vehicleId`. Vorhandene Daten gehören dem ersten Fahrzeug, IDs und Verknüpfungen bleiben gleich. Standardaufgaben werden über `key` erkannt.
- Das JSON-Backup bleibt Version 1, alte Backups lassen sich weiter einlesen. Backups mit mehreren Fahrzeugen nicht in ältere App-Stände einspielen: Dort werden die Daten vermischt. Nach der Aktualisierung alte, noch offene Tabs neu laden.

## Phase 2.6 – Zentrale Dokumentenverwaltung

- Neue Seite „Dokumente“ mit Kategorien, Angaben wie Aussteller, Gültigkeit und Rechnungsnummer, Suche, Filtern, Sortierung und Vorschau für PDF und Bilder.
- Upload mehrerer Dateien (PDF, JPG, PNG, HEIC), Ziehen und Ablegen, Foto aufnehmen auf Mobilgeräten. Mehrere Bilder wahlweise als ein PDF oder einzeln. Geprüft wird die Dateisignatur.
- Ein Dokument lässt sich mit mehreren Einträgen verknüpfen. Anhänge gibt es jetzt auch bei Ausgaben, Tankbuch, Radsätzen, Bremsen und Pflege.
- **Geändertes Löschverhalten:** Wird ein Eintrag gelöscht oder eine Datei dort entfernt, bleibt die Datei unter „Dokumente“ erhalten. Endgültig gelöscht wird nur ausdrücklich und mit Rückfrage.
- „Angaben auslesen“ mit der lokalen Texterkennung und Prüfdialog, jetzt auch mit Rechnungsnummer.
- Speicheranzeige, Aufräumen, Wiederherstellen unvollständiger Einträge, ZIP-Export und Tabelle „Dokumente“ in CSV, Excel und Druckansicht.
- Datenmodell: Datenbank-Version 3. Inhalte liegen in der neuen Tabelle `files`, die Liste lädt nur Angaben. Die Umstellung geschieht beim ersten Start in einer Transaktion; schlägt sie fehl, bleibt der alte Stand erhalten und lässt sich sichern.
- Das JSON-Backup bleibt Version 1, alte Backups lassen sich weiter einlesen. Neue Backups sollten nicht in ältere App-Stände eingespielt werden, weil dort Verknüpfungen verloren gehen. Nach der Aktualisierung alte, noch offene Tabs neu laden.

## Phase 2.5 – Umbauten und Zubehör

- Neue Seite „Umbauten & Zubehör“ mit Kategorien, Status, Suche, Filtern, Sortierung, Umbauhistorie und Kennzahlen.
- Detailansicht mit getrenntem Kaufpreis, Einbaukosten und weiteren Kosten, Angaben zur Zulassung (ohne rechtliche Bewertung), Fotos mit Vorher/Nachher-Vergleich und Dokumenten.
- Geplante und bestellte Teile zählen nur als geplante Investition. Verkaufserlöse und Erstattungen werden abgezogen. Verknüpfte Ausgaben oder Wartungen ersetzen Kaufpreis und Einbaukosten, damit nichts doppelt zählt.
- Automatische Aufgaben für Eintragung, Garantie, Einbau und Nachkontrolle. Bearbeitete Aufgaben bleiben unverändert, gelöschte kommen nicht wieder.
- Optionale Dashboard-Kachel, Anzeige in „Letzte Aktivitäten“, eigene Tabelle in CSV, Excel und Druckansicht, neue Kostenkategorie „Umbauten“.
- Datenmodell: Datenbank-Version 2 mit neuer Tabelle, bestehende Daten bleiben unverändert. Alte Backups lassen sich weiter einlesen. Neue Backups mit Umbauten sollten nicht in ältere App-Stände eingespielt werden.

## Phase 2.4 – Laufleistung je Radsatz

- Laufleistung aus allen Montagezeiträumen, mit Demontage ohne Folgesatz, Vorlaufleistung und Abgang (verkauft oder entsorgt).
- Fehlende oder widersprüchliche Kilometerstände werden angezeigt und nicht mehr als 0 km gerechnet. Neue Wechsel werden gegen ihre Nachbarn geprüft.
- Profil je Reifen wahlweise innen, Mitte und außen. Verschleiß je 1.000 km und geschätzte Restlaufleistung ab 1.000 km Strecke und 0,5 mm Abnutzung.
- Gesetzliche Grenze (1,6 mm, § 36 Abs. 3 StVZO) und persönliche Warnschwellen sind getrennt.
- Auswertung mit Diagrammen, ausblendbare Dashboard-Kachel für den montierten Radsatz.
- Kaufpreis zählt nur auf Wunsch zu den Gesamtkosten, damit bereits erfasste Käufe nicht doppelt zählen.
- Datenmodell: nur optionale Felder, keine Migration nötig. Alte Backups lassen sich weiter einlesen.
- Einschränkung: Neue Reifen auf vorhandenen Felgen am besten als neuen Radsatz anlegen, sonst laufen Kilometer und Kosten zusammen.

## Phase 2.3 – HU-Erinnerung

- Dashboard und Aufgaben zeigen die Frist laut Prüfplakette mit einstellbarer Vorwarnzeit.
- Nach bestandener HU lässt sich der nächste Termin direkt übernehmen oder ändern.

## Phase 2.2 – Versicherung und Kfz-Steuer

- Zahlungspläne mit Startdatum, Rhythmus und optionalem Enddatum ergänzt.
- Fällige Raten in Gesamtkosten, Zeitverlauf, Kategorien und Kosten pro Kilometer berücksichtigt.
- Separate Fixkosten-Tabelle für CSV und Excel ergänzt.

## Phase 2.1 – Tankbuch

- Kraftstoffausgaben um Tankfüllung, Kraftstoffart und Tankstelle erweitert.
- Verbrauch und Kosten je 100 km aus vollständigen Tankintervallen berechnet.
- Bestehende Ausgaben bleiben in Backups, Exporten und Kostenübersicht verfügbar.

## Phase 1

Automatische Sicherungen, Einzelaufgaben, Kilometerprognose und Startbildschirm-Symbol ergänzt.
