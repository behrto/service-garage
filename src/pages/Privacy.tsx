import type { ReactNode } from 'react'
import { PageHeader } from '../components/ui'

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card space-y-2 text-sm">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  )
}

const Out = ({ href, children }: { href: string; children: ReactNode }) => <a className="break-words underline" href={href} target="_blank" rel="noopener noreferrer">{children}</a>

export default function Privacy() {
  return (
    <>
      <PageHeader title="Datenschutz" subtitle="Was Service Garage mit deinen Daten macht" />
      <div className="space-y-4">
        <Part title="Kurz gesagt">
          <p>Service Garage läuft vollständig in deinem Browser. Es gibt keinen eigenen Server, kein Benutzerkonto, keine Werbung und kein Tracking. Der Betreiber der Seite hat keinen Zugriff auf deine Fahrzeugdaten, Dokumente oder dein Google-Konto.</p>
        </Part>
        <Part title="Was auf deinem Gerät liegt">
          <p>Alle Einträge, Fahrzeugdaten (auch Kennzeichen und FIN, wenn du sie einträgst), Dokumente, Fotos und Einstellungen liegen im Speicher dieses Browsers. Die Texterkennung für Rechnungen läuft ebenfalls dort.</p>
          <p>Damit die App ohne Internet startet, speichert der Browser außerdem ihre Programmdateien. Erinnerungen werden nur auf deinem Gerät berechnet; es gibt keinen Server, der Fristen kennt oder Nachrichten verschickt. Ruhezeit, ausgeblendete Fristen und die Erlaubnis für Hinweise bleiben auf diesem Gerät. Eine Kalenderdatei entsteht nur auf deinen Klick; was dein Kalender damit macht, richtet sich nach dessen Anbieter.</p>
          <p>Beim Aufruf der Seite verarbeitet der Anbieter der Website (GitHub Pages) technisch bedingt Verbindungsdaten wie die IP-Adresse. Deine Fahrzeugdaten werden dabei nicht übertragen.</p>
        </Part>
        <Part title="Wenn du Google Drive verbindest">
          <p>Erst wenn du auf „Verbinden“ tippst, wird die Anmeldung von Google geladen. Dabei erhält Google die üblichen Verbindungsdaten und weiß, dass du dich für diese App anmeldest.</p>
          <p>Die App fragt nur die Berechtigung <code className="break-all">drive.file</code> an: Sie sieht und ändert ausschließlich Dateien, die sie selbst angelegt hat. Deine übrigen Dateien in Google Drive kann sie nicht lesen.</p>
          <p>Direkt von deinem Browser in deinen Ordner „Service Garage“ übertragen werden: alle Einträge und Fahrzeugdaten einschließlich Kennzeichen und FIN, deine Dokumente und Fotos, gemeinsame Einstellungen und der Name, den du dem Gerät gibst. Für die Daten in deinem Drive gelten die Bedingungen von Google.</p>
          <p>Die Daten werden nur verwendet, um deine Geräte abzugleichen. Sie werden nicht an den Betreiber oder Dritte weitergegeben. Die Nutzung von Informationen aus Google-APIs folgt der <Out href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</Out> einschließlich der Regeln zur eingeschränkten Nutzung.</p>
          <p>Der Zugriffsschlüssel von Google bleibt nur im Arbeitsspeicher. Er wird weder gespeichert noch in eine Sicherung geschrieben.</p>
        </Part>
        <Part title="Abgleichdatei und Backup">
          <p>Abgleichdatei und JSON-Backup enthalten deine Daten und Dokumente unverschlüsselt, auch Kennzeichen und FIN. Du entscheidest, wo du sie ablegst und wem du sie gibst.</p>
        </Part>
        <Part title="Trennen und Löschen">
          <p>„Trennen“ unter Einstellungen → Geräte abgleichen entzieht der App die Freigabe. Die Dateien bleiben in deinem Drive, die Daten auf deinen Geräten auch. Du kannst die Freigabe jederzeit in deinem <Out href="https://myaccount.google.com/permissions">Google-Konto</Out> widerrufen.</p>
          <p>„Cloud-Dateien löschen“ entfernt die von der App angelegten Dateien aus Google Drive; die leeren Ordner bleiben. Ohne diesen Schritt bleiben dort auch die Inhalte von Dokumenten, die du in der App endgültig gelöscht hast.</p>
          <p>„Alle Daten löschen“ entfernt die Daten nur aus diesem Browser, nicht aus deiner Cloud und nicht von anderen Geräten.</p>
        </Part>
      </div>
    </>
  )
}
