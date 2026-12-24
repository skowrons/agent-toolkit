# Host Monitor

Öffne **Host Monitor** über das Aktivitätssymbol rechts in Orca. Du siehst CPU, RAM, Laufwerke und Prozesse des lokalen Rechners und der gekoppelten Orca-Hosts unter macOS und Linux.

[Ausführliche Anleitung mit Konfiguration und Technik auf GitHub](https://github.com/skowrons/orca-plugins/blob/master/docs/host-monitor/user-guide.md)

## Installation

Im Monorepo mit Node.js 24, npm 11, Git und Orca Desktop ab 1.4.312 ausführen.

```sh
npm ci
npm run build
orca plugin inspect ./dist/host-monitor --json
orca plugin install ./dist/host-monitor --json
```

Prüfe bei `approval_required` die angezeigten Rechte und den Fingerabdruck des gebauten Pakets. Orca zeigt den dazugehörigen Freigabebefehl. Die Installation erfolgt ausschließlich auf dem Desktop.

## Bedienung

- **Aktiv** markiert den Host des ausgewählten Workspace. Die linke Statusleiste zeigt seine Werte oder die des ersten sichtbaren Hosts der Orca-Liste. Für Disk zählt das prozentual vollste Laufwerk.
- Öffne **Top 5 Prozesse** und wechsle zwischen CPU und RAM. Die graue Zahl ist die PID. CPU ist der Anteil an der gesamten Rechenleistung, RAM der residente Speicher.
- Die Kurven zeigen die letzten fünf Minuten. Das Panel aktualisiert sich alle fünf Sekunden. **Aktualisieren** fragt sofort ab. Ein Remote-Host liefert die letzte vollständige Messung.
- Unter **Einstellungen** kannst du Hosts ausblenden, verschieben, Schwellwerte setzen und Meldungen einschalten. Wähle **Speichern**. Eingeklappte Hosts bleiben aktuell, ausgeblendete werden nicht abgefragt.

| Messwert | Warnung ab | Kritisch ab |
| --- | ---: | ---: |
| CPU | 70 % | 90 % |
| RAM | 75 % | 90 % |
| Disk | 80 % | 90 % |

Meldungen sind anfangs ausgeschaltet. Der Worker meldet neu kritische Werte mit mindestens fünf Minuten Abstand pro Host innerhalb der laufenden Messung. Beim Schließen des Panels enden die Abfragen. Nach zehn Sekunden ohne Abruf räumt der Worker das Messterminal auf. Kurz darauf zeigt die Statusleiste **Pausiert**.

## Zugriff und Messverfahren

Der `trusted-worker` läuft mit den Rechten des Benutzerkontos. Er liest den Workspace-Kontext, speichert Anzeigeoptionen im Plugin-Speicher und kann Desktop-Meldungen anzeigen. Die internen Schnittstellen für Orca-Kopplungen können sich bei Orca-Updates ändern.

Für sichtbare gekoppelte Hosts startet der Worker im ersten geeigneten nativen Git-Workspace ein Hintergrundterminal. Orca kann dabei die Anmeldeshell samt Startdateien ausführen. Die Messung wechselt nach `/` und verwendet ein festes Shell-Programm. Sie ändert keine Projektdateien und installiert keinen Dienst. Nach 120 Messungen endet das Programm selbstständig. Bei offenem Panel wird es bei Bedarf neu gestartet.

Ohne passenden Workspace oder bei fehlendem Messprozess versucht der Worker die RAM-Diagnose von Orca. Fehlende Werte erscheinen als Strich. Reine SSH-Ziele ohne Orca-Kopplung werden nicht erfasst.

Das Plugin speichert keine Messhistorie auf der Festplatte. Das Messterminal gibt Zahlen, Prozesskurznamen, PIDs und Mountpunkte aus. Orca kann Terminalausgaben selbst aufbewahren. Prozessargumente werden nicht ausgegeben.
