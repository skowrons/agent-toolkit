# Voice Calls nutzen

Ein Bot kann einen freigegebenen Kontakt anrufen, eine konkrete Frage stellen und die Antwort abholen. Mehrere Bots können sich den Server und die Anruflimits teilen. Der Server selbst überwacht keine Aufgaben. Das Ereignis und die inhaltlichen Regeln legst du im Bot fest, zum Beispiel mit dem [Front-Desk-Skill](../front-desk/user-guide.md).

## 1. Server bauen

Führe die Befehle mit Node.js 24 und npm 11 im Stammverzeichnis des Repos aus.

```sh
npm ci --workspace=mcp-servers/voice-calls
npm run check:mcp
node mcp-servers/voice-calls/build/index.js --check
```

Ohne Konfigurationsdatei läuft der Server über stdio in der Simulation. Der Kontakt heißt `owner`. Der Server baut keine externe Verbindung auf. Der Verlauf bleibt im Arbeitsspeicher. Ruhezeiten und Limits gelten auch hier. `--check` prüft die gewählte Konfiguration und die Verfügbarkeit benötigter Geheimnisse offline und beendet sich sofort.

## 2. In Orca einbinden

1. Lege unter **Settings → MCP servers → Custom server** einen lokalen stdio-Server an. Verwende als Kommando den absoluten Pfad aus `command -v node` und als erstes Argument den absoluten Pfad zu `mcp-servers/voice-calls/build/index.js`. Für die Simulation reicht das bereits.
2. Aktiviere unter **Advanced → Share one process across agents** einen gemeinsamen Prozess, wenn die Bots denselben Verlauf sehen dürfen. Richte den Server auf jedem relevanten Host ein oder verwende einen zentralen HTTP-Dienst. Siehe [MCP-Server in Orca](https://orca.dev/docs/agents/mcp-servers).
3. Aktiviere den Server unter **Tools → Your MCP servers** für die gewünschten [Orca-Bots](https://orca.dev/docs/bots/connectors#other-apps-and-tools). Gib jedem Bot eine Rückrufregel. Über stdio teilen sich alle angebundenen Bots einen Zugang mit allen konfigurierten Kontakten.

## 3. Eine Anfrage prüfen

Teste im Simulationsmodus `request_call` mit diesen Argumenten. Verwende für jede neue Anfrage eine neue UUID.

```json
{
  "request_id": "f83d2cd0-d509-4fcb-baac-07a19d804e06",
  "recipient": "owner",
  "subject": "Rückfrage zum Build",
  "objective": "Sollen wir die letzte stabile Version testen oder auf die Korrektur warten?"
}
```

Bei `simulated` war die Anfrage zulässig. `quiet_hours` bedeutet, dass die Ruhezeit greift. Ohne Konfiguration gilt 20 bis 8 Uhr UTC. Für einen Test zu jeder Tageszeit kannst du in einer privaten Kopie von [config.example.json](../../mcp-servers/voice-calls/config.example.json) im Modus `simulate` den Wert `limits.quietHours` auf `null` setzen.

Bei `simulated` merke dir die zurückgegebene `call_id`. Rufe `get_call` mit dieser ID auf. In `list_calls` muss derselbe Vorgang erscheinen. Wiederhole die Anfrage einmal mit derselben UUID und identischen Angaben. Du solltest dieselbe ID erhalten und nur einen Eintrag sehen.

## 4. Rückruf freigeben und Antwort prüfen

Richte [eigene Kontakte und den SIP-Trunk](konfiguration.md) ein. **Im Modus `live` kann schon die erste zulässige Anfrage einen kostenpflichtigen Anruf auslösen.** Stimme den Test vorher mit dem Empfänger ab. Nutze eine neue UUID und eine Frage ohne vertrauliche Angaben. Der Dienst wählt sofort. Wenn die Frage entfällt, fordere den Abbruch mit `cancel_call` an und kontrolliere das Ergebnis mit `get_call`.

| Werkzeug | Eingabe und Wirkung |
| --- | --- |
| `request_call` | `request_id`, `recipient`, `subject`, `objective` und optional `context`. Gibt eine `call_id` mit Status oder einen Sperrgrund zurück. |
| `get_call` | `call_id` liefert Status, ggf. Dauer und im ausführenden Prozess die vorübergehend verfügbare Antwort als `caller_transcript`. |
| `cancel_call` | `call_id` fordert den Abbruch an. Prüfe den Endzustand mit `get_call`. |
| `list_calls` | Die letzten Aufträge dieses Zugangs ohne Gesprächsinhalte. `limit` ist optional und liegt zwischen 1 und 100. |

Der [Live-Adapter](../../mcp-servers/voice-calls/src/live.ts) steuert den Anruf über die [OpenAI-Steuerverbindung](https://developers.openai.com/api/docs/guides/voice-server-controls). Die KI soll sich vorstellen, die Transkription erklären und um Taste **1** bitten. Erst nach diesem Tastensignal übermittelt der Server das Anliegen. Die Taste ist weder ein Identitätsnachweis noch eine fachliche Freigabe. Der Telefonassistent erhält keinen Zugriff auf die übrigen Tools des Bots.

Ein typischer Verlauf ist `dialing` → `ringing` → `answered` → `speaking` → `completed`. Auch bei `completed` kann eine Antwort fehlen. Bei `unanswered`, `cancelled`, `timed_out`, `failed` oder `unconfirmed` prüft der Bot den Vorgang im Chat. Bei ungewissem Ausgang prüfe zusätzlich den Telefonanbieter. Es gibt keine Warteschlange und keine automatische Wiederwahl.

Prüfe bei `completed`, ob `caller_transcript` eine verständliche Antwort auf die gestellte Frage enthält. Übernimm sie in den ursprünglichen Chat. Bestätige sensible Entscheidungen dort separat.

## Wenn etwas schiefgeht

| Beobachtung | Nächster Schritt |
| --- | --- |
| Der Bot sieht keine Tools | Prüfe Host, Pfad zu Node, Build und Freigabe am Bot. Starte für stdio direkt Node ohne vorgeschaltete npm-Ausgabe. |
| HTTP meldet 401 oder 403 | Prüfe den Bearer-Token und die Zieladresse. Anfragen mit Browser-Origin sind gesperrt. |
| `recipient_denied` | Wähle einen im Tool angebotenen und vom Nutzer erlaubten Alias. Prüfe bei HTTP die Kontaktliste des Zugangs. |
| `quiet_hours`, `busy`, `hour_limit` oder `day_limit` | Teile die offene Frage im Chat mit. Prüfe Zeitzone, aktive Anrufe und gemeinsame Limits. |
| `request_id_conflict` | Vergleiche die Argumente mit dem ursprünglichen Auftrag. Kläre zuerst den bisherigen Ausgang, bevor du einen neuen Anruf beauftragst. |
| `not_found` oder fehlende Antwort | Prüfe Zugang, Prozess und Aufbewahrung. Nur der ausführende Prozess kann den Antworttext liefern. |
| `unconfirmed`, `state_unavailable` oder Verbindungsabbruch | Prüfe den Verlauf und gegebenenfalls den Status beim Anbieter. Vermeide einen zweiten Anruf. Kontrolliere die Schreibrechte für das Datenverzeichnis. |

[Konfiguration](konfiguration.md) · [Technik](technik.md) · [Übersicht](../README.md)
