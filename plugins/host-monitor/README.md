# Host Monitor

Select the activity icon in Orca's right sidebar to check CPU, memory, disks and processes on your desktop and paired Linux or macOS hosts.

[Full user guide, configuration and architecture on GitHub](https://github.com/skowrons/agent-toolkit/blob/master/docs/host-monitor/user-guide.md)

## Install

Run these commands in the repository root with Node.js 24, npm 11, Git and Orca Desktop 1.4.312 or later.

```sh
npm ci
npm run build --workspace=plugins
orca plugin inspect ./dist/host-monitor --json
orca plugin install ./dist/host-monitor --json
```

If Orca returns `approval_required`, review the permissions and build fingerprint. Orca provides the approval command. Install the plugin only on the desktop where you use the sidebar.

## Read the panel

- **Active** marks the host of the selected workspace. The left status bar shows that host's readings or those of the first visible host in Orca's list. **Disk** in the summary shows the highest percentage used across disks.
- Open **Top 5 processes** and switch between **CPU** and **RAM**. The gray number is the process ID. CPU measures a share of total computing capacity. RAM is resident memory.
- Charts show the past five minutes. The panel polls every five seconds. **Refresh** requests a reading immediately. Remote hosts return their latest complete sample.
- In **Settings**, choose which hosts to show, reorder them, set thresholds and enable notifications. Select **Save**. Collapsed cards keep updating. Hidden hosts are no longer polled.

| Metric | Warning | Critical |
| --- | ---: | ---: |
| CPU | 70% | 90% |
| RAM | 75% | 90% |
| Disk | 80% | 90% |

Notifications are off by default. During monitoring the worker reports a newly critical metric at most once per host every five minutes. Closing the panel stops polling. After ten seconds without a request the worker releases its monitoring terminal. The status bar soon shows **Paused**.

## Access and data

The `trusted-worker` runs as your user. It reads workspace context, stores display preferences and can request desktop notifications. Orca's internal pairing interfaces may change with updates.

On each visible paired host the worker starts a background terminal in the first eligible native Git workspace. Orca may load your login shell and startup files. The probe switches to `/` and runs a fixed shell program. It leaves project files untouched and installs no service. The process exits after 120 samples. If the panel stays open, the worker restarts it as needed.

Without a suitable workspace or a working probe, the worker tries Orca's memory diagnostics. A dash indicates missing data. SSH-only destinations without an Orca pairing are unavailable.

The plugin keeps no reading history on disk. Terminal output includes metrics, short process names, PIDs and mount points. It excludes process arguments. Orca may retain terminal output.
