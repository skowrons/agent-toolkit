# Configure Voice Calls

## Keep configuration outside the repository

[Build the server](user-guide.md) first. From the repository root, copy the [example configuration](../../mcp-servers/voice-calls/config.example.json) into a private directory. These commands preserve an existing configuration file.

```sh
umask 077
mkdir -p "$HOME/.config/voice-calls"
export VOICE_CALLS_CONFIG="$HOME/.config/voice-calls/voice-calls.json"
cp -n mcp-servers/voice-calls/config.example.json "$VOICE_CALLS_CONFIG"
node mcp-servers/voice-calls/build/index.js --config "$VOICE_CALLS_CONFIG" --check
```

For stdio, add two arguments to the client command, `--config` and the absolute file path. Alternatively, set `VOICE_CALLS_CONFIG`. The command-line path takes precedence. Restart the process after changes.

Fields ending in `Env` contain environment variable **names**. For each secret, supply the variable or a file path in its `_FILE` equivalent, such as `OPENAI_API_KEY_FILE`. Set only one source per secret.

The server reads JSON. Unknown fields and invalid values prevent startup. Omitted fields use these defaults.

| Field | Default | Accepted values and effect |
| --- | --- | --- |
| `mode` | `simulate` | Simulation uses in-memory history and disables webhooks. `live` requires contacts and SIP. |
| `contacts` | Empty object | Aliases start with a lowercase ASCII letter and contain up to 48 lowercase letters, digits, underscores or hyphens. Phone numbers begin with `+` followed by 7–15 digits, the first nonzero. Without contacts, simulation provides only `owner`. |
| `voice.model`, `voice.voice`, `voice.language` | `gpt-live-1.1`, `marin`, `English` | Each takes 1–64 characters. Select a supported model and voice. Set `voice.language` explicitly to make calls in another language. |
| `sip.providerUrl`, `sip.callerNumber` | None | A SIPS address with a hostname, optional port and optional `;transport=tcp`. The caller number uses the same format as contacts. |
| `voice.apiKeyEnv`, `sip.usernameEnv`, `sip.passwordEnv` | `OPENAI_API_KEY`, `SIP_USERNAME`, `SIP_PASSWORD` | Each variable name contains 1–80 uppercase ASCII letters, digits or underscores and starts with a letter or underscore. This also applies to token and webhook variables. |
| `stateDir` | See [storage](#storage) | Absolute directory for the live database. The service needs write access. |

## HTTP access

Without `--http`, the server uses stdio with access to all contacts. HTTP requires at least one entry under `http.clients`. The IPv4 address `http.host` defaults to `127.0.0.1`. The port `http.port` accepts 1–65535 and defaults to 8787. Client names follow the alias rules. Each client needs at least one known contact and its own 32–512 character token containing ASCII letters, digits or `._~+/=-`.

Give each client a unique name, a token variable in `tokenEnv` and allowed contact aliases in `recipients`. To run the example locally, generate a random token and start the service using the configuration path exported above.

```sh
export VOICE_DESK_TOKEN="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
node mcp-servers/voice-calls/build/index.js --http --check
node mcp-servers/voice-calls/build/index.js --http
```

Configure your client for Streamable HTTP at `http://127.0.0.1:8787/mcp` with `Authorization: Bearer <token>`. Use a private secret store or protected environment file for persistent deployments. The endpoint accepts POST requests without a browser Origin header. Use a secure tunnel or HTTPS for access from other hosts. The server does not terminate TLS.

Different client names have separate histories. A replacement token for the same name inherits that history. Connect clients on different hosts to one service for shared limits. Separate databases have independent limits.

Optionally, set `http.clients.desk.webhookEnv` to the name of a variable holding a private HTTPS webhook URL. After a live attempt, the server sends `{"call_id":"…","status":"…"}` as JSON once to that client. The endpoint must wake the bot itself. Treat the unsigned POST as a hint and retrieve the result with `get_call`. Without a webhook, the bot checks status itself.

## Enable live calls

**In `live` mode an authorized tool call can immediately place a billable phone call.** Test your rules in simulation first.

1. Enter allowed numbers in `contacts` and your outbound caller number in `sip.callerNumber` using E.164 format. Set `sip.providerUrl` to your public SIPS trunk. Check the [GPT-Live SIP requirements](https://developers.openai.com/api/docs/guides/voice-sip), including TLS and SDES-SRTP. This adapter uses Digest authentication. Verify keypad tone delivery.
2. Provide `OPENAI_API_KEY`, `SIP_USERNAME` and `SIP_PASSWORD` to the server process. The OpenAI account needs access to the selected Live model. OpenAI receives the destination number and trunk settings, including SIP credentials, at session creation. The providers process speech. Use a dedicated restricted trunk and agree on calls and transcription with the recipient in advance.
3. Adjust `voice.model`, `voice.voice`, `voice.language` and `limits`. Set `"mode": "live"` in the private JSON file. Repeat `--check`, adding `--http` for HTTP. This offline check does not test the provider connection. The example numbers and trunk are blocked in live mode.

To use a private environment file, run `node --env-file=/path/to/voice.env /path/to/build/index.js --config /path/to/voice-calls.json`. Keep keys out of tool arguments, the repository and bot prompts.

## Time windows and limits

All numeric values under `limits` are integers. The default `timezone` is `UTC`. The example sets `Europe/Berlin`. Choose a time zone Node recognizes. Quiet hours include `from` (20:00) and exclude `to` (08:00). Use two distinct `HH:MM` values or set `quietHours` to `null` to disable the quiet period. A call in progress continues when quiet hours begin.

| Field | Default | Range and meaning |
| --- | ---: | --- |
| `maxPerHour` | 1 | 1–60 reservations in the last 60 minutes |
| `maxPer24h` | 4 | 1–200 reservations in the last 24 hours |
| `ringSeconds` | 30 | 5–180 seconds before attempting to cancel call setup |
| `maxSeconds` | 180 | 10–7200 seconds from the answer event |
| `replyRetentionMinutes` | 30 | 0–1440 minutes after the call ends. At 0, the server skips collecting reply text. |
| `historyDays` | 7 | 1–90 days from reservation for metadata and request ID mapping |

All clients sharing the database share the limits. Failed or cancelled attempts count once reserved. Rejected requests do not consume quota. Network failures can prevent hangup. Set spending limits with your provider too.

## Storage

Live mode stores `calls.sqlite` in `stateDir`. If omitted, the server uses `$XDG_STATE_HOME/voice-calls` or `~/.local/state/voice-calls`. The database stores aliases, IDs, a request hash, timestamps, status, duration and cancellation details. The server removes expired entries on startup and access. Simulated history and counters disappear when the process exits.

The service writes neither audio nor reply text to disk. Restarting clears temporary replies. Providers process speech even when reply collection is off. MCP clients and providers may keep separate histories.

## Fixed limits

One call can be active per database. If the result is uncertain, the server blocks further calls until 125 minutes after reservation. A request requires a UUID, a contact alias, a `subject` of 1–100 characters and an `objective` of 1–240 characters. Optional `context` accepts up to 800 characters. `list_calls` returns 20 entries by default and accepts 1–100. HTTP requests are limited to 64 KiB.

## Docker Compose

Use a private copy of the example with `http.host` set to `0.0.0.0` and `http.port` set to `8787`. The [Compose file](../../mcp-servers/voice-calls/compose.yaml) publishes the port only on the local host. The container user `node` (UID 1000) needs read access to the mounted JSON file. For the sample client, the separate private environment file must at least contain `VOICE_DESK_TOKEN`. Omit `stateDir` so live history stays on the volume under `/state`.

```sh
export VOICE_CALLS_CONFIG="$HOME/.config/voice-calls/voice-calls.json"
export VOICE_CALLS_ENV="$HOME/.config/voice-calls/voice.env"
docker compose -f mcp-servers/voice-calls/compose.yaml up -d --build
```

Set `VOICE_PORT` to change the host port. Test access over HTTP in `simulate` mode first.

[User guide](user-guide.md) · [Architecture](architecture.md) · [Documentation](../README.md)
