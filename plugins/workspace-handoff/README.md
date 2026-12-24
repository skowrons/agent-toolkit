# Workspace Handoff

Übertrage einen nativen Codex-Chat und den zugehörigen Git-Stand zwischen zwei Orca-Hosts. Auf dem Ziel entsteht ein eigener Workspace. Das Original bleibt erhalten. Unter **Aufgaben** siehst du nach einem Neustart, wo du weiterarbeiten kannst.

[Ausführliche Anleitung mit Konfiguration und Technik auf GitHub](https://github.com/skowrons/orca-plugins/blob/master/docs/workspace-handoff/user-guide.md)

## Installation

1. Kopple den Zielhost in Orca. Eine reine SSH-Verbindung ohne erreichbare Orca-Runtime genügt nicht.
2. Öffne auf beiden Hosts das zugehörige Git-Projekt in Orca. Für mehrere Repos brauchst du dasselbe Verzeichnislayout in einem Orca-Multi-Repo-Projekt. Git muss auf beiden Seiten eine gemeinsame Historie finden.
3. Richte Codex im eigenen Benutzerprofil des Zielhosts ein. Anmeldedaten des Profils werden nicht kopiert. Für persönliche Konten eignen sich getrennte Unix-Benutzer und Orca-Profile.
4. Führe im Monorepo mit Node.js 24, npm 11, Git und Orca Desktop ab 1.4.312 die folgenden Befehle auf dem Desktop aus.

```sh
npm ci
npm run build
orca plugin inspect ./dist/workspace-handoff --json
orca plugin install ./dist/workspace-handoff --json
```

Prüfe bei `approval_required` die angezeigten Zugriffe. Orca gibt einen Freigabebefehl mit dem Fingerabdruck genau dieses Pakets aus. Verwende ihn nur für den geprüften Build. Öffne nach der Installation **Workspace Handoff** in Orcas rechter Seitenleiste. Für die Entwicklung eignet sich alternativ `orca plugin dev load ./plugins/workspace-handoff --json` nach dem Build.

Der `trusted-worker` läuft mit den Rechten deines Benutzerkontos. Er nutzt Desktop-Benachrichtigungen, den eigenen Plugin-Speicher und interne Runtime-Schnittstellen. Er liest Chatverläufe und Projektinformationen, öffnet kurzlebige Terminals, führt Shell- und Git-Befehle aus und erstellt Workspaces und Codex-Chats. Die Modulpfade und RPC-Formate können sich mit Orca-Updates ändern.

## Übergabe

1. Wähle **Neue Übergabe**, wenn du bereits Aufgaben siehst. Wähle **Quelle**, **Ziel**, **Chat** und **Zielprojekt**.
2. Aktiviere **Neue Dateien mitnehmen**, falls unversionierte Dateien dazugehören. Die Auswahl gilt für sämtliche beteiligten Repos. Prüfe insbesondere lokale Konfigurationen und Zugangsdaten. Ignorierte, unversionierte Dateien bleiben zurück.
3. **Übergabe prüfen** zeigt den Zielpfad des Projekts, den neuen Workspace-Namen, die Commits und Änderungen pro Repo. Bei neuen Dateien werden bis zu sechs Namen pro Repo angezeigt. Eine Vorschau gilt fünf Minuten.
4. Mit leerer Folgeaufgabe öffnet **Jetzt übertragen** den Chat ohne Modellanfrage. Mit einem Auftrag sendet **Übergeben und starten** die Nachricht über das Codex-Konto mit den Berechtigungen des Zielhosts.
5. Öffne den Workspace über **Im neuen Fenster öffnen** oder anhand des angezeigten Namens auf dem Zielhost. Arbeite nur dort weiter. Ist die Codex-ID am Ziel bereits bekannt, erhält die Kopie eine neue ID.

## Aufgaben und Rückweg

- **Öffnen** zeigt den letzten Workspace. **Letzte zwei Stände vergleichen** prüft jeden Git-Stand gegen den Zeitpunkt der letzten Übergabe. Bei ausgelassenen unversionierten Dateien zählt nur die Anzahl je Repo. Reine Chatänderungen und ignorierte Dateien bleiben beim Git-Vergleich außen vor.
- **Rückweg vorbereiten** wählt den letzten Zielchat und das frühere Quellprojekt aus. Prüfe die Dateiauswahl erneut. Der Rückweg erzeugt einen neuen Workspace ohne automatischen Merge. Eine ältere Kopie beginnt nach einer Warnung einen eigenen Verlauf.
- **Übergabe vormerken** oder **Rückgabe vormerken** fordert einmal eine Desktop-Meldung an, sobald der Chat frei und das Zielprojekt erreichbar ist. Bei laufendem Orca mit aktiviertem Plugin prüft der Worker offene Vormerkungen etwa alle 20 Sekunden, auch bei geschlossener Seitenleiste und nach einem Neustart. Diese Prüfung öffnet keine Terminals und startet weder Transfer noch Modellanfrage.
- **Vormerkung aufheben** beendet die Überwachung. **Aus Verlauf entfernen** löscht nach Bestätigung nur den lokalen Eintrag samt Vormerkung. Die Workspaces und Chats bleiben erhalten.

## Daten und Grenzen

- Der ausgewählte Codex-Verlauf kann Prompts, Antworten, Tool-Ausgaben, lokale Pfade und sensible Daten enthalten. Wähle nur vertrauenswürdige Projekte, Konten und Hosts. Es gibt keine automatische Anonymisierung oder Prüfung der Provider-Richtlinien.
- Unterstützt werden eigenständige Codex-Sitzungsdateien im JSONL-Format bis 64 MiB. Komprimierte Verläufe, abhängige Chats und separate Anhänge sind nicht abgedeckt. Die Ziel-Runtime muss den Sitzungsspeicher ihres Terminal-Benutzers lesen können. Der Worker nutzt `CODEX_HOME` oder `~/.codex`.
- Die Hosts benötigen Git, eine POSIX-Shell und `sha256sum` oder `shasum`. Git-Bundles und getrennte Patches für Index und Arbeitsverzeichnis übertragen bis zu 32 Repos mit insgesamt 256 MiB Git-Daten ohne Push. Submodule, offene Konflikte, separate Git-LFS-Objekte, andere lokale Branches und Stashes sind nicht abgedeckt. Die Workspace-Erstellung überspringt Setup-Skripte.
- Der lokale Plugin-Speicher enthält bis zu 20 Aufgaben mit jeweils bis zu zehn Stationen, darunter bis zu acht Vormerkungen. Titel, Namen, IDs, Zeiten, Prüfsummen und Vormerkstatus können vertrauliche Angaben und Pfade enthalten. Der Verlauf enthält keine Chatdateien, Patches oder Folgeaufträge.

## Fehlerbehandlung

Bei einer Änderung seit der Vorschau erneut prüfen. Bei Verbindungsabbruch zuerst das Ziel kontrollieren. Ein angelegter Workspace oder eine importierte Codex-Datei kann bereits vorhanden sein. Das Plugin lässt diese zur Kontrolle stehen. Es löscht ausschließlich seine eigens angelegten temporären Ordner mit dem Präfix `.orca-handoff-`. Ein harter Prozessabbruch kann dort Kopien von Patches und Verlaufsdaten hinterlassen. Prüfe betroffene Workspaces vor einem erneuten Lauf.

## Getesteter Stand

Version 0.2.0 wurde unter Linux mit Orca 1.4.321 getestet. Die automatisierten Tests verwenden zwei getrennte Orca-Profile, einen lokalen Modell-Testserver und einen echten Codex-App-Server. Plugin-Speicher und Desktop-Meldungen sind im Worker-Test simuliert. Ein echter Rechnerwechsel, die Zustellung durch das Betriebssystem und der sichtbare Fensterwechsel sind separat zu prüfen.
