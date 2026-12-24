# Voice Calls konfigurieren

## Konfiguration außerhalb des Repos

Baue den Server wie in der [Anleitung](user-guide.md) beschrieben. Kopiere danach die [Beispieldatei](../../mcp-servers/voice-calls/config.example.json) aus dem Repo-Stamm in ein privates Verzeichnis. Die folgenden Befehle lassen eine vorhandene Konfiguration unverändert.

```sh
umask 077
mkdir -p "$HOME/.config/voice-calls"
export VOICE_CALLS_CONFIG="$HOME/.config/voice-calls/voice-calls.json"
cp -n mcp-servers/voice-calls/config.example.json "$VOICE_CALLS_CONFIG"
node mcp-servers/voice-calls/build/index.js --config "$VOICE_CALLS_CONFIG" --check
```

Übergib dem stdio-Client zwei weitere Argumente, `--config` und den absoluten Dateipfad. Alternativ liest der Server die Variable `VOICE_CALLS_CONFIG`. Bei Änderungen den Prozess neu starten. Die Felder mit der Endung `Env` enthalten die **Namen** von Umgebungsvariablen. Für jedes Geheimnis kannst du auch eine Datei angeben, z. B. `OPENAI_API_KEY_FILE` anstelle von `OPENAI_API_KEY`. Setze nur eine Quelle pro Wert.

Die Konfiguration ist eine JSON-Datei. Der Pfad hinter `--config` hat Vorrang vor `VOICE_CALLS_CONFIG`. Unbekannte Felder und ungültige Werte verhindern den Start. Verwende die Vorgaben aus der folgenden Tabelle, wenn du Felder weglässt.

| Feld | Vorgabe | Eingaben und Wirkung |
| --- | --- | --- |
| `mode` | `simulate` | `simulate` verwendet einen flüchtigen Verlauf ohne Webhooks. `live` benötigt Kontakte und SIP. |
| `contacts` | leeres Objekt | Aliase beginnen mit einem Kleinbuchstaben, danach sind Kleinbuchstaben, Ziffern, Unterstriche und Bindestriche erlaubt. Höchstens 48 Zeichen. Die Nummer beginnt mit `+` und hat 7 bis 15 Ziffern, die erste ist größer als null. Ohne Kontakte kennt die Simulation nur `owner`. |
| `voice.model`, `voice.voice`, `voice.language` | `gpt-live-1.1`, `marin`, `Deutsch` | Je 1 bis 64 Zeichen. Der Anbieter muss Modell und Stimme unterstützen. |
| `sip.providerUrl`, `sip.callerNumber` | keine | SIPS-Adresse mit Hostnamen, optionalem Port und optionalem `;transport=tcp`. Für die Absendernummer gilt das Format der Kontakte. |
| `voice.apiKeyEnv`, `sip.usernameEnv`, `sip.passwordEnv` | `OPENAI_API_KEY`, `SIP_USERNAME`, `SIP_PASSWORD` | Jeder Variablenname besteht aus 1 bis 80 Großbuchstaben, Ziffern oder Unterstrichen und beginnt mit einem Buchstaben oder Unterstrich. Das gilt auch für Token und Webhook. |
| `stateDir` | siehe [Speicherung](#speicherung) | Absolutes Verzeichnis für die Live-Datenbank. Der Dienst braucht Schreibzugriff. |

## HTTP und Zugänge

Ohne `--http` gilt stdio mit allen Kontakten. HTTP braucht mindestens einen Eintrag in `http.clients`. `http.host` ist eine IPv4-Adresse, standardmäßig `127.0.0.1`. `http.port` liegt zwischen 1 und 65535, standardmäßig 8787. Zugangsnamen folgen den Aliasregeln. Jeder Zugang benötigt mindestens einen bekannten Kontakt und einen eigenen Token mit 32 bis 512 Zeichen aus Buchstaben, Ziffern und `._~+/=-`.

Lege für jeden Zugang unter `http.clients` einen eindeutigen Namen, eine eigene Tokenvariable und die erlaubten Kontaktaliase in `recipients` fest. Erzeuge für das Beispiel einen zufälligen Token und starte den Dienst lokal.

```sh
export VOICE_DESK_TOKEN="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
node mcp-servers/voice-calls/build/index.js --http --check
node mcp-servers/voice-calls/build/index.js --http
```

Richte im Client Streamable HTTP mit `http://127.0.0.1:8787/mcp` und `Authorization: Bearer <Token>` ein. Verwende für den Dauerbetrieb einen privaten Secret Store oder eine geschützte Env-Datei. Der Server verarbeitet POST-Anfragen ohne Browser-Origin. Für weitere Hosts sichere den Zugang mit einem Tunnel oder HTTPS ab. Der Server bietet selbst kein TLS an.

Zwei Zugänge mit verschiedenen Namen sehen getrennte Verläufe. Ein neuer Token für denselben Namen erhält Zugriff auf dessen bisherigen Verlauf. Für gemeinsame Limits über Hosts hinweg verbinde die Clients mit derselben Instanz. Ein getrennter Datenbestand hat eigene Limits.

Optional kann `http.clients.desk.webhookEnv` auf den Variablennamen einer privaten HTTPS-Webhook-URL zeigen. Nach einem Live-Versuch sendet der Server einmalig `{"call_id":"…","status":"…"}` als JSON an diesen Zugang. Das Ziel muss den Bot selbst aufwecken. Der POST ist unsigniert. Behandle ihn als Hinweis und lade das Ergebnis über `get_call`. Ohne Webhook fragt der Bot den Status selbst ab.

## Echte Anrufe einschalten

**Im Modus `live` kann ein zulässiger Tool-Aufruf sofort einen kostenpflichtigen Anruf auslösen.** Prüfe zuerst die Regeln in der Simulation.

1. Hinterlege die erlaubten Zielnummern unter `contacts` und die eigene Absenderrufnummer unter `sip.callerNumber` im E.164-Format. Setze `sip.providerUrl` auf den eigenen öffentlichen SIPS-Trunk. Er muss die [Anforderungen von GPT-Live für SIP](https://developers.openai.com/api/docs/guides/voice-sip) unterstützen, darunter TLS, SDES-SRTP und hier Digest-Authentifizierung. Prüfe auch die Übertragung der Tastentöne.
2. Stelle `OPENAI_API_KEY`, `SIP_USERNAME` und `SIP_PASSWORD` für den Serverprozess bereit. Der OpenAI-Zugang benötigt Zugriff auf das gewählte Live-Modell. Beim Sitzungsaufbau erhält OpenAI die Zielnummer und die Trunk-Daten inklusive SIP-Anmeldedaten. Sprache wird über die beteiligten Anbieter verarbeitet. Verwende einen eigenen eingeschränkten Trunk und stimme Anrufe und Transkription mit dem Empfänger ab.
3. Passe `voice.model`, `voice.voice`, `voice.language` sowie `limits` an. Wechsle in der privaten JSON-Datei auf `"mode": "live"`. Wiederhole `--check`, bei HTTP mit `--http`. Der Check prüft keine Verbindung zum Anbieter. Die Beispielnummern und der Beispieltrunk sind für den Live-Modus gesperrt.

Für eine private Env-Datei kannst du Node mit `node --env-file=/absoluter/pfad/voice.env /absoluter/pfad/build/index.js --config /absoluter/pfad/voice-calls.json` starten. Lege keine Schlüssel in Tool-Argumenten, im Repo oder im Bot-Prompt ab.

## Zeitfenster und Limits

Alle Zahlen unter `limits` sind ganzzahlig. Die voreingestellte Zeitzone ist `UTC`. In der Beispieldatei ist `Europe/Berlin` eingetragen. Wähle für `timezone` eine von Node unterstützte Zeitzone. Die Ruhezeit `quietHours` beginnt einschließlich `from` (20:00) und endet vor `to` (08:00). Verwende verschiedene Uhrzeiten im Format `HH:MM` oder `null` für keine Ruhezeit. Ein laufendes Gespräch endet bei Beginn der Ruhezeit nicht automatisch.

| Feld | Vorgabe | Bereich und Bedeutung |
| --- | ---: | --- |
| `maxPerHour` | 1 | 1–60 Reservierungen in den letzten 60 Minuten |
| `maxPer24h` | 4 | 1–200 Reservierungen in den letzten 24 Stunden |
| `ringSeconds` | 30 | 5–180 Sekunden bis zum Abbruchversuch während des Rufaufbaus |
| `maxSeconds` | 180 | 10–7200 Sekunden ab dem gemeldeten Abheben |
| `replyRetentionMinutes` | 30 | 0–1440 Minuten ab Gesprächsende. Bei 0 übernimmt der Server keinen Antworttext. |
| `historyDays` | 7 | 1–90 Tage ab Reservierung für Metadaten und die Zuordnung der Anfrage-ID |

Die Anzahl gilt für alle Zugänge derselben Datenbank zusammen. Auch fehlgeschlagene oder abgebrochene Versuche nach der Reservierung zählen. Abgewiesene Anfragen verbrauchen kein Kontingent. Netzfehler können das Auflegen verhindern. Setze Kostenlimits zusätzlich beim Anbieter.

## Speicherung

Im Live-Modus liegt `calls.sqlite` im Verzeichnis `stateDir`. Ohne diese Angabe nutzt der Server `$XDG_STATE_HOME/voice-calls` oder `~/.local/state/voice-calls`. Die Datenbank enthält Alias, IDs, einen Hash der Anfrage, Zeiten, Status und Abbruchinformationen. Alte Einträge entfernt der Server beim Start und bei Zugriffen. In der Simulation verschwinden Verlauf und Limits beim Prozessende.

Der Dienst schreibt kein Audio und keinen Antworttext auf die Festplatte. Ein Prozessneustart löscht die vorübergehenden Antworten. Auch bei deaktivierter Übernahme des Texts verarbeiten die beteiligten Anbieter die Sprache. MCP-Clients und Anbieter können eigene Verläufe führen.

## Feste Grenzen

Je Datenbank ist ein aktiver Anruf möglich. Bei ungewissem Ausgang bleibt der Platz bis 125 Minuten nach der Reservierung gesperrt. Eine Anfrage benötigt eine UUID, einen Kontaktalias, `subject` mit 1–100 und `objective` mit 1–240 Zeichen. `context` ist optional und auf 800 Zeichen begrenzt. `list_calls` zeigt standardmäßig 20, wahlweise 1–100 Vorgänge. HTTP-Anfragen sind auf 64 KiB begrenzt.

## Docker Compose

Verwende eine private Kopie des Beispiels mit `http.host` auf `0.0.0.0` und `http.port` auf `8787`. Die [Compose-Datei](../../mcp-servers/voice-calls/compose.yaml) veröffentlicht den Port nur auf dem lokalen Host. Der Containerbenutzer `node` (UID 1000) braucht Leserecht für die eingehängte JSON-Datei. In der separaten privaten Env-Datei muss mindestens `VOICE_DESK_TOKEN` für den Beispielzugang stehen. Lasse `stateDir` weg, damit der Live-Verlauf im Volume unter `/state` liegt.

```sh
export VOICE_CALLS_CONFIG="$HOME/.config/voice-calls/voice-calls.json"
export VOICE_CALLS_ENV="$HOME/.config/voice-calls/voice.env"
docker compose -f mcp-servers/voice-calls/compose.yaml up -d --build
```

`VOICE_PORT` ändert den lokalen Port. Prüfe zum Einstieg im Modus `simulate` den Zugriff über HTTP.

[Anleitung](user-guide.md) · [Technik](technik.md) · [Übersicht](../README.md)
