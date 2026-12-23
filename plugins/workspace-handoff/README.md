# Workspace Handoff

Übertrage einen nativen Codex-Chat und den zugehörigen Git-Stand zwischen zwei Orca-Hosts. Auf dem Ziel entsteht ein eigener Workspace. Das Original bleibt erhalten. Unter **Aufgaben** siehst du nach einem Neustart, wo du weiterarbeiten kannst.

## Installation

1. Kopple den Zielhost in Orca. Der Worker verwendet die auf dem Desktop gespeicherten Umgebungen. Eine reine SSH-Verbindung ohne erreichbare Orca-Runtime genügt nicht.
2. Öffne auf beiden Hosts das zugehörige Git-Projekt in Orca. Für mehrere Repos brauchst du dasselbe Verzeichnislayout in einem Orca-Multi-Repo-Projekt. Git muss auf beiden Seiten eine gemeinsame Historie finden.
3. Richte Codex im eigenen Benutzerprofil des Zielhosts ein. Anmeldedaten werden nicht kopiert. Für persönliche Konten eignen sich getrennte Unix-Benutzer und Orca-Profile.
4. Verwende Orca Desktop ab 1.4.312. Führe im Monorepo `npm ci` und `npm run build` aus. Prüfe anschließend den lokalen Plugin-Ordner und starte die Installation.

```sh
orca plugin inspect ./dist/workspace-handoff --json
orca plugin install ./dist/workspace-handoff --json
```

Prüfe bei `approval_required` die angezeigten Zugriffe. Orca gibt einen Freigabebefehl mit dem Fingerabdruck genau dieses Pakets aus. Verwende ihn nur für den geprüften Build. Öffne nach der Installation **Workspace Handoff** in Orcas rechter Seitenleiste. Für die Entwicklung eignet sich alternativ `orca plugin dev load ./plugins/workspace-handoff --json` nach dem Build.

Der `trusted-worker` läuft mit den Rechten deines Benutzerkontos. Version 0.2.0 benötigt neben Desktop-Benachrichtigungen den eigenen Plugin-Speicher (`storage:own`). Der Worker verwendet die internen Runtime-Schnittstellen für lokale und gekoppelte Hosts. Er liest Chatverläufe und Projektinformationen, öffnet kurzlebige Terminals, führt Shell- und Git-Befehle aus und erstellt Workspaces und Codex-Chats. Die Modulpfade und RPC-Formate können sich mit Orca-Updates ändern.

## Übergabe

1. Wähle **Neue Übergabe**, wenn du bereits Aufgaben siehst. Läuft noch eine Antwort, kannst du die Übergabe nach der Auswahl vormerken.
2. Wähle **Quelle**, **Ziel**, **Chat** und **Zielprojekt**. Beide Richtungen und zwei gekoppelte Server sind über dieselbe Auswahl möglich.
3. Aktiviere **Neue Dateien mitnehmen**, falls unversionierte Dateien dazugehören. Die Auswahl gilt für sämtliche beteiligten Repos. Prüfe insbesondere lokale Konfigurationen und Zugangsdaten. Ignorierte, unversionierte Dateien bleiben zurück.
4. **Übergabe prüfen** zeigt den Zielpfad des Projekts, den neuen Workspace-Namen, die Commits und Änderungen pro Repo. Bei neuen Dateien werden bis zu sechs Namen pro Repo angezeigt. Eine Vorschau gilt fünf Minuten.
5. Mit leerer Folgeaufgabe öffnet **Jetzt übertragen** den Chat ohne Modellanfrage. Mit einem Auftrag sendet **Übergeben und starten** die Nachricht über das Codex-Konto mit den Berechtigungen des Zielhosts.
6. Öffne den Workspace über **Im neuen Fenster öffnen** oder anhand des angezeigten Namens auf dem Zielhost. Arbeite nur dort weiter. Für die Rückgabe wählst du **Rückweg vorbereiten** und prüfst den neuen Stand.

Der Quellchat bleibt erhalten und ist weiter beschreibbar. Wenn der Zielhost die Codex-ID bereits kennt, legt der Worker nach der Vorschau eine unabhängige Kopie mit neuer ID an. Bei unbekannter ID behält der Chat seine Codex-ID. Orca legt jedes Mal eine eigene Chatansicht an. Der Rückweg schreibt keine Änderungen in einen vorhandenen Branch und führt keinen automatischen Merge aus.

## Aufgaben und Rückweg

- **Öffnen** zeigt den zuletzt über dieses Plugin übernommenen Workspace in einem neuen Fenster. Der Pfeilkreis aktualisiert die Chatstatus. Das Alter neben dem Workspace bezieht sich auf den Eintrag im Verlauf.
- **Rückweg vorbereiten** wählt den letzten Zielchat und das frühere Quellprojekt aus. Prüfe vor jedem Transfer erneut, ob neue Dateien dazugehören. Wenn du stattdessen eine ältere Kopie auswählst, warnt die Vorschau und eine erfolgreiche Übergabe beginnt einen eigenen Verlauf.
- Das Verzweigungssymbol **Letzte zwei Stände vergleichen** prüft beide Git-Arbeitsstände gegen den Zeitpunkt der letzten Übergabe. Die Vorschau warnt auch bei Änderungen an der früheren Quelle oder fehlender Verbindung. Ändert sich die Warnung vor dem Start, ist eine neue Vorschau erforderlich. Es werden Commits, Index und Arbeitsverzeichnis verglichen. Bei ausgelassenen unversionierten Dateien zählt nur die Anzahl je Repo. Reine Chatänderungen und ignorierte Dateien bleiben beim Git-Vergleich außen vor.
- Unter **Verlauf** findest du die einzelnen Stationen. **Aus Verlauf entfernen** löscht nach Bestätigung nur den lokalen Eintrag und seine Vormerkung. Beide Workspaces und alle Chats bleiben erhalten.

## Vormerkungen

Wähle **Übergabe vormerken** nach der Auswahl von Chat und Zielprojekt oder **Rückgabe vormerken** auf der Aufgabenkarte. Solange Orca mit aktiviertem Plugin läuft, prüft der Worker offene Vormerkungen etwa alle 20 Sekunden, auch bei geschlossener Seitenleiste und nach einem Neustart. Diese Prüfung öffnet keine Terminals. Sie startet weder eine Übertragung noch eine Modellanfrage.

Sobald Codex frei ist, keine offenen Rückfragen, wartenden Nachrichten oder laufenden Hintergrundaufgaben mehr vorliegen und das Zielprojekt erreichbar ist, fordert das Plugin einmal eine Desktop-Meldung an. Der Hinweis erscheint auch in der Statusleiste. Die Git-Prüfung folgt erst in der Vorschau. **Vormerkung aufheben** beendet die Überwachung. Nach erfolgreicher Übergabe wird die Vormerkung automatisch entfernt.

Der lokale Plugin-Speicher enthält bis zu 20 Aufgaben mit jeweils bis zu zehn Stationen, darunter bis zu acht Vormerkungen. Gespeichert werden Projekt- und Chat-Titel, Host- und Workspace-Namen, IDs, Zeiten, Prüfsummen und der Vormerkstatus. Titel und IDs können vertrauliche Angaben und Pfade enthalten. Der Verlauf enthält keine Chatdateien, Patches oder Folgeaufträge. Er gilt für diesen Desktop und beginnt mit den Übergaben ab Version 0.2.0.

## Daten und Grenzen

- Der Worker überträgt den ausgewählten Codex-Verlauf im JSONL-Format. Dieser kann Prompts, Antworten, Tool-Ausgaben, lokale Pfade und sensible Daten enthalten. Wähle nur vertrauenswürdige Projekte, Konten und Hosts. Es gibt keine automatische Anonymisierung oder Prüfung der Provider-Richtlinien.
- Standalone-Dateien im normalen Codex-Sitzungsverzeichnis sind bis 64 MiB unterstützt. Komprimierte Verläufe, abhängige Chats mit `history_base` oder `attached_thread` und separate Anhänge sind nicht abgedeckt. Bei einem abhängigen Verlauf wird die Übergabe abgebrochen. Alte Pfade innerhalb von Nachrichten bleiben erhalten. Orca kann sehr lange importierte Verläufe in der Anzeige kürzen.
- Die Ziel-Runtime muss den normalen Codex-Sitzungsspeicher ihres Terminal-Benutzers lesen können. Der Worker nutzt `CODEX_HOME` oder `~/.codex`. Eine abweichende verwaltete Kontoablage kann die Wiederaufnahme verhindern.
- Git-Bundles enthalten die fehlende Historie bis zum gewählten Commit. Zwei binäre Patches pro Repo erhalten die Trennung von Index und Arbeitsverzeichnis. Der Worker prüft SHA-256, Commit und Dateistand vor dem Start. Es gibt keinen Push. Für die Auswahl der Basis betrachtet er bis zu 512 Commits entlang der ersten Elternlinie des neuen Ziel-Checkouts.
- Bis zu 32 Repos und insgesamt 256 MiB Git-Daten. Submodule, nicht aufgelöste Konflikte, Git-LFS-Objekte, andere lokale Branches, Stashes, Prozesse, Datenbanken und Dateien außerhalb der Git-Mitglieder gehören nicht zur Übergabe. Die Workspace-Erstellung überspringt Setup-Skripte. Werkzeuge und Abhängigkeiten müssen am Ziel verfügbar sein.
- Die Hosts benötigen Git, eine POSIX-Shell und `sha256sum` oder `shasum`. Die Verbindung läuft über Orca. Das Plugin braucht keinen zusätzlichen Serverprozess und keine eigene Cloud-Anmeldung.

## Fehlerbehandlung

Bei einer Änderung seit der Vorschau erneut prüfen. Bei Verbindungsabbruch zuerst das Ziel kontrollieren. Ein angelegter Workspace oder eine importierte Codex-Datei kann bereits vorhanden sein. Das Plugin lässt diese zur Kontrolle stehen. Es löscht ausschließlich seine eigens angelegten temporären Ordner mit dem Präfix `.orca-handoff-`. Ein harter Prozessabbruch kann dort Kopien von Patches und Verlaufsdaten hinterlassen. Prüfe betroffene Workspaces vor einem erneuten Lauf.

## Getesteter Stand

Version 0.2.0 wurde unter Linux mit Orca 1.4.321 getestet. Die automatisierten Tests verwenden zwei getrennte Orca-Profile, einen lokalen Modell-Testserver und einen echten Codex-App-Server. Sie prüfen unter anderem Hin- und Rückweg mit vier Repos, den Verlauf über einen Worker-Neustart, die einmalige Meldung einer Vormerkung und den Abbruch bei geänderten Dateien. Plugin-Speicher und Desktop-Meldungen sind im Worker-Test simuliert. Ein echter Rechnerwechsel, die Zustellung durch das Betriebssystem und der sichtbare Fensterwechsel sind separat zu prüfen.
