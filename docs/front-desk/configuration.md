# Configure Front Desk

[The skill](../../skills/front-desk/SKILL.md) takes its scope and limits from your current request or saved bot rules. It has no settings page, database or background process of its own. Without clear permission to call, the question stays in chat.

## Bot rules

| Choice | Example | Scope |
| --- | --- | --- |
| Trigger | Manual request, bot event or schedule | A manual request starts one review. Later runs require another trigger. |
| Tasks | Permitted hosts, projects and optionally one build | A host outside the bot's reach has unknown status. Keep confidential details from other projects out of the question. |
| Reason | A specific blocker or an explicitly requested completion report | Tool access alone does not authorize calls. Chat is usually enough for progress updates. |
| Recipient | An alias such as `owner` offered by the MCP server | Store phone numbers only on the server. Give each bot access only to the contacts it needs. |
| Duration and retries | “Once for this build” or “until Friday at 4 pm” with a time zone | Specify an end. After expiration, cancellation or an uncertain result, the bot follows up in chat. |
| Response | Original chat and task, optionally a configured webhook | A clear reply can resolve a question. Confirm sensitive actions in authenticated chat. |

To pause callbacks, remove the trigger or revoke the rule in the bot. To prevent calls at the tool level, remove its MCP access. Before removing access, check any ongoing call with `get_call` and stop it with `cancel_call` if necessary.

## Permissions and retained data

For an Orca overview, the bot needs the CLI and access to authorized sessions on each host. A chat-only review needs no calling credentials. Bots sharing stdio credentials can see the same history. For separate permissions, use [HTTP access](../voice-calls/configuration.md#http-access).

The bot should keep `request_id`, `call_id` and the related task together. The client determines how long these details and any reply remain in chat. The skill writes no call records of its own. The server has its own [retention policy and fixed limits](../voice-calls/configuration.md#storage). Bot rules cannot override those limits.

[User guide](user-guide.md) · [Architecture](architecture.md) · [Documentation](../README.md)
