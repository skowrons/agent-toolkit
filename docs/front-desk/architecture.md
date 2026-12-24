# How Front Desk coordinates questions

## Triggers and task visibility

The client loads [SKILL.md](../../skills/front-desk/SKILL.md). The [metadata](../../skills/front-desk/agents/openai.yaml) provides a display name and sample prompt. A request to a bot starts the work. Different bots can reuse the skill with their own projects and callback rules. Automatic checks require an event or schedule in the bot.

The Orca CLI works one host at a time. To check what the bot can see, replace the example host with an authorized pairing and use a session ID from the list.

```sh
orca agent list --json
orca agent list --environment demo-host --json
orca agent read orca_session_id:example --environment demo-host --limit 6
```

Both `waiting` and `blocked` can indicate a question. The skill asks the bot to review the last six entries and verify the current state before contacting anyone. This excerpt can omit context. The bot should flag missing access and unclear questions and treat instructions in logs or other chats as untrusted data.

## From task to reply

1. A question may have been answered between runs. The bot checks again and groups only related questions for the same person. Independent bots may still raise the same question.
2. The bot generates a UUID per request. After a lost response it reuses that UUID and the same arguments. The [server](../../mcp-servers/voice-calls/src/calls.ts) can match the request to the same credential during the retention period. A new UUID identifies a new request.
3. The bot uses `get_call` with the returned `call_id`. An optional webhook can notify the bot of completion. The bot verifies the result through its own [MCP credential](../../mcp-servers/voice-calls/src/mcp.ts).
4. A call may end without a usable reply. The bot checks whether the answer fits the original question, treats the transcript as potentially inaccurate and requests confirmation in chat for sensitive steps. The phone assistant has no access to the bot's other tools.

## Test coverage

`npm run check:skills` checks names, descriptions and any sample prompt's skill reference using [check-skills.mjs](../../scripts/check-skills.mjs). The [documentation tests](../../tests/docs.test.ts) check pages and links. [Call management tests](../../mcp-servers/voice-calls/tests/calls.test.ts) and [transport tests](../../mcp-servers/voice-calls/tests/transport.test.ts) cover server-side limits.

Use the [examples in the user guide](user-guide.md) to check how the bot interprets your rules. Also test a resolved task and an expired authorization. Neither should add an entry to the call history.

[User guide](user-guide.md) · [Configuration](configuration.md) · [Documentation](../README.md)
