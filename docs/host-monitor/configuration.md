# Configure Host Monitor

[Installation](../README.md#install-the-orca-plugins) · [User guide](user-guide.md) · [Architecture](architecture.md)

Open **Host Monitor → Settings** with the sliders icon. **Save** applies the form and **Cancel** discards your edits. The plugin needs no project configuration file.

## Host visibility and order

| Setting | Default | Effect |
| --- | --- | --- |
| Host checkbox | All visible | Unchecking a host hides its card and stops monitoring it. The Orca pairing stays intact. |
| ↑ and ↓ arrows | Local computer followed by saved Orca environments | Reorder cards. Newly added hosts appear after the hosts you have already sorted. |
| Card header | Expanded | Saves the collapsed state immediately, independently of the form. Sampling and alerts continue. |
| **Notify me about critical usage** | Off | Requests desktop notifications for all visible hosts. |

## Thresholds

Enter whole percentages for each row with `1 ≤ Warning < Critical ≤ 100`. Thresholds apply to every host. The comparison rounds readings to whole percentages and includes the boundary.

| Metric | Warning | Critical |
| --- | ---: | ---: |
| CPU | 70% | 90% |
| RAM | 75% | 90% |
| Disk | 80% | 90% |

With the defaults, CPU usage is normal at 69%, a warning at 70% and critical at 90%. If saving fails, check all three pairs. Equal values such as `90` and `90` are invalid. To restore the defaults, enter the values above, turn notifications off and save.

## Desktop notifications

The worker requests an alert when at least one metric on a host **becomes critical**. Alerts for that host are at least five minutes apart. CPU, RAM and Disk share the same interval. Disk uses the fullest file system.

With notifications enabled and only CPU crossing its default critical threshold, you might see this sequence.

| Time | CPU | Result |
| --- | ---: | --- |
| 10:00 | 92% | First notification |
| 10:06 | 93% | Still critical, no repeat |
| 10:07 | 72% | Warning |
| 10:08 | 91% | Critical again, eligible for a second notification |

A new critical event during the quiet interval does not trigger a delayed alert when the interval ends. Alert history lasts for the current monitoring session on that host. Allow Orca notifications in your operating system to receive them.

## Requirements, access and storage

- **Local sampling** requires Linux or macOS, `/bin/sh`, `awk` and `df`. Linux uses `/proc`. macOS also uses `sysctl`, `iostat`, `vm_stat` and `ps`.
- **Paired hosts** need the same utilities and a Git workspace local to their runtime with an absolute path. Archived and bare workspaces are ineligible. Orca may run the login shell and its startup files when opening the background terminal. If the terminal is unavailable, the worker tries Orca's memory diagnostics.
- The [manifest](../../plugins/host-monitor/orca-plugin.json) requests `workspace:read` to identify the active host, `storage:own` to store preferences and `notifications:show` for alerts. The worker also runs system commands as your user.
- Plugin storage under `preferences` contains thresholds, host IDs for ordering, visibility and collapsed state, and the notification switch. The selected process view and charts stay in the panel. Orca may retain terminal output containing metrics, short process names, PIDs and mount points. The probe does not print process arguments.

The five-second polling interval, chart window and notification interval are fixed in the code. See [architecture](architecture.md) for sampling details and limitations.
