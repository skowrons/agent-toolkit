# Orca Plugins

Dieses Monorepo enthält lokale Erweiterungen für Orca. Workspace Handoff übergibt einen Codex-Chat mit dem Arbeitsstand seiner Git-Repositories an einen gekoppelten Host und merkt sich den Rückweg.

| Pfad | Inhalt |
| --- | --- |
| [plugins/host-monitor](plugins/host-monitor/README.md) | CPU, RAM, Laufwerke und Prozesse lokaler und gekoppelter Hosts in der rechten Seitenleiste |
| [plugins/workspace-handoff](plugins/workspace-handoff/README.md) | Codex-Übergabe, Verlauf, Vormerkungen und Vergleich beider Git-Stände |
| [packages/orca-runtime-client](packages/orca-runtime-client/src/index.ts) | Zugriff auf die installierte Orca-Runtime und die bestehenden Kopplungen |
| [tests](tests) | Git-Tests und isolierte Tests mit echten Orca- und Codex-Prozessen |
| [scripts](scripts) | Build für Worker-Plugins |

## Start

Die Entwicklung benötigt Node.js 24, npm 11, Git und Orca Desktop ab 1.4.312. Die Befehle im Repo verwenden die CLI `orca`. Auf dem Zielhost braucht das Plugin keinen eigenen Dienst.

```sh
npm ci
npm run check
```

`npm run check` erzeugt die lokalen Orca-Typen, prüft TypeScript, baut alle registrierten Plugin-Workspaces, führt die Tests aus und lässt Orca Panel und Paket prüfen. Das installierbare Verzeichnis ist `dist/workspace-handoff`. Für die [Einrichtung](plugins/workspace-handoff/README.md#installation) muss nur der Rechner mit der Orca-Seitenleiste das Plugin laden.

## Integrationstests

```sh
npm run test:e2e
```

Für die Integrationstests werden `codex` und Google Chrome benötigt. Die Testdateien laufen nacheinander, weil jedes isolierte Orca-Profil temporären Speicher für eine eigene Runtime benötigt. Der Host Monitor wird mit einem gekoppelten Loopback-Server und in zwei Panelbreiten mit einer simulierten Orca-Bridge geprüft. Die Handoff-Tests legen eigene temporäre Home-Verzeichnisse, Git-Repositories, zwei Loopback-Server pro Test und ein isoliertes Pairing an. Codex nutzt einen lokalen HTTP-Testserver mit festen Antworten. Die Tests prüfen auch den Inhalt der nächsten Modellanfrage. Ein produktives Modell, persönliche Logins und echte Repos werden dazu nicht benötigt.

Bei Änderungen am Runtime-Client immer die Integrationstests ausführen. Er greift auf interne, versionsabhängige Module der installierten Orca-App zu. Der Worker hängt zur Laufzeit nur von Orca und eingebauten Node-Modulen ab.

## Weitere Plugins

`plugins/*` und `packages/*` sind npm-Workspaces. Jedes Plugin besitzt sein eigenes Manifest und eigene npm-Skripte. Für eine neue Erweiterung mit Worker und Panel kann `plugins/workspace-handoff/package.json` als Vorlage dienen. `scripts/build.mjs` bündelt `src/worker.ts` nach `build/worker.mjs` und kopiert das Manifest, die Anleitung und die Panelquellen ins Ausgabeverzeichnis. Weitere Paneldateien müssen beim Packaging berücksichtigt werden.

`npm run format` formatiert den Quellcode. Generierte Orca-Typen, Worker-Bundles und fertige Pakete bleiben außerhalb von Git.
