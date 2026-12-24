# How Host Monitor collects readings

[User guide](user-guide.md) · [Configuration](configuration.md) · [Runtime client](../runtime-client.md)

The [manifest](../../plugins/host-monitor/orca-plugin.json) connects an HTML panel, a worker and a status bar item. The worker samples metrics and decides when to notify. The panel draws charts, so the worker only needs the latest reading and alert state for each host.

[HTML](../../plugins/host-monitor/src/panel.html), [CSS](../../plugins/host-monitor/src/panel.css) and SVG let the panel arrange bars, charts and process lists in a narrow sidebar. The panel also handles keyboard input and focus. After rendering, it restores focus using the host ID and button position.

## From request to reading

```mermaid
flowchart TD
    P[HTML panel] -->|monitor.list| W[Worker]
    P -->|monitor.save| W
    P -->|monitor.read per visible host| W
    W -->|Local| L[One shell invocation]
    W -->|Paired| R[Orca background terminal]
    R -->|No usable sample| D[diagnostics.memory]
    L --> S[Sample]
    R --> S
    D --> S
    S --> A[Status bar and alerts]
    S --> K[Panel charts]
```

1. [`panel.ts`](../../plugins/host-monitor/src/panel.ts) polls immediately and every five seconds. `monitor.list` returns hosts, active host and settings. The panel keeps at most one sample request in flight per visible host. Each response updates its own card so a slow host cannot hold up the others.
2. On the first list request, [`worker.ts`](../../plugins/host-monitor/src/worker.ts) reads saved preferences. Invalid values fall back to the defaults in [`protocol.ts`](../../plugins/host-monitor/src/protocol.ts), which also validates form and worker input. The worker waits up to 800 ms for the workspace context and host mapping.
3. The worker rejects unknown and hidden host IDs. Concurrent requests for the same host share one promise. Successful samples receive a timestamp. An individual metric can be missing. An unsuccessful read returns `null`.
4. The panel keeps the time series in memory and renders SVG paths. Equal timestamps produce a single point. Gaps longer than twelve seconds break the line to show outages.

## Local and remote execution

[`probe.ts`](../../plugins/host-monitor/src/probe.ts) defines one shell program for both paths. It switches to `/`, sets the search path and locale, and keeps names and form values out of the shell code. Starting a new remote terminal for every sample would add overhead.

| Path | Implementation | Trade-off |
| --- | --- | --- |
| Local | `execFile` starts `/bin/sh` per reading with a 4.2-second timeout and a 64 KiB output buffer. | No persistent process. Each poll includes startup and sampling time. |
| Paired | [`remote.ts`](../../plugins/host-monitor/src/remote.ts) opens a background terminal in the first eligible workspace. The program emits up to 120 numbered blocks, pausing four seconds after each sample. | One terminal serves many requests. The cap stops the process even if the desktop crashes. The next request can start a new one. |
| Fallback | If the terminal or sample fails, the worker reads `diagnostics.memory`. It can retry the terminal after 60 seconds. | RAM remains visible when diagnostics respond. CPU, disk and process data are unavailable. |

`terminal.read` can end partway through a block. `latest()` scans backwards for the last complete pair of `BEGIN n` and `END n` lines. While the process is running, the worker accepts the last complete block for up to twelve seconds. If no fresh data arrives, it releases the terminal and tries the fallback.

## How metrics are calculated

| Metric or platform | Method and limitations |
| --- | --- |
| Linux | Two reads of `/proc/stat` and `/proc/<pid>/stat` about a second apart yield CPU deltas. PID and start time identify processes. RAM is `MemTotal − MemAvailable`. In containers, system counters may cover the host while processes and mounts reflect only the container. |
| macOS | `iostat` reports idle time. The probe divides each process's CPU share from `ps` by the logical CPU count. `vm_stat` estimates RAM from anonymous, wired and compressed pages minus purgeable pages. |
| Processes | On the host, `awk` selects the five highest CPU and RAM readings separately. The parser combines matching PIDs. This keeps output short and transmits only short process names. |
| Disks | `df` supplies capacity and available space. The difference counts as used. Filters reduce virtual and internal mounts, group shared APFS containers and limit the list to 32 entries. |

## When monitoring ends

The manifest sets `whenHidden: "close"`. Closing the panel discards the timer and charts. Ten seconds after a host's last `monitor.read`, the worker discards that host's state and closes its terminal. Eleven seconds after the last `monitor.list`, the status bar shows **Paused**. Saving a hidden host stops monitoring it immediately. Collapsing a card affects only the display.

[Desktop notifications](configuration.md#desktop-notifications) depend on the previously critical metrics and the last alert time. This prevents repeated alerts during sustained load. Discarding a host's state resets the check.

## Verification

- [Metric and terminal tests](../../tests/monitor.test.ts) cover invalid readings, inclusive thresholds, truncated blocks and a late terminal.
- The [worker test](../../plugins/host-monitor/src/worker.test.ts) covers host selection, saved preferences, the RAM fallback and alerts using a simulated host.
- The [runtime test](../../tests/monitor.e2e.ts) checks sampling and terminal cleanup with a real Orca pairing. The [panel test](../../tests/monitor-panel.e2e.ts) uses Chrome or Chromium and a simulated Orca bridge at two widths. Verify actual desktop notification delivery separately.
