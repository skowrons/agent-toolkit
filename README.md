# Orca Plugins, MCP-Server und Skills

Hier findest du zwei Plugins für die Seitenleiste von Orca Desktop, einen eigenständigen MCP-Server für Rückrufe und einen Skill für die Koordination mehrerer Agenten. Du kannst jede Komponente einzeln nutzen.

**[Installation und Freigabe](docs/README.md)** · [Gemeinsamer Runtime-Client](docs/runtime-client.md) · [Doku pflegen](AGENTS.md)

| Komponente | Wofür? | Dokumentation |
| --- | --- | --- |
| [Host Monitor](plugins/host-monitor/README.md) | CPU, RAM, Laufwerke und Prozesse lokal und auf gekoppelten Hosts beobachten | [Anleitung](docs/host-monitor/user-guide.md) · [Konfiguration](docs/host-monitor/konfiguration.md) · [Technik](docs/host-monitor/technik.md) |
| [Workspace Handoff](plugins/workspace-handoff/README.md) | Einen Codex-Chat samt Git-Arbeitsstand übertragen, die Rückgabe vormerken und beide Stände vergleichen | [Anleitung](docs/workspace-handoff/user-guide.md) · [Konfiguration](docs/workspace-handoff/konfiguration.md) · [Technik](docs/workspace-handoff/technik.md) |
| [Voice Calls MCP](mcp-servers/voice-calls/README.md) | Rückfragen per GPT-Live und SIP stellen, getrennte Bot-Zugänge und gemeinsame Anruflimits nutzen | [Anleitung](docs/voice-calls/user-guide.md) · [Konfiguration](docs/voice-calls/konfiguration.md) · [Technik](docs/voice-calls/technik.md) |
| [Front Desk](skills/front-desk/SKILL.md) | Offene Entscheidungen bündeln und vereinbarte Rückrufregeln anwenden | [Anleitung](docs/front-desk/user-guide.md) · [Konfiguration](docs/front-desk/konfiguration.md) · [Technik](docs/front-desk/technik.md) |

## Rückrufe ausprobieren

Starte mit der [Simulation ohne Zugangsdaten](docs/voice-calls/user-guide.md) und gib einem Bot den [Front-Desk-Skill](docs/front-desk/user-guide.md). Du bestimmst im Bot, welches Ereignis ihn startet und bei welchen Fragen er anrufen darf. Voice Calls prüft erlaubte Kontakte, Ruhezeiten und Limits. Erst im ausdrücklich gewählten Live-Modus kann ein Anruf ausgelöst werden.

## Entwicklung

Verwende Node.js 24, npm 11 und Git. Für die Plugins und die Gesamtprüfung brauchst du zusätzlich Orca Desktop ab 1.4.312 mit der CLI `orca`.

```sh
npm ci
npm run check
```

`npm run check` erzeugt die lokalen Orca-Typen, prüft TypeScript, baut Plugins und MCP-Server, führt die [Tests](tests) aus und lässt Orca Panels und Pakete prüfen. Die installierbaren Verzeichnisse sind `dist/host-monitor` und `dist/workspace-handoff`. Der Server liegt unter `mcp-servers/voice-calls/build/`. Für reine Dokuänderungen genügt `node --test tests/docs.test.ts` zur Prüfung der Struktur und der lokalen Linkziele.

Einzelne Bereiche prüfst du mit `npm run check:plugins`, `npm run check:mcp` und `npm run check:skills`. Die letzten beiden Befehle laufen ohne Orca. Die [CI](.github/workflows/check.yml) wählt die betroffenen Bereiche aus und prüft die Dokumentation auch bei reinen Textänderungen.

## Integrationstests

```sh
npm run test:e2e
```

Für die Integrationstests brauchst du `codex` und Google Chrome. Alternativ kannst du `ORCA_TEST_BROWSER` auf den absoluten Pfad einer Chromium-Binärdatei setzen. Bei einer Orca-Installation außerhalb der Standardpfade verweist `ORCA_CLI_COMMAND` auf die CLI unter `resources/bin/`.

Die Testdateien laufen nacheinander, weil jedes isolierte Orca-Profil temporären Speicher für eine eigene Runtime benötigt. Der Host Monitor wird mit einem gekoppelten Loopback-Server und in zwei Panelbreiten mit einer simulierten Orca-Bridge geprüft. Die Handoff-Tests legen eigene temporäre Home-Verzeichnisse, Git-Repositories, zwei Loopback-Server pro Test und ein isoliertes Pairing an. Codex nutzt einen lokalen HTTP-Testserver mit festen Antworten. Die Tests prüfen auch den Inhalt der nächsten Modellanfrage. Ein produktives Modell, persönliche Logins und echte Repos werden dazu nicht benötigt.

Bei Änderungen am Runtime-Client immer die Integrationstests ausführen. Er greift auf interne, versionsabhängige Module der installierten Orca-App zu. Der Worker hängt zur Laufzeit nur von Orca und eingebauten Node-Modulen ab.

## Weitere Komponenten

`plugins/*`, `mcp-servers/*` und `packages/*` sind npm-Workspaces mit eigenen Versionen. Mit `npm pack --workspace=mcp-servers/voice-calls` erstellst du ein eigenständig installierbares Archiv. Skills liegen unter `skills/<name>/SKILL.md` und tragen ihre Version in `metadata.version`. Private Konfiguration, Rufnummern und Zugangsdaten gehören außerhalb des Repos.

Jedes Plugin besitzt sein eigenes Manifest und eigene npm-Skripte. Für eine neue Erweiterung mit Worker und Panel kann [Workspace Handoff](plugins/workspace-handoff/package.json) als Vorlage dienen. [Das Build-Skript](scripts/build.mjs) bündelt `src/worker.ts` nach `build/worker.mjs` und kopiert das Manifest, die Paket-README und die benötigten Paneldateien ins Ausgabeverzeichnis. Berücksichtige weitere Paneldateien beim Packaging und lege die drei [Dokuseiten pro Plugin](AGENTS.md) an.

`npm run format` formatiert den Quellcode. Generierte Orca-Typen, Worker-Bundles und fertige Pakete bleiben außerhalb von Git.
