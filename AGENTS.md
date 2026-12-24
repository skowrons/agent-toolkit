# Beiträge zu Orca Plugins

Dieses Monorepo enthält npm-Workspaces unter `plugins/*`, `mcp-servers/*` und `packages/*` sowie Skills unter `skills/*`. Schreibe die öffentliche Dokumentation auf Deutsch, sprich Leser mit „du“ an und übernimm die Bezeichnungen aus dem Panel. Verwende erfundene Beispiele ohne echte Pfade zu Nutzerprofilen, Chats, Tokens oder Kopplungsadressen.

## Dokumentation gehört zur Änderung

Prüfe bei jeder Änderung am Plugin, welche der folgenden Seiten betroffen sind. Aktualisiere sie zusammen mit Code und Tests. Beschreibe den tatsächlich ausgelieferten Stand. Halte geplante Änderungen getrennt.

| Bei Änderungen an … | Pflege unter `docs/<plugin-id>/` |
| --- | --- |
| Bedienung, Beschriftungen, Ergebnissen oder Fehlern | `user-guide.md` zeigt einen vollständigen Ablauf vom Öffnen bis zur Erfolgskontrolle, wichtige Varianten und konkrete Hilfe bei Fehlern. |
| Einstellungen, Vorgaben, Umgebung, Rechten, gespeicherten Daten oder Limits | `konfiguration.md` nennt Ort, Standardwerte, gültige Eingaben, Geltungsbereich, Lebensdauer und Folgen. Trenne Benutzereingaben von festen Grenzen. Gibt es keine eigenen Einstellungen, beschreibe Voraussetzungen und Optionen pro Vorgang. |
| Datenfluss, Protokoll, Speicherung, Abhängigkeiten oder Schutzprüfungen | `technik.md` verlinkt relevante Quellen und Tests. Erkläre pro wesentlicher Entscheidung das Problem, die gewählte Lösung und ihre Nachteile oder Grenzen. Belege das Verhalten mit Code oder Tests. Erfinde keine historischen Motive. |

- **Neues Plugin** — Verwende die ID aus `plugins/<id>/orca-plugin.json` für den Dokuordner. Lege alle drei Seiten an und verlinke sie in der [Übersicht](docs/README.md) und der [Repo-README](README.md). Prüfe bei Umbenennung oder Entfernung auch die Links und Installationsbeispiele.
- **Paket** — [Der Build](scripts/build.mjs) kopiert `plugins/<id>/README.md` ohne den Dokuordner. Halte die Kurzanleitung mit Installation, Bedienung und wichtigen Zugriffs- und Datenhinweisen eigenständig nutzbar. Nutze dort für die ausführliche Doku einen absoluten GitHub-Link. Verwende innerhalb des Repos sonst relative Links.
- **Gemeinsame Änderungen** — Pflege Installation und Freigabe in [docs/README.md](docs/README.md), Entwicklung und Build in der Repo-README. Bei Änderungen am [Runtime-Client](packages/orca-runtime-client/src/index.ts) prüfe [dessen Beschreibung](docs/runtime-client.md) und die betroffenen Seiten aller Plugins.
- **Abgleich** — Vergleiche Rechte und Einstiegspunkte mit dem Manifest, Standardwerte und Grenzen mit Panel, Protokoll und Worker. Prüfe Beispielbefehle mit den npm-Skripten und der lokalen CLI-Hilfe. Übernimm keine generierten Dateien aus `dist/`, `build/` oder `.orca/` in Git.

## Vor dem Abschluss

1. Führe für Dokuänderungen im Repo-Stamm `node --test tests/docs.test.ts` aus. Der Test prüft die Seiten für Plugins, MCP-Server und Skills sowie lokale Linkziele. Kontrolliere Inhalte, Beispiele und Diagramme zusätzlich selbst.
2. Nutze für Code- und Paketänderungen mit Node.js 24, npm 11, Git und Orca Desktop nach `npm ci` den Befehl `npm run check`. Er enthält auch den Doku-Test.
3. Führe bei Änderungen am Runtime-Client immer `npm run test:e2e` aus. Die [Integrationstests](README.md#integrationstests) benötigen zusätzlich Codex und Google Chrome. Berichte, welche Prüfungen liefen und welche offen sind.
