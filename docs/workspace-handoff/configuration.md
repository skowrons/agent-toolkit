# Configure Workspace Handoff

[Installation](../README.md#install-the-orca-plugins) · [User guide](user-guide.md) · [Architecture](architecture.md)

Connections come from your Orca profile. You choose the settings in the panel for each handoff. There is no separate configuration file or global switch for new files.

## Hosts and projects

| Component | Requirement |
| --- | --- |
| Orca | Two distinct reachable runtimes with support for native Codex sessions and resuming them. Store the pairings on the desktop that runs the plugin. |
| Operating system | Native Linux or macOS workspaces with absolute paths, a POSIX shell at `/bin/sh`, Git and `sha256sum` or `shasum`. The Orca terminal user needs permission to create temporary files in the workspace. |
| Git | Open the project in Orca on both hosts. Each repository needs a commit and shared history with its counterpart. Resolve merge conflicts first. |
| Codex | The source needs a native Codex chat attached to a workspace. The destination terminal user needs a configured Codex profile. The destination runtime must be able to read its sessions. |

### Multi-repository example

A laptop has a project under `/home/alex/shop` and a server has it under `/srv/shop`. If both contain Git members `api` and `clients/web`, the layouts match. If the second member on the server is `web`, the check fails. Use the same relative paths in Orca. A task folder containing any member without a Git checkout is ineligible.

### Where Codex looks for the session

The worker reads the source session file identified by Orca. On the destination it uses the terminal's `CODEX_HOME`, falling back to `$HOME/.codex` if unset or empty. It imports the file into `sessions/YYYY/MM/DD/`. A managed account using another location may fail to resume the session.

Handoff leaves Codex profile settings and login files behind. Use separate users and Orca profiles for separate accounts. Transcripts and project files can still contain secrets.

## Per-handoff options

| Field | Default for **New handoff** | Effect |
| --- | --- | --- |
| **Source** | Local computer | Determines which chats are available. |
| **Destination** | None | Determines which destination projects are available. Review rejects hosts pointing to the same runtime. |
| **Chat** and **Destination project** | Automatically selected when a field has exactly one option | Choose the session and the project in which Orca will create the new workspace. |
| **Include new files** | Off | Adds non-ignored untracked files across all repositories. Staged new files always transfer. |
| **Next task (optional)** | Empty | Up to 8,000 characters. Blank or whitespace-only input opens the chat without a task. Otherwise Orca sends the message with the destination account's permissions. |

A reminder remembers the route, chat and destination project. Preparing a handoff or return resets the file switch to off and clears the next task.

## Data and limits

The following limits are fixed in the implementation.

| Area | Scope |
| --- | --- |
| Codex | One standalone, uncompressed `rollout-….jsonl` up to 64 MiB from `sessions/YYYY/MM/DD/` or `archived_sessions/`. References to `history_base` or `attached_thread` stop the transfer. Separate attachments stay behind. Old paths remain in message text. Orca may truncate very long transcripts for display. |
| Git | 1–32 repositories. Up to 256 MiB total for commit bundles and both patches across all repositories. The worker checks up to 512 first-parent commits per destination checkout for a common base. |
| Exclusions | Submodules in the index block handoff. Separate Git LFS objects, other local branches, stashes, ignored untracked files and files outside the Git members stay behind. Processes, running databases and local environments do not transfer. |
| Preview | Valid for five minutes. A new preview replaces the previous one. Each worker runs at most one transfer at a time. |
| Reminders | Up to eight, including those already notified. While Orca and the worker are running, pending reminders are checked roughly every 20 seconds. |
| Local history | Up to 20 tasks with ten stops each. When space runs out, the last entry without a reminder is dropped. Each route keeps its ten most recent stops. |

## Storage and permissions

The [manifest](../../plugins/workspace-handoff/orca-plugin.json) declares `storage:own` and `notifications:show`. The worker requests desktop notifications for readiness and transfer results. Through the [Orca runtime](../runtime-client.md), it reads project and chat data, opens background terminals for review and transfer, executes shell and Git commands, and creates workspaces and sessions.

| Location | Contents |
| --- | --- |
| Local plugin storage | Since version 0.2.0, `handoff.history.v1` stores titles, names, IDs, timestamps, Git checksums, the new-file comparison option and reminder state. Titles and IDs can contain paths. History excludes patches, transcripts and follow-up tasks. The panel separately stores the current ticket under `active-job`. |
| Temporary workspace directories | `.orca-handoff-…` may contain patches, file lists, bundles and chat data. The worker cleans up its own directories. An abrupt shutdown can leave files behind. |
| Destination host | A new workspace with the Git state, imported Codex file and its own Orca chat view. These persist after you remove the local history entry. |

Before transfer, check whether the project, destination account and provider are suitable for this data. The plugin does not enforce provider policies or anonymize contents.
