# Wie Host Monitor misst

[Anleitung](user-guide.md) · [Konfiguration](konfiguration.md) · [Runtime-Client](../runtime-client.md)

Das [Manifest](../../plugins/host-monitor/orca-plugin.json) verbindet ein HTML-Panel mit einem Worker und einem Statusleisteneintrag. Der Worker erfasst Werte und entscheidet über Meldungen. Das Panel zeichnet die Kurven. So braucht der Worker pro Host nur die letzte Messung und den Alarmzustand.

Mit [HTML](../../plugins/host-monitor/src/panel.html), [CSS](../../plugins/host-monitor/src/panel.css) und SVG kann das Panel Balken, Kurven und Prozesslisten selbst für schmale Seitenleisten anordnen. Damit übernimmt es auch Fokussteuerung und Tastaturbedienung. Beim Neuzeichnen stellt es den Fokus anhand der Host-ID und der Position der Schaltfläche wieder her.

## Vom Panel zum Messwert

```mermaid
flowchart TD
    P[HTML-Panel] -->|monitor.list| W[Worker]
    P -->|monitor.save| W
    P -->|monitor.read je sichtbarem Host| W
    W -->|Lokal| L[Einmaliger Shell-Aufruf]
    W -->|Gekoppelt| R[Orca-Hintergrundterminal]
    R -->|Kein nutzbarer Messblock| D[diagnostics.memory]
    L --> S[Sample]
    R --> S
    D --> S
    S --> A[Statusleiste und Meldungen]
    S --> K[Kurven im Panel]
```

1. [`panel.ts`](../../plugins/host-monitor/src/panel.ts) startet sofort und alle fünf Sekunden einen Durchlauf. `monitor.list` liefert Hosts, aktiven Host und Einstellungen. Pro sichtbarem Host läuft höchstens eine Messanfrage des Panels gleichzeitig. Jede Antwort aktualisiert die Anzeige einzeln. Ein langsamer Host hält die anderen Karten damit nicht auf.
2. [`worker.ts`](../../plugins/host-monitor/src/worker.ts) liest beim ersten Listenabruf die gespeicherten Einstellungen und verwendet bei ungültigen Werten die Vorgaben aus [`protocol.ts`](../../plugins/host-monitor/src/protocol.ts). Das Modul enthält auch die gemeinsame Validierung für Formular und Worker. Für den aktiven Host wartet der Worker höchstens 800 ms auf den Workspace-Kontext und die Zuordnung.
3. Der Worker weist unbekannte und ausgeblendete Host-IDs ab. Gleichzeitige Abrufe desselben Hosts teilen sich ein laufendes Promise. Eine gültige Messung erhält einen Zeitstempel. Ein fehlender Einzelwert bleibt unbekannt, ein fehlgeschlagener Abruf liefert `null`.
4. Das Panel hält die Zeitreihe im Speicher und zeichnet SVG-Pfade im HTML-Panel. Gleiche Zeitstempel erzeugen keinen zweiten Punkt. Lücken über zwölf Sekunden unterbrechen die Linie. So entsteht bei einem Ausfall keine scheinbar durchgehende Messung.

## Warum zwei Ausführungswege?

[`probe.ts`](../../plugins/host-monitor/src/probe.ts) definiert dasselbe Shell-Programm für beide Wege. Es wechselt nach `/`, setzt Suchpfad und Locale und übernimmt keine Namen oder Formularwerte als Shell-Code. Die Ausführung unterscheidet sich wegen der Kosten für ein neues Remote-Terminal.

| Weg | Umsetzung | Abwägung |
| --- | --- | --- |
| Lokal | `execFile` startet `/bin/sh` einmal je Messung, mit 4,2 Sekunden Zeitlimit und 64 KiB Ausgabepuffer. | Kein dauerhafter Prozess. Jeder Abruf muss auf Prozessstart und Messung warten. |
| Gekoppelt | [`remote.ts`](../../plugins/host-monitor/src/remote.ts) startet im ersten geeigneten Workspace ein Hintergrundterminal. Das Programm liefert bis zu 120 nummerierte Blöcke mit je vier Sekunden Pause nach der Messung. | Ein Terminal bedient viele Abrufe. Die feste Obergrenze beendet den Prozess auch bei einem Desktop-Absturz. Bei Bedarf öffnet der nächste Abruf ein neues Terminal. |
| Ersatzmessung | Wenn das Terminal fehlt oder die Messung fehlschlägt, liest der Worker `diagnostics.memory`. Nach 60 Sekunden darf er den Terminalstart erneut versuchen. | Der RAM bleibt bei erreichbarer Diagnose sichtbar. Für CPU, Laufwerke und Prozesse fehlen dann Daten. |

`terminal.read` kann mitten im Messblock enden. `latest()` sucht rückwärts das letzte vollständige Paar `BEGIN n` und `END n`. Solange der Prozess läuft, darf der letzte vollständige Block bis zu zwölf Sekunden alt sein. Danach gibt der Worker bei ausbleibenden Daten das Terminal frei und versucht die Ersatzmessung.

## Wie die Zahlen entstehen

| Messung | Verfahren und Grenzen |
| --- | --- |
| Linux | Zwei Ablesungen von `/proc/stat` und `/proc/<pid>/stat` im Abstand von etwa einer Sekunde liefern CPU-Differenzen. PID und Startzeit ordnen Prozesse zu. RAM ist `MemTotal − MemAvailable`. In Containern können die Systemzähler den Host beschreiben, während Prozesse und Mounts nur im Container sichtbar sind. |
| macOS | `iostat` liefert die Leerlaufzeit, `ps` den Prozessanteil, geteilt durch die Zahl logischer CPUs. `vm_stat` liefert eine RAM-Schätzung aus anonymen, verdrahteten und komprimierten Seiten abzüglich freigebbarer Seiten. |
| Prozesse | Bereits auf dem Host wählt `awk` die fünf höchsten CPU- und RAM-Werte aus. Der Parser fasst gleiche PIDs zusammen. Das begrenzt die Terminalausgabe auf wenige Zeilen und überträgt nur Kurznamen. |
| Laufwerke | `df` liefert Kapazität und verfügbaren Platz. Die Differenz zählt als belegt. Filter reduzieren virtuelle und interne Mounts, fassen gemeinsame APFS-Container zusammen und begrenzen die Liste auf 32 Einträge. |

## Wann endet die Messung?

Das Manifest setzt `whenHidden: "close"`. Mit dem Panel verschwinden der Timer und die Kurven. Zehn Sekunden nach dem letzten `monitor.read` eines Hosts verwirft der Worker dessen Zustand und schließt sein Messterminal. Elf Sekunden nach dem letzten `monitor.list` setzt er die Statusleiste auf **Pausiert**. Ausblenden entfernt den Host beim Speichern sofort aus der Messung. Einklappen verändert nur die Darstellung.

Die [Melderegeln](konfiguration.md#desktop-meldungen) beruhen auf der Menge der zuletzt kritischen Messgrößen und dem Zeitpunkt der letzten Meldung. Das verhindert wiederholte Meldungen bei Dauerlast. Fällt der Hostzustand weg, beginnt diese Prüfung beim nächsten Abruf von vorn.

## Prüfbare Eigenschaften

- [Messwerte und Terminalblöcke](../../tests/monitor.test.ts) prüfen unter anderem ungültige Daten, inklusive Schwellen, abgeschnittene Blöcke und ein verspätet gestartetes Terminal.
- [Worker-Test](../../plugins/host-monitor/src/worker.test.ts) prüft Hostauswahl, gespeicherte Einstellungen, RAM-Ersatzmessung und Meldungen mit einem simulierten Host.
- [Runtime-Test](../../tests/monitor.e2e.ts) prüft die Messung und das Schließen des eigenen Terminals über eine echte Orca-Kopplung. Der [Panel-Test](../../tests/monitor-panel.e2e.ts) nutzt Chrome mit simulierter Orca-Bridge für zwei Panelbreiten. Die tatsächliche Zustellung von Desktop-Meldungen ist separat zu prüfen.
