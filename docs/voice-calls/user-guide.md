# Use Voice Calls

A bot can call an approved contact, ask one specific question and retrieve the answer. Multiple bots can share the server and its call limits. The server does not monitor tasks. Set the trigger and callback rules in your bot, optionally with the [Front Desk skill](../front-desk/user-guide.md).

## 1. Build the server

Use Node.js 24 and npm 11. Run these commands in the repository root.

```sh
npm ci --workspace=mcp-servers/voice-calls
npm run check:mcp
node mcp-servers/voice-calls/build/index.js --check
```

Without a configuration file, the server uses stdio in simulation mode. The contact is `owner`. The server makes no external calls and stores history in memory. Quiet hours and call limits still apply. The `--check` option validates the selected configuration and availability of required secrets offline, then exits.

## 2. Connect to Orca

1. Create a local stdio server under **Settings → MCP servers → Custom server**. Use the absolute path from `command -v node` as the command. Set the first argument to the absolute path to `mcp-servers/voice-calls/build/index.js`. That is all you need for simulation.
2. Enable **Advanced → Share one process across agents** if bots may share history and replies. Configure the server on each relevant host or use one central HTTP service. See [MCP servers in Orca](https://orca.dev/docs/agents/mcp-servers).
3. Enable the server under **Tools → Your MCP servers** for the selected [Orca bots](https://orca.dev/docs/bots/connectors#other-apps-and-tools). Give each bot a callback rule. All bots using the same stdio server have access to every configured contact.

## 3. Verify a request

Confirm that `request_call` lists `simulate` mode, then try these arguments. Generate a fresh UUID for each new request.

```json
{
  "request_id": "f83d2cd0-d509-4fcb-baac-07a19d804e06",
  "recipient": "owner",
  "subject": "Build question",
  "objective": "Should we test the last stable version or wait for the fix?"
}
```

A `simulated` result means the request was allowed. A `quiet_hours` result means the quiet period is active, by default from 20:00 to 08:00 UTC. To test at any hour, use a private copy of [config.example.json](../../mcp-servers/voice-calls/config.example.json) with `mode` set to `simulate` and `limits.quietHours` set to `null`.

For a successful simulation, save the `call_id` and pass it to `get_call`. The same record should appear in `list_calls`. Repeat the request once with identical arguments, including the UUID. You should get the same ID and see just one entry.

## 4. Enable a callback and check the reply

Set up [your own contacts and SIP trunk](configuration.md). **In live mode, even the first allowed request can immediately place a billable call.** Arrange the test with the recipient in advance. Use a fresh UUID and a question without sensitive details. If the task is withdrawn, request cancellation with `cancel_call` and verify the outcome with `get_call`.

| Tool | Inputs and result |
| --- | --- |
| `request_call` | Provide `request_id`, `recipient`, `subject`, `objective` and optional `context`. Returns a `call_id` with status or a reason for blocking the request. |
| `get_call` | Provide `call_id` to retrieve status, duration when available and, in the process that placed the call, a temporary `caller_transcript`. |
| `cancel_call` | Provide `call_id` to request cancellation. Verify the final state with `get_call`. |
| `list_calls` | Lists recent calls for this credential without transcripts. Optional `limit` accepts 1–100. |

The [Live adapter](../../mcp-servers/voice-calls/src/live.ts) controls the call over an [OpenAI sideband connection](https://developers.openai.com/api/docs/guides/voice-server-controls). The assistant is instructed to identify itself as AI, explain transcription and ask the recipient to press **1**. Only then does the server send the question. A keypress proves neither identity nor approval. The assistant has no access to the bot's other tools.

A typical call goes through `dialing` → `ringing` → `answered` → `speaking` → `completed`. For `unanswered`, `cancelled`, `timed_out`, `failed` or `unconfirmed`, follow up in chat. If the outcome is uncertain, check with your phone provider too. The server has no queue or automatic redial.

Even a `completed` call can lack a reply. Check whether `caller_transcript` answers the question clearly. Return the answer to the original chat and confirm sensitive decisions separately there.

## Troubleshooting

| Symptom | Next step |
| --- | --- |
| The bot sees no tools | Check the host, Node path, build and bot permissions. Launch Node directly for stdio to avoid extra npm output. |
| HTTP 401 or 403 | Check the bearer token and endpoint. Browser-origin requests are blocked. |
| `recipient_denied` | Use an alias offered by the tool and authorized by the user. For HTTP, check the client's contact list. |
| `quiet_hours`, `busy`, `hour_limit` or `day_limit` | Send the question in chat. Check the time zone, active calls and shared limits. |
| `request_id_conflict` | Compare the arguments with the original request. Establish its outcome before requesting another call. |
| `not_found` or missing reply | Check the credential, process and retention period. Only the process that placed the call can return the reply text. |
| `unconfirmed`, `state_unavailable` or lost connection | Check the history and provider status before attempting another call. Verify write access to the state directory. |

[Configuration](configuration.md) · [Architecture](architecture.md) · [Documentation](../README.md)
