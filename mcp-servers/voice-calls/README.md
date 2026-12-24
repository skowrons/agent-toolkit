# Voice Calls MCP

Ein Bot kann einen freigegebenen Kontakt über GPT-Live und SIP anrufen, eine konkrete Frage stellen und die Antwort abholen. Du legst die Rückrufregel und das auslösende Ereignis im Bot fest. Der Server beginnt in der Simulation.

[Anleitung, Konfiguration und Technik auf GitHub](https://github.com/skowrons/orca-plugins/blob/master/docs/voice-calls/user-guide.md)

## Schnellstart

Verwende Node.js 24 und npm 11. Im Stammverzeichnis des Monorepos kannst du den Server separat bauen und prüfen.

```sh
npm ci --workspace=mcp-servers/voice-calls
npm run check:mcp
node mcp-servers/voice-calls/build/index.js --check
```

Mit `npm pack --workspace=mcp-servers/voice-calls` erstellst du ein eigenständiges npm-Archiv. Installiere es in einem eigenen Projekt mit `npm install ./skowrons-voice-calls-mcp-0.1.0.tgz` und prüfe es dort mit `./node_modules/.bin/voice-calls-mcp --check`. Der Check liest Konfiguration und benötigte Geheimnisse offline und beendet sich sofort.

## In Orca einbinden

1. Lege unter **Settings → MCP servers → Custom server** einen stdio-Server an. Verwende den absoluten Pfad zu Node als Kommando und den absoluten Pfad zu `mcp-servers/voice-calls/build/index.js` als Argument. Beim installierten Archiv genügt der absolute Pfad zum Kommando `voice-calls-mcp`.
2. Aktiviere den Server unter **Tools → Your MCP servers** für die gewünschten Bots. Über stdio teilen sie sich Kontakte und Zugang. **Share one process across agents** hält auch vorübergehende Antworten im selben Prozess verfügbar.
3. Prüfe, dass die Beschreibung von `request_call` den Modus `simulate` nennt. Fordere den Bot auf, für `owner` eine Rückfrage zu simulieren, die `call_id` zu nennen und sie mit `get_call` zu prüfen. Bei `simulated` war die Anfrage zulässig. `quiet_hours` meldet die Ruhezeit, standardmäßig von 20 bis 8 Uhr UTC.

`request_call` benötigt eine neue UUID als `request_id`, den Kontaktalias als `recipient`, einen Betreff als `subject` und die Frage als `objective`. Kontext ist optional. Bei verlorener Antwort verwendest du dieselbe UUID und identische Angaben. `list_calls` zeigt den Verlauf. Mit `cancel_call` forderst du den Abbruch an. Prüfe anschließend den Status mit `get_call`.

## Eigene Konfiguration

Kopiere `config.example.json` aus dem Paket in ein privates Verzeichnis. Übergib `--config` und den absoluten Dateipfad oder setze `VOICE_CALLS_CONFIG`. Für HTTP mit getrennten Kontakten und Verläufen ergänze `--http`, setze für den Beispielzugang einen zufälligen `VOICE_DESK_TOKEN` mit mindestens 32 Zeichen und nutze `http://127.0.0.1:8787/mcp` mit Bearer-Token. Verwende für entfernte Zugriffe einen geschützten Tunnel oder HTTPS.

**Im Modus `live` können kostenpflichtige Anrufe entstehen.** Ersetze Beispielnummern und SIPS-Trunk. Hinterlege `OPENAI_API_KEY`, `SIP_USERNAME` und `SIP_PASSWORD` im Serverprozess oder verwende die jeweilige Variable mit dem Zusatz `_FILE`. Schütze die Konfiguration, prüfe sie mit `--check` und starte den Dienst neu. Halte Zugangsdaten aus dem Bot-Prompt und dem Repo heraus.

OpenAI erhält Zielnummer und SIP-Zugangsdaten zum Verbindungsaufbau. Stimme Telefonie und Transkription vorab mit dem Empfänger ab. Erst nach Taste **1** übermittelt der Server das Anliegen. Prüfe sensible Entscheidungen separat im Chat. Standardmäßig teilen sich alle Zugänge einer Datenbank einen Versuch pro Stunde und vier pro 24 Stunden. Der Dienst hält Antworttext 30 Minuten im Prozess und Live-Metadaten sieben Tage in SQLite. Client und Anbieter können eigene Verläufe führen.
