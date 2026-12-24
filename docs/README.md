# Plugins, MCP-Server und Skills installieren und nutzen

| Ich möchte … | Anleitung | Einstellungen und Grenzen | Umsetzung und Entscheidungen |
| --- | --- | --- | --- |
| die Auslastung meines Rechners oder Servers prüfen | [Host Monitor](host-monitor/user-guide.md) | [Hosts, Schwellwerte und Meldungen](host-monitor/konfiguration.md) | [Messverfahren und Lebensdauer](host-monitor/technik.md) |
| einen Codex-Chat auf einem anderen Host fortsetzen | [Workspace Handoff](workspace-handoff/user-guide.md) | [Projekte, Dateien und Folgeauftrag](workspace-handoff/konfiguration.md) | [Git-Transfer, Chat und Verlauf](workspace-handoff/technik.md) |
| eine Rückfrage telefonisch stellen | [Voice Calls MCP](voice-calls/user-guide.md) | [Zugänge, SIP und Limits](voice-calls/konfiguration.md) | [MCP, Gespräch und Speicherung](voice-calls/technik.md) |
| offene Entscheidungen mehrerer Agenten bündeln | [Front Desk](front-desk/user-guide.md) | [Bot-Regeln und Zugriffe](front-desk/konfiguration.md) | [Auslöser, Werkzeuge und Grenzen](front-desk/technik.md) |

## MCP-Server und Skill freigeben

- **Voice Calls** läuft als eigener Prozess. Starte [lokal über stdio](voice-calls/user-guide.md) oder verbinde mehrere Bots über [HTTP mit getrennten Zugängen](voice-calls/konfiguration.md#http-und-zugänge). Gib nur ausgewählten Bots Zugriff. Prüfe zuerst im Modus `simulate`, ob die Regeln greifen. Im Modus `live` kann jeder berechtigte Aufruf Kosten verursachen.
- **Front Desk** ist ein [Skill für deinen Bot](front-desk/user-guide.md). Kopiere oder verlinke den Skill-Ordner in das Skill-Verzeichnis des Clients. Richte Ereignis, erlaubte Projekte und Kontakt im Bot ein. Du kannst zuerst nur im Chat arbeiten und die Telefonie später freigeben.

## Installation der Orca-Plugins

Installiere jedes gewünschte Plugin einmal auf dem **Desktop, auf dem du die Seitenleiste verwendest**. Für eine erste lokale Messung mit Host Monitor genügt dieser Rechner. Für entfernte Hosts nutzt du bestehende Orca-Kopplungen. Eine reine SSH-Verbindung reicht dafür nicht.

### 1. Pakete bauen

Du brauchst Orca Desktop ab 1.4.312 mit der CLI `orca`, Git, Node.js 24 und npm 11. Öffne Orca und aktiviere bei Bedarf unter **Einstellungen → Plugins** das Plugin-System. Führe die Befehle in einem Terminal auf diesem Desktop aus. Wenn du das Repo schon hast, starte im Repo-Stamm mit `npm ci`.

```sh
git clone https://github.com/skowrons/orca-plugins.git
cd orca-plugins
npm ci
npm run build --workspace=plugins
```

Der Build erzeugt zwei eigenständige Ordner unter `dist/`. Hast du bereits einen geprüften Build, kannst du direkt dessen Plugin-Ordner verwenden. Die folgenden Beispiele beziehen sich auf das Repo-Verzeichnis.

### 2. Paket prüfen und installieren

Beide Plugins laufen als `trusted-worker` mit den Rechten deines Benutzerkontos. Prüfe Quelle, Paketinhalt und angeforderte Zugriffe, bevor du den jeweiligen Build freigibst.

**Host Monitor** liest den Workspace-Kontext und führt Systemabfragen aus. Auf sichtbaren gekoppelten Hosts kann er ein Hintergrundterminal starten. [Details zum Zugriff](host-monitor/konfiguration.md)

```sh
orca plugin inspect ./dist/host-monitor --json
orca plugin install ./dist/host-monitor --json
```

**Workspace Handoff** liest Chat- und Git-Daten und kann am Ziel Workspaces und Chats anlegen sowie eine Nachricht an Codex senden. [Details zum Zugriff](workspace-handoff/konfiguration.md)

```sh
orca plugin inspect ./dist/workspace-handoff --json
orca plugin install ./dist/workspace-handoff --json
```

Bei `approval_required` wartet Orca auf deine Freigabe. Prüfe die aufgeführten Rechte und den Fingerabdruck. Wenn du dem Paket vertraust, führe den von Orca ausgegebenen Befehl mit `--approve` für genau diesen Build aus. Bei `approval_stale` prüfe den aktuellen Build erneut.

### 3. Panel öffnen und prüfen

Öffne einen Workspace in Orca. Wähle rechts in der Seitenleiste **Host Monitor** oder **Workspace Handoff**.

- Im [Host Monitor](host-monitor/user-guide.md) sollte nach der ersten Messung die Karte **Lokal** Werte zeigen.
- Bei [Workspace Handoff](workspace-handoff/user-guide.md) siehst du die Hostauswahl oder deine **Aufgaben**. **Zweiten Host verbinden** bedeutet, dass noch eine Kopplung fehlt.

Fehlt das Panel, prüfe mit `orca plugin list --json` den Status und den Plugin-Schlüssel. Die hier gebauten Ordner haben die Schlüssel `local.host-monitor` und `local.workspace-handoff`.

| Status | Nächster Schritt |
| --- | --- |
| `running` oder `idle` | Öffne das Panel bei Bedarf per CLI, etwa mit `orca plugin open local.host-monitor --json`. |
| `pending` | Prüfe die ausstehende Freigabe. |
| `disabled` | Prüfe in den Plugin-Einstellungen, ob das Plugin aktiviert ist. |
| `errored` | Lies das Protokoll, etwa mit `orca plugin logs local.workspace-handoff --json`. Prüfe vor dem Teilen, ob es vertrauliche Angaben enthält. |
| `invalid` | Prüfe den Plugin-Ordner erneut mit `orca plugin inspect` und beachte die gemeldeten Fehler. |

## Aktualisieren

Bei einer Installation aus einem Ordner kopiert Orca die Dateien. Baue nach einer Änderung am Quellcode das Projekt im ursprünglichen Verzeichnis erneut. Prüfe den neuen Build und aktualisiere das gewünschte Plugin. Für Host Monitor geht das so.

```sh
npm run build --workspace=plugins
orca plugin inspect ./dist/host-monitor --json
orca plugin update local.host-monitor --json
```

Für Workspace Handoff verwende `./dist/workspace-handoff` und `local.workspace-handoff`. Prüfe eine erneute Freigabe wie bei der Installation.

[Zurück zum Repository](../README.md) · [Gemeinsamer Runtime-Client](runtime-client.md) · [Regeln für Beiträge zur Doku](../AGENTS.md)
