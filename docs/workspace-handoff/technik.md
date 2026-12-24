# Wie Workspace Handoff einen Arbeitsstand überträgt

[Anleitung](user-guide.md) · [Konfiguration](konfiguration.md) · [Runtime-Client](../runtime-client.md)

Eine Übergabe erzeugt eine weitere Arbeitskopie. Der neue Workspace muss vor dem Chatstart den geprüften Commit, den Git-Index und die Änderungen im Arbeitsverzeichnis abbilden. Die ursprüngliche Sitzung bleibt beschreibbar. Daraus ergeben sich zwei Aufgaben für den Worker. Er prüft während der Übertragung, ob die Quelle noch der Vorschau entspricht. Beim Rückweg prüft er zusätzlich, ob auf der früheren Quelle weitergearbeitet wurde.

## Von der Auswahl zum Auftrag

Das [Panel](../../plugins/workspace-handoff/src/panel.tsx) verwendet Orcas Komponenten für Auswahlfelder, Bestätigung und Fortschrittsanzeige. Dadurch kann der [Build](../../scripts/build.mjs) die TSX-Quelle und das [typisierte Protokoll](../../plugins/workspace-handoff/src/protocol.ts) direkt mitliefern. Die Darstellung hängt damit von den Komponenten der installierten Orca-Version ab.

Das Panel übermittelt dem [Worker](../../plugins/workspace-handoff/src/worker.ts) IDs, die Dateiauswahl und später das Ticket mit dem optionalen Folgeauftrag. Der Worker ermittelt Pfade und Befehle selbst. [`catalog.ts`](../../plugins/workspace-handoff/src/catalog.ts) verknüpft Projekte, Worktrees und strukturierte Codex-Sitzungen anhand der von Orca gelieferten Daten.

```mermaid
sequenceDiagram
    participant P as Panel
    participant W as Worker
    participant Q as Quelle
    participant Z as Ziel
    P->>W: handoff.review mit Auswahl
    W->>Q: Runtime, Chat-Cursor und Git-Stand prüfen
    W->>Z: Runtime, Layout und bekannte Sitzungen prüfen
    W-->>P: Vorschau, Warnungen und Ticket
    P->>W: handoff.start mit Ticket und Folgeauftrag
    W->>Q: Stand erneut prüfen und Verlauf lesen
    W->>Z: Neuen Workspace anlegen
    Z-->>W: Kandidaten für gemeinsame Git-Basis
    W->>Q: Bundles und Patches vorbereiten
    Q-->>W: Git-Daten in Blöcken
    W->>Z: Übertragen, anwenden und prüfen
    W->>Q: Git-Stand und Chat erneut prüfen
    W->>Z: Verlauf installieren
    W->>Q: Nach dem Aufräumen Cursor prüfen
    W->>Z: Native Sitzung mit resumeFrom anlegen
    W-->>P: Ergebnis über handoff.status
```

[`handoff.ts`](../../plugins/workspace-handoff/src/handoff.ts) hält bei `review()` beide Runtime-IDs, den Chat-Cursor aus Epoche und Sequenz, die Git-Prüfdaten und eine Ablaufzeit fest. Ein Chat muss stillstehen. Offene Eingaben, wartende Nachrichten und laufende Hintergrundaufgaben verhindern die Freigabe. Die Vorschau prüft auch, ob das Ziel die Codex-ID bereits kennt. Die gemeinsame Git-Basis lässt sich erst am neu angelegten Ziel-Checkout prüfen.

Der Worker hält eine vorbereitete Vorschau und einen aktuellen Auftrag im Arbeitsspeicher. `handoff.start` verbraucht die Vorschau. Ein erneuter Start mit dem Ticket des aktuellen Auftrags liefert dessen Zustand zurück. Dadurch erzeugt ein wiederholter Aufruf nach Verbindungsverlust keinen zweiten Workspace. Das Panel speichert das aktive Ticket und kann über `handoff.status` wieder anknüpfen. Nach einem Worker-Neustart fehlt der flüchtige Auftrag. Dann ist eine Kontrolle am Ziel erforderlich.

## Warum ein neuer Checkout und zwei Patches?

[`git.ts`](../../plugins/workspace-handoff/src/git.ts) behandelt jedes Git-Mitglied getrennt. Es prüft die normalisierten relativen Pfade, die physischen Repo-Wurzeln und die Übereinstimmung der Layouts. Der Vergleich der Namen allein würde zwei unabhängige Projekte mit gleicher Ordnerstruktur zulassen.

| Entscheidung | Umsetzung und Folge |
| --- | --- |
| Neuer Workspace pro Wechsel | `worktree.create` überspringt Setup-Skripte. Der Worker prüft, dass Orca einen neuen Checkout im gewählten Projekt liefert. Er kontrolliert Branch, Ausgangs-Commit und sauberen Zustand vor dem Anwenden. Bestehende Arbeitskopien bleiben erhalten. Ein Rückweg benötigt deshalb zusätzlichen Platz und führt keinen Merge aus. |
| Git-Bundle ab gemeinsamer Basis | Der erste passende Vorfahr aus der begrenzten Liste des Ziel-Checkouts dient als Basis. `git bundle` transportiert die danach benötigte Historie ohne Push. Fehlt eine passende Basis im Suchfenster, bricht der Transfer ab. |
| Zwei binärtaugliche Diffs | Der erste Patch beschreibt `HEAD → Index`, der zweite `Index → Arbeitsverzeichnis`. Nach `git reset --keep` im neuen Checkout wendet der Worker den ersten mit `git apply --index` an, den zweiten nur im Arbeitsverzeichnis. Eine teilweise zum Commit vorgemerkte Datei behält beide Bearbeitungsstände. |
| Temporärer Index für neue Dateien | Bei aktivierter Mitnahme markiert `git add -N` neue Dateien in einer Kopie des Index. So gelangen die Inhalte in den zweiten Patch, ohne den Index der Quelle zu verändern. |

Der Worker vergleicht den Quellstand vor dem Kopieren mit der Vorschau. Er prüft Größen und SHA-256-Prüfsummen der übertragenen Teile und vergleicht nach dem Anwenden `HEAD` sowie beide Patch-Prüfsummen am Ziel mit der Quelle. Vor dem Chatimport prüft er die Quelle erneut. Die Kontrollen erkennen Änderungen zu diesen Zeitpunkten. Sie sperren die Workspaces nicht gegen parallele Bearbeitung.

## Dateitransport und Fehlergrenzen

[`channel.ts`](../../plugins/workspace-handoff/src/channel.ts) legt pro Vorgang und Workspace ein zufällig benanntes Verzeichnis `.orca-handoff-…` an. Ein Hintergrundterminal führt das Shell-Programm mit `umask 077` aus. Die Git-Aufrufe deaktivieren unter anderem Hooks und den Dateisystemmonitor. Das Programm meldet sein Ergebnis über eine am Ende umbenannte Datei.

Für Inhalte verwendet der Worker `files.readChunk` und `files.writeBase64Chunk` mit bis zu 384 KiB Nutzdaten pro Block. Dadurch müssen Binärdaten und Chattext weder als Shell-Befehl noch als Terminalausgabe verarbeitet werden. Git-Daten werden blockweise weitergereicht. Die begrenzte Chatdatei liest der Worker zur Prüfung vollständig ein.

`usingStages()` versucht auch bei Fehlern, alle eigenen Übertragungsordner zu entfernen. Vor dem Chatstart räumt der Worker explizit auf, damit Codex die temporären Dateien nicht erfasst. Eine Übergabe über mehrere Repos ist **keine atomare Transaktion**. Scheitert ein späterer Schritt, können frühere Repos bereits übertragen oder die Sitzungsdatei schon installiert sein. Der Worker lässt den Ziel-Workspace zur [Kontrolle](user-guide.md#wenn-etwas-schiefgeht) stehen.

## Warum zwei Sitzungs-IDs?

[`codex.ts`](../../plugins/workspace-handoff/src/codex.ts) unterscheidet die Codex-ID der Verlaufsdatei von der ID der Orca-Chatansicht.

- **Codex-ID.** Der Worker prüft Dateiname, Größe, Prüfsumme, vollständige JSONL-Zeilen, Sitzungskopf und ID. Abhängige Verläufe würden ohne ihre Eltern Nachrichten verlieren und werden abgelehnt. Ist die ID am Ziel bereits bekannt, ersetzt der Worker nur passende Identitätsfelder durch eine neue ID. Texte und Tool-Ausgaben bleiben inhaltlich erhalten, einschließlich alter Pfade.
- **Orca-ID.** Der Import legt die Datei über eine temporäre Datei und einen Hardlink im Zielsitzungsverzeichnis an. Ein belegter Zielname führt zum Abbruch. `agentSession.create` erhält eine neue Orca-ID und die Codex-ID über `resumeFrom`. Nur bei einem nicht leeren Folgeauftrag setzt der Worker `firstMessage`. Lehnt Orca die Wiederaufnahme ab, meldet der Worker einen Fehler. Ein leerer Ersatzchat würde den fehlenden Verlauf verschleiern.

## Vergleich, Vormerkungen und Neustart

[`history.ts`](../../plugins/workspace-handoff/src/history.ts) speichert für die beiden Stationen je einen Vergleichswert über Commit, beide Patch-Prüfsummen und Anzahl neuer Dateien pro Repo. Bei ausgelassenen neuen Dateien kennt das Ziel zum Übergabezeitpunkt null davon. Die Quelle behält ihren Zähler. Eine reine Inhaltsänderung einer ausgelassenen Datei bei gleicher Anzahl bleibt deshalb unentdeckt. Der Git-Vergleich erfasst weder Chatänderungen noch ignorierte unversionierte Dateien.

Die Vorschau warnt bei Änderungen an der früheren Quelle, bei fehlendem Vergleich oder bei Auswahl einer älteren Kopie. Weicht die Warnung beim Start von der Vorschau ab, ist eine neue Prüfung nötig. Ein Fehler beim Speichern nach erfolgreicher Übertragung setzt `historyError` im Ergebnis. Damit bleibt der erfolgreiche Transfer als solcher erkennbar.

Offene Vormerkungen prüfen Chatstatus, Erreichbarkeit und Layout über Runtime-Aufrufe ohne Terminal. Erst die Vorschau liest Git-Daten. Der Worker serialisiert Schreibzugriffe und speichert `notified` vor dem Aufruf der Desktop-Meldung. Dadurch löst ein Neustart keine zweite Meldung aus. Fällt die Zustellung aus, bleibt die Vormerkung dennoch als gemeldet markiert. `handoff.changed` aktualisiert das Panel.

## Was die Tests abdecken

- [Git-Test](../../tests/git.test.ts) und [Schutzprüfungen](../../tests/guards.test.ts) prüfen binäre Daten, getrennte Patches, Pfade, Sitzungsdateien und Fehlerfälle. [Verlaufstests](../../tests/history.test.ts) prüfen unter anderem verspätete Statusantworten nach Abbruch einer Vormerkung.
- Der [Panel-Test](../../plugins/workspace-handoff/src/panel.test.tsx) prüft Vorschau, Bestätigung und Rückweg. Der [Worker-Test](../../tests/worker.e2e.ts) prüft unter anderem die Wiederholung desselben Tickets, abweichende Stände und den Neustart mit simuliertem Plugin-Speicher und simulierten Meldungen.
- Der [Hin- und Rückweg mit vier Repos](../../tests/roundtrip.e2e.ts) nutzt isolierte Orca-Profile, einen echten Codex-App-Server und lokale Modellantworten. Geprüft wird auch der Inhalt der nächsten Modellanfrage. Ein echter Rechnerwechsel, der sichtbare Fensterwechsel und die Zustellung durch das Betriebssystem bleiben manuelle Prüfungen.
