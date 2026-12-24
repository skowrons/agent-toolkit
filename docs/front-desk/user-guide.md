# Use Front Desk

Front Desk helps a bot collect decisions that need your input. It can present them in chat or use [Voice Calls](../voice-calls/user-guide.md) for an agreed callback.

## 1. Set up the skill

Copy [skills/front-desk](../../skills/front-desk) into your client's skills directory or link it there. For Codex, run these commands from the repository root to create a link for your user account.

```sh
mkdir -p "$HOME/.agents/skills"
test -e "$HOME/.agents/skills/front-desk" || ln -s "$PWD/skills/front-desk" "$HOME/.agents/skills/front-desk"
```

If a link already exists, check its destination. Start a new session and select `$front-desk`. If your bot cannot load skills, copy the relevant instructions from [SKILL.md](../../skills/front-desk/SKILL.md) into its rules.

## 2. Try a chat-only review

Start with one authorized project. Try this request.

> Use $front-desk. Check which tasks in the Demo Build project on the local Orca host need my decision. Group duplicate questions and respond only in this chat.

Check that each question belongs to the right task and reflects the latest update. An answered question should disappear on the next run. If the bot cannot reach a host, it should say so.

## 3. Simulate a callback

Give the bot access to the MCP server. Confirm that the description of `request_call` shows `simulate`. You can try the following exercise without a real blocker.

> Use $front-desk to simulate one call to owner. Ask whether we should use blue or green for the test setup. Only use simulation mode. Report the call ID and result in chat.

If allowed, the request returns a `call_id` and `simulated`. Nobody receives a call. A block such as `quiet_hours` is also a valid result. The bot should report it. With `list_calls`, verify that at most one new entry appeared.

## 4. Arrange future callbacks

Set up the event or schedule in the bot. Specify [who to call, when and under what conditions](configuration.md). A rule for one build might read as follows.

> If the Demo Build project fails its final build attempt, check whether you can continue without my input. Call owner once for this build only if a decision is still blocking you. Group related questions. Report progress and success in chat. If I do not answer, message me here.

After testing, get the contact's agreement before enabling [live calls](../voice-calls/configuration.md#enable-live-calls). After a callback, check the bot's interpretation of your answer in the original chat. Confirm sensitive actions explicitly there.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The skill is missing | Check the path to `front-desk/SKILL.md` in the client running the bot and reload the session. |
| The bot never runs | Check its event or schedule. The skill needs a request to run. |
| Tasks are missing | Check the selected host, authorized projects and Orca CLI access. |
| The bot only replies in chat | Check the callback rule's expiration, MCP access and [reasons for blocked calls](../voice-calls/user-guide.md#troubleshooting). |
| The call ended without an answer in chat | Ask the bot to check with the same `call_id` and credential. If the reply is no longer available, resolve the question in chat. |

[Configuration](configuration.md) · [Architecture](architecture.md) · [Documentation](../README.md)
