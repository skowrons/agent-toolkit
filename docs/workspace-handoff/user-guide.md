# Switch computers with Workspace Handoff

[Installation](../README.md#install-the-orca-plugins) · [Configuration](configuration.md) · [Architecture](architecture.md)

Suppose you started a Codex chat on a laptop and want to continue on a build server. Workspace Handoff creates a **new workspace** on the server with your chat and Git state. The laptop keeps its copy. Continue only on the destination to avoid diverging changes.

## Before your first handoff

- Pair the server in Orca. Open the same Git project on both hosts. Multiple repositories need matching relative paths, such as `api/` and `web/`. Check the [requirements for both hosts](configuration.md#hosts-and-projects).
- Set up Codex for the server account. The destination needs its own credentials, tools and dependencies. Workspace creation skips setup scripts.
- Choose a trusted host and the intended account. **The chat itself may contain credentials, tool output and local paths.** Handoff copies the transcript without redaction.

## From laptop to server

1. Open **Workspace Handoff** in the right sidebar. If you see **Tasks**, select **New handoff**.
2. Choose the laptop under **Source** and the build server under **Destination**. **Swap hosts** reverses the direction. You can also transfer between two paired servers.
3. Choose **Chat** and **Destination project**. If there are more than eight chats, use **Filter chats** to search by title, workspace or project. If Codex is busy, you can [set a reminder](#set-a-reminder).
4. Decide whether to enable **Include new files**. Tracked changes and staged files always transfer. The option adds untracked files that Git does not ignore across **all** participating repositories. Run `git status --short --untracked-files=all` in each repository to check for confidential files.
5. Select **Review handoff**. Check the source path, destination project, new `handoff-…` name, commit and changes for each repository. **staged** means ready for the next commit. **unstaged** covers further working-tree edits. **new** shows up to six sample names per repository. Select **Back** to change your choices.
6. Within five minutes, choose how the destination chat should start.

| Goal | **Next task (optional)** | Action |
| --- | --- | --- |
| Check the files and environment first | Leave empty | **Transfer now** opens the chat without a new model request. |
| Continue automatically | For example, “Run the API project tests.” | **Transfer and start** sends your message using the account and permissions on the destination. |

After **Workspace transferred**, select **Open in new window**. If Orca cannot open a window, select the displayed workspace name on the destination. Check the previous chat messages and run `git status --short` to verify the changes. If the preview reported an existing Codex ID, the copy now has its own ID.

## Set a reminder

Select **Set handoff reminder** after choosing the chat and destination project. For a return trip, choose **Set return reminder**. Keep Orca running with the plugin enabled. You can close the sidebar. Pending reminders resume after a restart.

| Task status | Next step |
| --- | --- |
| **Working** | Wait for current work, including background tasks, to finish. |
| **Needs input** | Answer questions or resolve approvals in the source chat. |
| **Queued** | Resolve pending messages. |
| **Unreachable** | Check both hosts, the workspace and the destination project. Select **Refresh status**. |
| **Chat ready** | Choose **Prepare handoff** or **Prepare return** and review the Git state. |

The status bar and a one-time desktop notification indicate readiness. **A reminder never starts a transfer or sends Codex a message.** Choose files and a follow-up task at review time. **Cancel reminder** stops monitoring. A successful handoff clears its reminder.

## Return to the laptop

1. Open **Tasks** using **View history** if needed. Each card names the latest workspace. Select **Open** to go there. The age refers to the recorded stop in the history.
2. Select **Compare last two workspaces** using the branch icon. Each workspace is compared with its own Git state at the last handoff. **Only the destination changed** is expected if you worked only on the server.
3. If you see **Previous source changed** or **Both workspaces changed**, inspect both copies. Save and merge the changes you need yourself. The return creates another workspace on the laptop, leaving the old branch untouched.
4. Select **Prepare return**. The plugin preselects the most recent destination chat and previous source project. Review the file selection and repeat the transfer steps.

Expand **History** to see each stop. A handoff from an older copy starts a separate history after a warning. **Remove from history → Remove** deletes the local entry and reminder only. Workspaces and chats stay in place.

## Troubleshooting

| Message or situation | What to do |
| --- | --- |
| **No eligible chats** | Choose a native Codex chat in an unarchived Git workspace on the source with a [supported session file](configuration.md#data-and-limits). |
| **No destination project** or mismatched repository paths | Open the matching project on the destination host. Verify every relative repository path, then select **Reload**. |
| No common base | Check that the destination is a clone of the same repository. Update it and verify that the two hosts share commit history. |
| Preview expired, state changed or warning changed | Wait for Codex and other writers to finish. Select **Review handoff** again and check the new preview. |
| **History not saved** | The transfer succeeded. Note the destination host and workspace name and open it directly. Retrying creates another copy. |

**If you lose the connection**, select **Check status** if available. Look for the workspace, Codex session and any follow-up task on the destination. Interrupted transfers can leave partial results. Inspect any reported `.orca-handoff-…` directories on both hosts for sensitive data. Remove only leftovers you can identify as belonging to a finished operation. Then start a new review if necessary.
