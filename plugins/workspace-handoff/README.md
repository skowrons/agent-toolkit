# Workspace Handoff

Transfer a native Codex chat and its Git state between two Orca hosts. The destination gets a new workspace and the source keeps its copy. After a restart, open **Tasks** to see where to continue.

[Full user guide, configuration and architecture on GitHub](https://github.com/skowrons/agent-toolkit/blob/master/docs/workspace-handoff/user-guide.md)

## Install

1. Pair the destination in Orca. It needs a reachable Orca runtime in addition to any SSH access.
2. Open the corresponding Git project in Orca on both hosts. Multi-repository projects need matching relative paths. Each pair of repositories needs shared Git history.
3. Set up Codex for the user on the destination. Handoff leaves profile credentials behind. Use separate operating system accounts and Orca profiles for separate personal accounts.
4. On your desktop, run the following in the repository root with Node.js 24, npm 11, Git and Orca Desktop 1.4.312 or later.

```sh
npm ci
npm run build --workspace=plugins
orca plugin inspect ./dist/workspace-handoff --json
orca plugin install ./dist/workspace-handoff --json
```

If Orca returns `approval_required`, review the permissions. Use the approval command Orca provides only for the build whose fingerprint you verified. Open **Workspace Handoff** in Orca's right sidebar. For development, you can also run `orca plugin dev load ./plugins/workspace-handoff --json` after building.

The `trusted-worker` runs as your user. It uses desktop notifications, plugin storage and internal runtime interfaces. It reads transcripts and project details, opens temporary terminals, runs shell and Git commands, and creates workspaces and Codex chats. Module paths and RPC formats can change with Orca updates.

## Transfer a workspace

1. If **Tasks** is visible, select **New handoff**. Choose **Source**, **Destination**, **Chat** and **Destination project**.
2. Turn on **Include new files** to include untracked files across all participating repositories. Check for local configuration and credentials first. Ignored untracked files stay behind.
3. Select **Review handoff**. Check the destination project path, the new workspace name, and the commits and changes per repository. The preview shows up to six new file names per repository and expires after five minutes.
4. Leave **Next task (optional)** empty and select **Transfer now** to open the chat without a model request. Enter a task and select **Transfer and start** to send it using the destination's Codex account and permissions.
5. Select **Open in new window** or find the displayed workspace name on the destination. Continue working only there. If the destination already knows the Codex ID, the copy gets a new one.

## Tasks and return trips

- **Open** shows the latest workspace. **Compare last two workspaces** compares each copy with its own Git state at the last handoff. For excluded untracked files, it compares only counts per repository. It skips chat-only changes and ignored untracked files.
- **Prepare return** selects the latest destination chat and the previous source project. Review the file selection again. Each return creates a new workspace without merging. Starting from an older copy creates a separate history after a warning.
- **Set handoff reminder** or **Set return reminder** requests one desktop notification when the chat is ready and the project is reachable. With Orca running and the plugin enabled, the worker checks pending reminders about every 20 seconds, even with the sidebar closed. Checks resume after restart. They open no terminals, transfer no files and send no model requests.
- **Cancel reminder** stops monitoring. **Remove from history** asks for confirmation before deleting the local entry and reminder. Workspaces and chats remain intact.

## Data and limits

- Transcripts can contain prompts, responses, tool output, local paths and secrets. Choose trusted projects, accounts and hosts. The plugin does not redact content or enforce provider policies.
- Standalone Codex JSONL transcripts up to 64 MiB are supported. Compressed transcripts, dependent chats and separate attachments are unsupported. The destination runtime needs access to its terminal user's session store under `CODEX_HOME` or `~/.codex`.
- Both hosts need Git, a POSIX shell and `sha256sum` or `shasum`. Git bundles and separate index and working-tree patches carry up to 256 MiB of Git data across at most 32 repositories without a push. Submodules and unresolved conflicts block transfer. Separate Git LFS objects, other local branches and stashes stay behind. Workspace creation skips setup scripts.
- Plugin storage holds up to 20 tasks with ten stops each and up to eight reminders overall. Titles, names, IDs, timestamps, checksums and reminder state can reveal sensitive details and paths. Local history excludes transcripts, patches and follow-up tasks.

## Recovery

If anything changed after preview, review again. If you lose the connection, first check the destination for a workspace or imported transcript. The plugin leaves them in place for inspection. It only removes its own temporary `.orca-handoff-` directories. A hard interruption can leave copies of patches and history there. Inspect affected workspaces before retrying.

## Test coverage

Version 0.2.0 was tested on Linux with Orca 1.4.321. Automated tests use two isolated Orca profiles, a local model stub and a real Codex app server. The worker test simulates plugin storage and desktop notifications. Transfers between physical machines, OS notification delivery and visible window switching require separate verification.
