# Google Drive einrichten

Einmalig vom Betreiber der Seite. Wer die App nutzt, braucht davon nichts: Er meldet sich nur mit dem eigenen Google-Konto an. Ohne diese Einrichtung funktioniert alles wie bisher, auch der Abgleich über die Abgleichdatei.

Stand der Angaben: Januar 2027. Menünamen in der Google Cloud Console ändern sich gelegentlich.

## 1. Projekt und API

1. Die [Google Cloud Console](https://console.cloud.google.com/) öffnen und ein neues Projekt anlegen, zum Beispiel „Service Garage“.
2. In diesem Projekt die **Google Drive API** aktivieren (APIs & Dienste → Bibliothek).

## 2. Zustimmungsbildschirm (Google Auth Platform)

1. **Menü → Google Auth Platform → Branding → Get started**.
2. App-Name „Service Garage“ und eine Support-E-Mail-Adresse angeben.
3. Zielgruppe (**Audience**): **External**. „Internal“ gilt nur innerhalb einer Organisation, „Personal“ nur für das eigene Konto und lässt sich später nicht ändern.
4. Kontaktadresse für Mitteilungen von Google angeben, die Richtlinie akzeptieren und anlegen.
5. Unter **Data Access** ausschließlich den Scope `https://www.googleapis.com/auth/drive.file` hinzufügen. Keinen weiteren.

## 3. Client anlegen

1. **Google Auth Platform → Clients → Create client**, Typ **Web application** („Webanwendung“).
2. Unter **Authorized JavaScript origins** eintragen (nur Schema, Host und Port, ohne Pfad):
   - `https://behrto.github.io`
   - `http://localhost` und `http://localhost:5173` (für die Entwicklung)
3. Keine Weiterleitungs-URIs: Die App nutzt das Anmeldefenster.
4. Die **Client-ID** kopieren (endet auf `.apps.googleusercontent.com`). Ein mitgeliefertes Client-Secret wird nicht gebraucht und gehört nirgends hin.

## 4. Veröffentlichen

Unter **Audience** auf **Publish app** klicken, sodass der Status **In production** lautet. Im Status „Testing“ können sich nur bis zu 100 eingetragene Testnutzer anmelden, und ihre Zustimmung läuft nach sieben Tagen ab.

`drive.file` gilt als nicht sensibler Scope. Eine Überprüfung der App ist dafür nicht vorgeschrieben, und die Grenze von 100 neuen Nutzern betrifft nur nicht freigegebene sensible oder eingeschränkte Scopes. Ohne Markenprüfung („brand verification“) zeigt der Anmeldebildschirm allerdings weder App-Namen noch Logo.

## 5. Client-ID an den Build geben

Im GitHub-Repository: **Settings → Secrets and variables → Actions → Variables → New repository variable**

- Name: `VITE_GOOGLE_CLIENT_ID`
- Wert: die Client-ID

Danach unter **Actions** den Workflow „Deploy to GitHub Pages“ neu starten. Die Client-ID ist nicht geheim (sie steht in der ausgelieferten Seite), soll aber nicht im Repository eingecheckt werden.

Lokal: eine Datei `.env.local` (wird nicht eingecheckt) mit `VITE_GOOGLE_CLIENT_ID=…` anlegen und `npm run dev` starten.

## 6. Prüfen

1. Seite öffnen, **Einstellungen → Geräte abgleichen → Mit Google Drive verbinden**.
2. Im eigenen Drive erscheint der Ordner „Service Garage“ mit einer Datei `geraet-….json` und, bei Dokumenten, dem Unterordner `dateien`.
3. Auf einem zweiten Gerät ebenso verbinden.

## Optional: Markenprüfung

Nur nötig, wenn Name und Logo im Anmeldebildschirm erscheinen sollen. Google verlangt dafür eine Startseite, die die App beschreibt und auf die Datenschutzerklärung verlinkt, beides auf einer Domain, deren Besitz in der Search Console bestätigt ist. Die Datenschutzerklärung der App liegt unter `…/service-garage/#/datenschutz`.

**Nicht belegt:** ob Google eine `github.io`-Adresse und eine Adresse mit `#` dafür akzeptiert. Außerdem fehlen in der Datenschutzerklärung Name und Kontaktadresse des Betreibers; diese vorher in `src/pages/Privacy.tsx` ergänzen.

## Hinweise

- „Trennen“ widerruft die Freigabe für die App insgesamt. Andere Geräte müssen sich danach neu anmelden.
- Die Zugriffstoken sind kurzlebig (üblicherweise eine Stunde) und lassen sich im Browser nur nach einem Klick erneuern.
- **Nicht geprüft:** Der Abgleich wurde nur gegen eine Nachbildung von Google Drive getestet, noch nicht mit einem echten Konto.

## Quellen

- Zielgruppe und Veröffentlichungsstatus: <https://support.google.com/cloud/answer/15549945>
- Überprüfung von Apps: <https://support.google.com/cloud/answer/13463073>
- Markenprüfung: <https://support.google.com/cloud/answer/13464321>
- Zustimmungsbildschirm: <https://support.google.com/cloud/answer/15544987>
- Token-Modell: <https://developers.google.com/identity/oauth2/web/guides/use-token-model>
- Client-ID und JavaScript-Quellen: <https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid>
- Drive-Scopes: <https://developers.google.com/workspace/drive/api/guides/api-specific-auth>
