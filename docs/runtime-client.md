# Wie die Plugins Orca-Hosts erreichen

[Dokumentation](README.md) · [Host Monitor](host-monitor/technik.md) · [Workspace Handoff](workspace-handoff/technik.md)

Beide Worker verwenden [`@skowrons/orca-runtime-client`](../packages/orca-runtime-client/src/index.ts). Der Client kapselt die Verbindung zur installierten Orca-Runtime. Die Plugins bestimmen selbst, welche Methoden sie aufrufen und wie sie die Antworten prüfen.

```mermaid
flowchart LR
    M[Host Monitor] --> F[orcaFleet]
    H[Workspace Handoff] --> F
    F --> P[Orca-Profil und Kopplungen]
    F --> C[RuntimeClient]
    C --> L[Lokale Runtime]
    C --> R[Gekoppelte Runtime]
    F -->|Native Chat-Methoden| S[Orca-Socket mit Chat-Fähigkeiten]
    S --> R
```

## Verbindungsaufbau

1. **Installation finden.** Beim ersten Zugriff erzeugt der Worker eine `Fleet`. `runtimeRoot()` sucht in Orcas Ressourcen, unter anderem relativ zur ausführbaren Datei und zu einem vorhandenen absoluten `ORCA_CLI_COMMAND`. Gesucht wird `app.asar.unpacked/out/cli/runtime/client.js`. Der Client lädt die dazugehörigen Module der installierten App.
2. **Hosts auflisten.** `hosts()` liefert zuerst `local`, dann die im Desktop-Profil gespeicherten Umgebungen mit ID und Anzeigename. Die Liste sagt noch nichts über die aktuelle Erreichbarkeit aus. Tests können ein eigenes Profil an `orcaFleet(profile)` übergeben.
3. **Ziel auflösen.** `connect(id)` prüft die ID erneut gegen die Liste. Explizite `null`-Argumente beim Erzeugen des `RuntimeClient` verhindern, dass `ORCA_PAIRING_CODE` oder `ORCA_ENVIRONMENT` aus der Shell lokale Aufrufe umleiten.
4. **Anfrage senden.** `Runtime.call()` delegiert lokale und gewöhnliche entfernte Anfragen an den Orca-Client. Für entfernte Methoden unter `agentSession.`, `aiVault.` und `session.tabs.` meldet der Adapter über die aufgelöste Verbindung zusätzliche Chat-Fähigkeiten an. Beide Wege verwenden ein Zeitlimit von 45 Sekunden pro Runtime-Aufruf.

## Entscheidungen und Folgen

| Entscheidung | Nutzen | Grenze |
| --- | --- | --- |
| Vorhandene Kopplungen und Orcas Transport verwenden | Orca verwaltet die Verbindung und ihre Zugangsdaten. Auf dem Ziel entfällt ein zusätzlicher Plugin-Dienst. | Nur im Profil bekannte Orca-Hosts stehen zur Wahl. |
| Interne Module an einer Stelle laden | Beide Plugins teilen die Auflösung von Installation und Profil. Das [Build-Skript](../scripts/build.mjs) bündelt den Adapter mit dem Worker. | Pfade, RPC-Formate und Fähigkeiten hängen von der installierten Orca-Version ab. Ein erfolgreicher Typecheck belegt keine Laufzeitkompatibilität. |
| Zusätzliche Fähigkeiten nur für entfernte Chat-Methoden anmelden | Die normale CLI-Verbindung kündigt die für native Sitzungen benötigten Fähigkeiten nur bei bestimmten Agentenaufrufen an. Der gesonderte Aufruf ermöglicht die Wiederaufnahme des Chats. | Beide Runtimes müssen die benötigten Funktionen unterstützen. Handoff prüft das vor der Übergabe. |

Die Manifeste deklarieren die Zugriffe auf die Plugin-API. Ein `trusted-worker` kann darüber hinaus Node-Module und den internen Client unter dem Benutzerkonto verwenden. Darum beschreiben die Konfigurationsseiten auch die tatsächlich ausgeführten Befehle und die betroffenen Daten.

## Nach Änderungen prüfen

Führe im Repo-Stamm `npm run check` und bei Änderungen am Runtime-Client immer `npm run test:e2e` aus. Die [Testumgebung](../tests/fixture.ts) startet isolierte Profile und lokale Server. [Host Monitor](../tests/monitor.e2e.ts) prüft unter anderem die Freigabe des Terminals. [Handoff](../tests/roundtrip.e2e.ts) prüft den Chatverlauf über zwei Runtimes, der [Worker-Test](../tests/worker.e2e.ts) die gespeicherte Kopplung. Voraussetzungen stehen in der [Entwicklungsanleitung](../README.md#integrationstests).
