# Änderungen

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
