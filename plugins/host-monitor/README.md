# Host Monitor

Öffne **Host Monitor** über das Aktivitätssymbol in Orcas rechter Seitenleiste. Das Panel lädt den lokalen Rechner und die im Desktop-Profil gekoppelten Orca-Umgebungen. Es unterstützt macOS und Linux.

## Bedienung

- Die Kopfzeile eines Hosts klappt seine Messwerte ein und aus. **Aktiv** kennzeichnet den Host des ausgewählten Workspace, wenn Orca ihn zuordnen kann.
- Über **Top 5 Prozesse** wechselst du zwischen CPU und RAM. Die graue Zahl neben dem Prozessnamen ist die PID. CPU ist der Anteil an der gesamten Rechenleistung, RAM der residente Speicher.
- Die kleinen Kurven zeigen die letzten fünf Minuten im geöffneten Panel auf einer Skala von 0 bis 100 Prozent. Die Aktualisierung läuft alle fünf Sekunden. Der Pfeilkreis fragt sofort ab. Ein Remote-Host liefert dabei seine letzte vollständige Messung.
- Die linke Statusleiste zeigt die Werte des aktiven Hosts, sonst die des ersten sichtbaren Hosts der Orca-Liste. Die Zusammenfassung verwendet das am stärksten belegte Laufwerk.
- Unter **Einstellungen** lassen sich Hosts ausblenden, mit Pfeilen verschieben, Schwellwerte ändern und Desktop-Meldungen aktivieren. Speichern übernimmt die Änderungen. Ausgeblendete Hosts werden nicht abgefragt. Eingeklappte Hosts bleiben aktuell.

| Messwert | Warnung ab | Kritisch ab |
| --- | ---: | ---: |
| CPU | 70 % | 90 % |
| RAM | 75 % | 90 % |
| Laufwerk | 80 % | 90 % |

Meldungen sind anfangs ausgeschaltet. Bei aktiviertem Schalter meldet der Worker einen neu kritischen Wert, mit mindestens fünf Minuten Abstand pro Host innerhalb der laufenden Messung. Beim Schließen des Panels enden die Abfragen. Der Worker räumt nach zehn Sekunden ohne Abruf das Messterminal auf und setzt die Statusleiste auf „Pausiert“.

## Installation

Im Repository mit Node.js 24 und Orca Desktop ab 1.4.312 ausführen.

```sh
npm ci
npm run check
orca plugin inspect ./dist/host-monitor --json
orca plugin install ./dist/host-monitor --json
```

Prüfe bei `approval_required` die angezeigten Rechte und den Fingerabdruck des gebauten Pakets. Orca zeigt den dazugehörigen Freigabebefehl. Die Installation erfolgt ausschließlich auf dem Desktop.

## Zugriff und Messverfahren

Der `trusted-worker` läuft mit den Rechten des Benutzerkontos. Er liest den Workspace-Kontext, speichert Anzeigeoptionen im Plugin-Speicher und kann Desktop-Benachrichtigungen anzeigen. Der interne Runtime-Client verwendet die vorhandenen Orca-Kopplungen. Dessen Schnittstellen können sich bei Orca-Updates ändern.

Beim Öffnen startet der Worker auf jedem sichtbaren gekoppelten Host mit einem nativen Git-Workspace ein eigenes Hintergrundterminal im ersten geeigneten Workspace. Orca kann dabei die Anmeldeshell samt Startdateien ausführen. Die Messung selbst wechselt nach `/`, führt ein festes Shell-Programm aus und liest dessen Ausgabe. Das Plugin ändert keine Projektdateien und installiert keinen Dienst. Nach 120 Messungen endet das Programm selbstständig. Bei offenem Panel wird die Messung erneut gestartet.

- Linux verwendet CPU-Zähler aus `/proc/stat`, Prozessdaten aus `/proc/<pid>/stat` und Gesamtspeicher abzüglich `MemAvailable`. In Containern können Systemwerte den Kernel des Hosts widerspiegeln, während Prozesse und Mounts aus dem Container stammen.
- macOS verwendet `iostat` für die CPU, `ps` für Prozesse und schätzt belegten RAM aus anonymen, verdrahteten und komprimierten Seiten abzüglich freigebbarer Seiten über `vm_stat`.
- Die Laufwerksbelegung ist die Kapazität abzüglich des verfügbaren Platzes laut `df`. Es erscheinen bis zu 32 lokale Dateisysteme. Das Plugin fasst gemeinsame APFS-Container zusammen und filtert virtuelle und interne Mounts.
- Ohne passenden Workspace oder bei fehlenden Systemwerkzeugen versucht der Worker, zumindest den Host-RAM aus Orcas Diagnose zu laden. Fehlende Werte erscheinen als Strich. Reine SSH-Ziele ohne Orca-Kopplung werden nicht erfasst.

Das Plugin speichert keine Messhistorie auf der Festplatte. Das Messterminal gibt Zahlen, Prozesskurznamen, PIDs und Mountpunkte aus. Orca kann Terminalausgaben selbst aufbewahren. Prozessargumente werden nicht ausgegeben.
