# Orca Plugins

Zwei Erweiterungen für die rechte Seitenleiste von Orca Desktop. Beide verwenden die vorhandenen Orca-Kopplungen. Nur der Desktop mit der Seitenleiste braucht das Plugin.

**[Plugins installieren und öffnen](docs/README.md)** · [Gemeinsamer Runtime-Client](docs/runtime-client.md) · [Doku pflegen](AGENTS.md)

| Plugin | Wofür? | Dokumentation |
| --- | --- | --- |
| [Host Monitor](plugins/host-monitor/README.md) | CPU, RAM, Laufwerke und Prozesse lokal und auf gekoppelten Hosts beobachten | [Anleitung](docs/host-monitor/user-guide.md) · [Konfiguration](docs/host-monitor/konfiguration.md) · [Technik](docs/host-monitor/technik.md) |
| [Workspace Handoff](plugins/workspace-handoff/README.md) | Einen Codex-Chat samt Git-Arbeitsstand übertragen, die Rückgabe vormerken und beide Stände vergleichen | [Anleitung](docs/workspace-handoff/user-guide.md) · [Konfiguration](docs/workspace-handoff/konfiguration.md) · [Technik](docs/workspace-handoff/technik.md) |

## Entwicklung

Die Entwicklung benötigt Node.js 24, npm 11, Git und Orca Desktop ab 1.4.312. Die Befehle im Repo verwenden die CLI `orca`. Auf dem Zielhost braucht das Plugin keinen eigenen Dienst.

```sh
npm ci
npm run check
```

`npm run check` erzeugt die lokalen Orca-Typen, prüft TypeScript, baut alle registrierten Plugin-Workspaces, führt die [Tests](tests) aus und lässt Orca Panels und Pakete prüfen. Die installierbaren Verzeichnisse sind `dist/host-monitor` und `dist/workspace-handoff`. Für reine Dokuänderungen genügt `node --test tests/docs.test.ts` zur Prüfung der Struktur und der lokalen Linkziele.

## Integrationstests

```sh
npm run test:e2e
```

Für die Integrationstests werden `codex` und Google Chrome benötigt. Die Testdateien laufen nacheinander, weil jedes isolierte Orca-Profil temporären Speicher für eine eigene Runtime benötigt. Der Host Monitor wird mit einem gekoppelten Loopback-Server und in zwei Panelbreiten mit einer simulierten Orca-Bridge geprüft. Die Handoff-Tests legen eigene temporäre Home-Verzeichnisse, Git-Repositories, zwei Loopback-Server pro Test und ein isoliertes Pairing an. Codex nutzt einen lokalen HTTP-Testserver mit festen Antworten. Die Tests prüfen auch den Inhalt der nächsten Modellanfrage. Ein produktives Modell, persönliche Logins und echte Repos werden dazu nicht benötigt.

Bei Änderungen am Runtime-Client immer die Integrationstests ausführen. Er greift auf interne, versionsabhängige Module der installierten Orca-App zu. Der Worker hängt zur Laufzeit nur von Orca und eingebauten Node-Modulen ab.

## Weitere Plugins

`plugins/*` und `packages/*` sind npm-Workspaces. Jedes Plugin besitzt sein eigenes Manifest und eigene npm-Skripte. Für eine neue Erweiterung mit Worker und Panel kann [Workspace Handoff](plugins/workspace-handoff/package.json) als Vorlage dienen. [Das Build-Skript](scripts/build.mjs) bündelt `src/worker.ts` nach `build/worker.mjs` und kopiert das Manifest, die Paket-README und die benötigten Paneldateien ins Ausgabeverzeichnis. Berücksichtige weitere Paneldateien beim Packaging und lege die drei [Dokuseiten pro Plugin](AGENTS.md) an.

`npm run format` formatiert den Quellcode. Generierte Orca-Typen, Worker-Bundles und fertige Pakete bleiben außerhalb von Git.
