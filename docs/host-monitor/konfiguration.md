# Host Monitor konfigurieren

[Installation](../README.md#installation) · [Anleitung](user-guide.md) · [Technik](technik.md)

Öffne **Host Monitor → Einstellungen** über das Reglersymbol. Mit **Speichern** übernimmst du die Werte, mit **Abbrechen** verwirfst du Änderungen am Formular. Es gibt keine Konfigurationsdatei im Projekt.

## Hosts und Reihenfolge

| Einstellung | Ausgangswert | Wirkung |
| --- | --- | --- |
| Häkchen beim Host | Alle sichtbar | Ohne Häkchen verschwindet die Karte und der Worker beendet die Messung für diesen Host. Die Orca-Kopplung bleibt erhalten. |
| Pfeile ↑ und ↓ | Lokaler Rechner, dann Orcas gespeicherte Umgebungen | Ändern die Reihenfolge der Karten. Neu hinzugekommene Hosts folgen den bereits sortierten. |
| Klick auf die Kopfzeile einer Karte | Ausgeklappt | Speichert den Klappzustand sofort, unabhängig vom Formular. Messungen und Meldungen laufen weiter. |
| **Bei kritischer Auslastung benachrichtigen** | Aus | Fordert Desktop-Meldungen für alle sichtbaren Hosts an. |

## Schwellwerte

Für jede Zeile gelten ganze Prozentwerte mit `1 ≤ Warnung < Kritisch ≤ 100`. Die Grenzen gelten für alle Hosts. Der Vergleich verwendet die auf ganze Prozent gerundeten Werte und schließt die jeweilige Grenze ein.

| Messwert im Formular | Warnung ab | Kritisch ab |
| --- | ---: | ---: |
| CPU | 70 % | 90 % |
| RAM | 75 % | 90 % |
| Disk | 80 % | 90 % |

Mit den Standardwerten ist die CPU bei 69 % normal, bei 70 % in der Warnstufe und bei 90 % kritisch. Falls Speichern scheitert, prüfe alle drei Paare. Zwei gleiche Werte wie `90` und `90` sind ungültig. Um die Vorgaben wiederherzustellen, trage die Tabellenwerte ein, schalte die Meldungen aus und speichere.

## Desktop-Meldungen

Der Worker fordert eine Meldung an, wenn mindestens ein Messwert eines Hosts **neu kritisch** ist. Zwischen zwei Meldungen desselben Hosts liegen mindestens fünf Minuten. Der Abstand gilt gemeinsam für CPU, RAM und Disk. Für Disk zählt das vollste Laufwerk.

So reagiert der Monitor mit den Standardwerten und aktiviertem Schalter, wenn nur die CPU kritisch wird.

| Zeitpunkt | CPU | Ergebnis |
| --- | ---: | --- |
| 10:00 | 92 % | Erste Meldung |
| 10:06 | 93 % | Weiterhin kritisch, keine Wiederholung |
| 10:07 | 72 % | Warnstufe |
| 10:08 | 91 % | Erneut kritisch, zweite Meldung möglich |

Ein während der Sperrzeit neu kritischer Wert löst nach Ablauf keine nachträgliche Meldung aus. Die Alarmhistorie gilt für die laufende Messung des jeweiligen Hosts. Für die Zustellung müssen Desktop-Meldungen von Orca im Betriebssystem erlaubt sein.

## Voraussetzungen, Zugriffe und Speicherung

- **Lokal** benötigt die Messung Linux oder macOS, `/bin/sh`, `awk` und `df`. Linux verwendet `/proc`, macOS unter anderem `sysctl`, `iostat`, `vm_stat` und `ps`.
- **Gekoppelte Hosts** benötigen dieselben Werkzeuge und einen für die jeweilige Runtime lokalen Git-Workspace mit absolutem Pfad. Archivierte und Bare-Workspaces scheiden aus. Orca kann beim Start des Hintergrundterminals die Anmeldeshell samt Startdateien ausführen. Fehlt das Terminal, versucht der Worker die RAM-Diagnose von Orca.
- **Berechtigungen** laut [Manifest](../../plugins/host-monitor/orca-plugin.json) sind `workspace:read` für die Zuordnung des aktiven Hosts, `storage:own` für Einstellungen und `notifications:show` für Meldungen. Der Worker führt zusätzlich Systembefehle unter dem Benutzerkonto aus.
- **Gespeichert** werden im Plugin-Speicher unter `preferences` die Grenzwerte, Host-IDs für Reihenfolge, Sichtbarkeit und Klappzustand sowie der Meldeschalter. Die Wahl der Prozessansicht und die Kurven bleiben im Panel. Orca selbst kann Terminalausgaben mit Messwerten, Prozesskurznamen, PIDs und Mountpunkten aufbewahren. Die Messung gibt keine Prozessargumente aus.

Der Abfragetakt von fünf Sekunden, das Zeitfenster der Kurven und der Mindestabstand der Meldungen sind fest im Code hinterlegt. Die [technische Beschreibung](technik.md) erklärt die Messung und ihre Grenzen.
