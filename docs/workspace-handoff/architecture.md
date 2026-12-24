# How Workspace Handoff transfers work

[User guide](user-guide.md) · [Configuration](configuration.md) · [Runtime client](../runtime-client.md)

A handoff creates another working copy. Before the chat starts, the new workspace must match the reviewed commit, Git index and working-tree changes. The original session remains writable. During transfer, the worker checks that the source still matches the preview. On a return trip it also checks whether work continued on the previous source.

## From selection to job

The [panel](../../plugins/workspace-handoff/src/panel.tsx) uses Orca components for selectors, confirmation and progress. The [build](../../scripts/build.mjs) can ship the TSX source and [typed protocol](../../plugins/workspace-handoff/src/protocol.ts) directly. Rendering therefore depends on the components in the installed Orca version.

The panel sends the [worker](../../plugins/workspace-handoff/src/worker.ts) IDs and file choices, followed by a ticket and optional next task. The worker resolves paths and commands itself. [`catalog.ts`](../../plugins/workspace-handoff/src/catalog.ts) uses Orca's data to associate projects, worktrees and structured Codex sessions.

```mermaid
sequenceDiagram
    participant P as Panel
    participant W as Worker
    participant S as Source
    participant D as Destination
    P->>W: handoff.review with selection
    W->>S: Check runtime, chat cursor and Git state
    W->>D: Check runtime, layout and known sessions
    W-->>P: Preview, warnings and ticket
    P->>W: handoff.start with ticket and optional task
    W->>S: Recheck state and read transcript
    W->>D: Create workspace
    D-->>W: Common Git base candidates
    W->>S: Prepare bundles and patches
    S-->>W: Git data in chunks
    W->>D: Transfer, apply and verify
    W->>S: Recheck Git state and chat
    W->>D: Install transcript
    W->>S: Check cursor after cleanup
    W->>D: Create native session with resumeFrom
    W-->>P: Result via handoff.status
```

In [`handoff.ts`](../../plugins/workspace-handoff/src/handoff.ts), `review()` records both runtime IDs, the chat cursor's epoch and sequence, Git checks and an expiration time. A chat must be idle. Pending input, queued messages and background work block approval. The preview also checks whether the destination already knows the Codex ID. The common Git base can only be verified once the new destination checkout exists.

The worker holds one prepared preview and one current job in memory. `handoff.start` consumes the preview. Repeating the current job's ticket returns its status, preventing a second workspace after a lost response. The panel saves the active ticket and can reconnect through `handoff.status`. A worker restart loses the job, so check the destination manually in that case.

## Why a new checkout and two patches?

[`git.ts`](../../plugins/workspace-handoff/src/git.ts) handles each Git member separately. It validates normalized relative paths, physical repository roots and matching layouts. Names alone could allow two unrelated projects with the same folder structure.

| Choice | Implementation and trade-off |
| --- | --- |
| New workspace per transfer | `worktree.create` skips setup scripts. The worker verifies that Orca returns a new checkout in the selected project, then checks the branch, starting commit and clean state before applying changes. Existing copies stay intact. A return trip needs additional space and does not merge. |
| Git bundle from a common base | The first matching ancestor in the destination checkout's limited list becomes the base. `git bundle` carries the required subsequent history without pushing. The transfer stops if the search finds no match. |
| Two binary-capable diffs | The first patch represents `HEAD → index` and the second `index → working tree`. After `git reset --keep` in the new checkout, the worker applies the first with `git apply --index` and the second only to the working tree. Partially staged files retain both states. |
| Temporary index for new files | When new files are included, `git add -N` marks them in a copy of the index. This includes their contents in the second patch while preserving the original index. |

Before copying, the worker compares the source with the preview. It checks sizes and SHA-256 checksums in transit. After applying the changes, it compares the destination's `HEAD` and both patch checksums with the source. It checks the source again before importing the chat. These checks detect changes at specific points in time. Concurrent edits remain possible.

## File transport and failure handling

[`channel.ts`](../../plugins/workspace-handoff/src/channel.ts) creates a randomly named `.orca-handoff-…` directory per operation and workspace. A background terminal runs the shell program with `umask 077`. Git commands disable hooks and the file system monitor, among other settings. The program signals completion by renaming a result file.

The worker uses `files.readChunk` and `files.writeBase64Chunk` with up to 384 KiB of payload per chunk. This keeps binary data and chat text out of shell commands and terminal output. Git data passes through in chunks. The worker reads the size-limited transcript in full to validate it.

`usingStages()` attempts to remove all its transfer directories even on errors. The worker explicitly cleans up before chat startup to keep temporary files out of Codex's view. **A multi-repository handoff can finish only partly.** A later step can fail after earlier repositories have transferred or the session file has been installed. The worker leaves the destination available for [inspection](user-guide.md#troubleshooting).

## Why two session IDs?

[`codex.ts`](../../plugins/workspace-handoff/src/codex.ts) distinguishes the transcript's Codex ID from the Orca chat view's ID.

- **Codex ID.** The worker validates the file name, size, checksum, complete JSONL lines, session header and ID. It rejects dependent histories because they could lose messages without their parents. If the destination already knows the ID, the worker replaces only matching identity fields with a new ID. Message text and tool output retain their contents, including old paths.
- **Orca ID.** Import uses a temporary file and a hard link in the destination session directory. A name collision stops the import. `agentSession.create` receives a new Orca ID and the Codex ID as `resumeFrom`. The worker sets `firstMessage` only for a nonblank follow-up task. If Orca refuses to resume, the worker reports an error. Opening a blank chat would hide the missing history.

## Comparison, reminders and restarts

[`history.ts`](../../plugins/workspace-handoff/src/history.ts) records a baseline at each end of the last handoff. It covers the commit, both patch checksums and the number of new files per repository. When new files are excluded, the destination starts at zero while the source retains its count. A change to the contents of an excluded file with no change in count can go undetected. The comparison skips chat edits and ignored untracked files.

The preview warns if the previous source changed, a comparison is unavailable or you selected an older copy. If the warning changes before transfer starts, you must review again. If history storage fails after a successful transfer, the result sets `historyError` so the panel can report that the transfer succeeded.

Pending reminders check chat status, reachability and layout through runtime calls without opening a terminal. The preview is the first step to read Git data. The worker serializes writes and saves `notified` before requesting a desktop notification. A restart cannot send a duplicate, but a failed delivery still counts as notified. `handoff.changed` updates the panel.

## Test coverage

- [Git tests](../../tests/git.test.ts) and [guard tests](../../tests/guards.test.ts) cover binary data, separate patches, paths, session files and failures. [History tests](../../tests/history.test.ts) cover late responses after reminder cancellation.
- The [panel test](../../plugins/workspace-handoff/src/panel.test.tsx) covers preview, confirmation and the return route. The [worker test](../../tests/worker.e2e.ts) covers repeated tickets, diverging states and restarts with simulated storage and notifications.
- The [four-repository round trip](../../tests/roundtrip.e2e.ts) uses isolated Orca profiles, a real Codex app server and local model responses. It checks the next model request too. Verify physical host changes, visible window switches and operating system notifications separately.
