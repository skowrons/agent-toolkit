# Wie Voice Calls Anrufe steuert

## Vom Bot zur Rufnummer

Der [Einstiegspunkt](../../mcp-servers/voice-calls/src/index.ts) prüft beim Start die [Konfiguration](../../mcp-servers/voice-calls/src/config.ts). Er lädt die SIP- und OpenAI-Zugangsdaten nur im Live-Modus. Bei `--check` endet das Programm vor dem Öffnen von Datenbank und Server. Damit kannst du eine Installation ohne Anruf prüfen. Erreichbarkeit, Kontostand und SIP-Kompatibilität bleiben offen.

Der [MCP-Server](../../mcp-servers/voice-calls/src/mcp.ts) trennt den Eingang vom Telefonanschluss. Ein Bot sieht die Kontaktaliase seines Zugangs. Die Zielnummer löst erst der Server aus seiner lokalen Konfiguration auf. Ein Tool-Aufruf kann keine andere Nummer, keinen eigenen Trunk und keine Ausnahme von einem Limit angeben. Ob der Anlass wichtig genug ist, entscheidet der Bot nach seinen [Rückrufregeln](../front-desk/konfiguration.md).

| Zugang | Zuordnung | Grenze |
| --- | --- | --- |
| stdio | Ein lokaler Zugang mit allen Kontakten. Mehrere Prozesse können dieselbe SQLite-Datei verwenden. | Jeder Prozess hat einen eigenen Antwortspeicher. Bots mit demselben Zugang können den gemeinsamen Verlauf lesen. |
| Streamable HTTP | Jeder POST an `/mcp` erhält nach Tokenprüfung einen eigenen MCP-Transport. Der konfigurierte Name bestimmt den Zugriff auf den Verlauf. | Wer den Token besitzt, hat die Rechte des Zugangs. Anfragen mit Browser-Origin sind gesperrt. TLS muss außerhalb des Dienstes eingerichtet werden. |

Die [Transporttests](../../mcp-servers/voice-calls/tests/transport.test.ts) verwenden echte MCP-Clients über stdio und lokales HTTP. Sie prüfen unter anderem fehlende Tokens, fremde Aufträge und das gemeinsame Stundenlimit.

## Reservieren vor dem Wählen

Zwei Prozesse können gleichzeitig um einen Anruf bitten. [Calls](../../mcp-servers/voice-calls/src/calls.ts) verwendet deshalb eine SQLite-Transaktion mit `BEGIN IMMEDIATE`. Sie prüft zuerst frühere Reservierungen desselben Zugangs für die `request_id`. Stimmen Alias, Betreff, Frage und Kontext im Hash überein, kommt der bestehende Vorgang zurück. Eine abweichende Anfrage mit derselben UUID ergibt `request_id_conflict`.

Für einen neuen Auftrag prüft der Dienst Ruhezeit, laufende Anrufe und rollende Limits. Er speichert die Reservierung vor dem ersten Anbieteraufruf. Auch ein Absturz unmittelbar danach kann daher einen Platz und Kontingent belegen. Das schützt vor einem zweiten kostenpflichtigen Wählversuch bei verloren gegangener Antwort. Der Schutz endet mit der Löschung des Eintrags und gilt pro Zugang und Anfrage-ID. Zwei verschiedene Bots mit eigenen IDs können dieselbe Frage zeitversetzt erneut stellen.

Bei einem unklaren Ausgang sperrt der Server den Platz ab der Reservierung für 125 Minuten. Die Frist berücksichtigt die [SIP-Zeitgrenzen](https://developers.openai.com/api/docs/guides/voice-sip) und einen Puffer. Nach Fristablauf markiert der nächste Zugriff eine verwaiste Reservierung als `unconfirmed`. Getrennte Datenbanken zählen unabhängig. Die [Tests der Anrufverwaltung](../../mcp-servers/voice-calls/tests/calls.test.ts) prüfen Konkurrenz, Neustarts, Abbruch, Zeitzonen und Aufbewahrung.

## Gespräch und Antwort

1. Der [Live-Adapter](../../mcp-servers/voice-calls/src/live.ts) erstellt einmalig per `POST /v1/live/sessions` die Sitzung mit SIP-Ziel, Trunk und neutraler Begrüßung. Die Sprache läuft zwischen Telefonanbieter und OpenAI. Die [Steuerverbindung](https://developers.openai.com/api/docs/guides/voice-server-controls) nutzt die Session-ID der Antwort.
2. Der Adapter wertet die Anrufereignisse aus und ignoriert wiederholte Ereignis-IDs. Erst auf `transport.answered` und danach `transport.dtmf.received` mit Taste 1 folgen die Angaben des Bots. Das hält Projektdetails von einer gewöhnlichen Mailbox fern. Auch eine andere Person am Telefon kann die Taste drücken.
3. Der Adapter ordnet eingehende Transkriptfragmente ab Tastendruck nach Startzeit. Bei mehr als 32.000 Zeichen verwirft er den Text und fordert den Abbruch an. Nur der anrufende Prozess hält eine Antwort vorübergehend im Speicher. Ein HTTP-Webhook erhält ausschließlich ID und Status. Er ist unsigniert und wird bei Fehlern nicht wiederholt.
4. Bei einem Abbruch im eigenen Prozess signalisiert ein `AbortController` das Auflegen. Andere Prozesse setzen eine Markierung in SQLite, die der laufende Auftrag alle 500 Millisekunden prüft. Auch Zeitlimits und der Verlust der Steuerverbindung können einen Auflegeversuch auslösen. Bei fehlender Bestätigung kann der Status ungewiss bleiben.

Die [Adaptertests](../../mcp-servers/voice-calls/tests/live.test.ts) simulieren die HTTP-Antworten und verwenden einen lokalen WebSocket. Sie prüfen die Tastensperre, Zeitgeber, Ereignisreihenfolge und Verbindungsabbrüche. Sie sagen nichts über die Audioqualität oder die Zustellung von Tastentönen eines bestimmten Trunks aus.

## Weitere Telefonanbieter

Ein kompatibler SIPS-Trunk lässt sich über die Konfiguration wechseln. Für eine andere Telefon-API ist `Dialer` in [calls.ts](../../mcp-servers/voice-calls/src/calls.ts) die Schnittstelle für Auftrag, Abbruchsignal, Fortschritt und Ergebnis. Ein weiterer Adapter braucht eine eigene Konfigurationsprüfung und Auswahl beim Start. Derzeit ist nur GPT-Live mit ausgehendem SIP implementiert.

[Anleitung](user-guide.md) · [Konfiguration](konfiguration.md) · [Übersicht](../README.md)
