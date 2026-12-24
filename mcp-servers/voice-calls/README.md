# Voice Calls MCP

A bot can call an approved contact using GPT-Live and SIP, ask a specific question and retrieve the answer. Set the callback rule and trigger in the bot. The server defaults to simulation.

[Full user guide, configuration and architecture on GitHub](https://github.com/skowrons/agent-toolkit/blob/master/docs/voice-calls/user-guide.md)

## Quick start

Use Node.js 24 and npm 11. Run these commands in the repository root to build and check just the server.

```sh
npm ci --workspace=mcp-servers/voice-calls
npm run check:mcp
node mcp-servers/voice-calls/build/index.js --check
```

Run `npm pack --workspace=mcp-servers/voice-calls` to build a standalone npm archive. In another project, install the archive with `npm install ./skowrons-voice-calls-mcp-0.1.0.tgz` and run `./node_modules/.bin/voice-calls-mcp --check`. This checks configuration and required secrets offline, then exits.

## Connect to Orca

1. Under **Settings → MCP servers → Custom server**, add a stdio server. Use the absolute path to Node as the command and the absolute path to `mcp-servers/voice-calls/build/index.js` as the argument. For an installed archive, use the absolute path to `voice-calls-mcp` as the command.
2. Enable the server for selected bots under **Tools → Your MCP servers**. They share contact access and history over stdio. **Share one process across agents** keeps temporary replies available in the same process.
3. Check that the `request_call` description says `simulate`. Ask the bot to simulate a question for `owner`, report the `call_id` and check it with `get_call`. A `simulated` result means the call was allowed. A `quiet_hours` result means the request was blocked, by default from 20:00 to 08:00 UTC.

`request_call` requires a new UUID as `request_id`, the contact alias as `recipient`, a short `subject` and the question as `objective`. Context is optional. If you lose the response, reuse the same UUID and arguments. Use `list_calls` for history, `cancel_call` to request cancellation and `get_call` to confirm the final status.

## Configure access

Copy `config.example.json` from the package to a private directory. Pass `--config` and its absolute path or set `VOICE_CALLS_CONFIG`. For separate HTTP credentials and histories, add `--http`, set a random `VOICE_DESK_TOKEN` of at least 32 characters for the example client and use a bearer token at `http://127.0.0.1:8787/mcp`. Protect remote access with a secure tunnel or HTTPS.

**Live calls can incur charges.** Replace the sample numbers and SIPS trunk before selecting `live` mode. Supply `OPENAI_API_KEY`, `SIP_USERNAME` and `SIP_PASSWORD` to the server process or set each variable's `_FILE` equivalent. Protect the configuration, check it with `--check` and restart the service. Keep credentials out of prompts and Git.

OpenAI receives the destination number and SIP credentials during setup. Obtain the recipient's agreement to calls and transcription in advance. The server sends the question only after the recipient presses **1**. Confirm sensitive decisions separately in chat. By default, all clients sharing a database get one attempt per hour and four per 24 hours combined. The service keeps reply text in memory for 30 minutes and live call metadata in SQLite for seven days. Clients and providers may keep separate histories.
