# How Voice Calls manages calls

## From bot to phone number

At startup the [entry point](../../mcp-servers/voice-calls/src/index.ts) validates the [configuration](../../mcp-servers/voice-calls/src/config.ts). It loads SIP and OpenAI credentials only in live mode. With `--check`, the process exits before opening a database or server. This lets you verify an installation offline. Provider connectivity, credit and SIP compatibility still need separate checks.

The [MCP server](../../mcp-servers/voice-calls/src/mcp.ts) exposes the contact aliases available to the client. The server resolves the destination number from local configuration. Tool arguments cannot supply a different number, choose a trunk or override a limit. The bot decides whether a question warrants a call according to its [callback rules](../front-desk/configuration.md).

| Transport | Identity and history | Limitation |
| --- | --- | --- |
| stdio | One local identity with access to all contacts. Several processes can use the same SQLite file. | Each process has its own reply cache. Bots using the same identity can read shared history. |
| Streamable HTTP | Each POST to `/mcp` receives a separate MCP transport after token validation. The configured name controls access to history. | Anyone holding the token has that client's rights. Browser-origin requests are blocked. TLS requires an external endpoint. |

The [transport tests](../../mcp-servers/voice-calls/tests/transport.test.ts) use real MCP clients over stdio and local HTTP. They check missing tokens, access to other clients' records and the shared hourly limit.

## Reserve before dialing

Two processes can request a call at the same time. [Calls](../../mcp-servers/voice-calls/src/calls.ts) starts a SQLite transaction with `BEGIN IMMEDIATE`. It first checks previous reservations for the same client and `request_id`. If the hash of alias, subject, question and context matches, it returns the existing record. Reusing the same UUID with different arguments produces `request_id_conflict`.

For new requests the service checks quiet hours, active calls and rolling limits. It commits the reservation before contacting the provider. A crash immediately afterwards can still occupy the slot and consume quota. This prevents a second billable dialing attempt after a lost response. Protection ends when the record expires and applies to one client and request ID. Two bots using different IDs can still ask the same question at different times.

For uncertain outcomes, the server holds the slot for 125 minutes from reservation. This covers the [SIP time limits](https://developers.openai.com/api/docs/guides/voice-sip) with a buffer. After that period the next access marks a stale reservation `unconfirmed`. Separate databases count independently. [Call management tests](../../mcp-servers/voice-calls/tests/calls.test.ts) cover concurrency, restarts, cancellation, time zones and retention.

## Conversation and reply

1. The [Live adapter](../../mcp-servers/voice-calls/src/live.ts) sends one `POST /v1/live/sessions` with the SIP destination, trunk and a neutral greeting. Audio travels between the phone provider and OpenAI. The [sideband connection](https://developers.openai.com/api/docs/guides/voice-server-controls) uses the returned session ID.
2. The adapter processes call events and ignores duplicate event IDs. It sends the bot's brief only after `transport.answered` followed by `transport.dtmf.received` for key 1. This keeps project details off ordinary voicemail. Anyone with access to the phone can press the key.
3. The adapter orders incoming transcript fragments collected after the keypress by their start time. If the text exceeds 32,000 characters, it discards the reply and requests termination. Only the originating process keeps the reply temporarily in memory. An HTTP webhook receives just the ID and status. It is unsigned and has no retry.
4. An `AbortController` signals a hangup for local cancellation. Other processes set a SQLite flag that the active job checks every 500 milliseconds. Time limits or a lost sideband connection can also trigger a hangup attempt. Without confirmation the final outcome can remain uncertain.

[Adapter tests](../../mcp-servers/voice-calls/tests/live.test.ts) simulate HTTP responses and use a local WebSocket. They check keypad gating, timers, event order and dropped connections. Actual audio quality and keypad delivery depend on the trunk and require live verification.

## Other providers

You can switch compatible SIPS trunks through configuration. For a different phone API, implement `Dialer` in [calls.ts](../../mcp-servers/voice-calls/src/calls.ts). It accepts a request, cancellation signal and progress callback and returns an outcome. A new adapter also needs configuration validation and startup selection. The current implementation supports GPT-Live with outbound SIP.

[User guide](user-guide.md) · [Configuration](configuration.md) · [Documentation](../README.md)
