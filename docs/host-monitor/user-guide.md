# Use Host Monitor

[Installation](../README.md#install-the-orca-plugins) · [Configuration](configuration.md) · [Architecture](architecture.md)

Use Host Monitor to see whether a slow build is consuming resources locally or on a paired server. **Monitoring and alerts run only while the panel is open.**

## Investigate a slow build

1. Select the workspace running the build in Orca. Open **Host Monitor** using the activity icon in the right sidebar.
2. Look for **Active** on the workspace host's card. Orca shows this label when it can identify the host. **Local** marks the desktop. Check the name if several hosts are visible.
3. Start the build and watch CPU, RAM and disk usage. Each chart shows five minutes on a 0–100% scale. Select **Refresh** to request a reading immediately. A remote server may return the same sample again until the next complete one is available.
4. Open **Top 5 processes**. Switch between **CPU** and **RAM** to find the biggest consumers. Use the process ID (PID) beside each name to distinguish instances with the same name.
5. Click a host's header to collapse the card. Its summary stays current. To stop polling a host, uncheck it in **Settings** and select **Save**.

## Interpret the readings

- **CPU** is a fraction of total capacity. Using one of eight equally powerful logical cores can show about 12.5%.
- **RAM** estimates host memory usage. The process list shows resident memory per process. The five entries account for only part of the total.
- **Disk** shows usage per mounted file system. Hover over a bar to see available space. The summary uses the highest percentage used.

The left status bar summarizes the active visible host. If Orca cannot identify it or it is hidden, the first visible host in **Orca's host list** wins. The arrows in Settings control the order of cards in the panel.

## Get low-memory alerts

In **Settings**, set **RAM** to `80` under **Warning** and `95` under **Critical**. Enable **Notify me about critical usage** and select **Save**. The warning starts at 80% and an alert can appear at 95%. The switch also covers CPU and disks. See [desktop notifications](configuration.md#desktop-notifications) for repeat alerts.

## Troubleshoot missing readings

| Display | What to do |
| --- | --- |
| **Paused** | Reopen the panel. Closing it stops polling and clears chart history. |
| **All hosts are hidden** | Check the hosts you want in **Settings** and select **Save**. |
| **Orca connections unavailable** | Local readings are still available. Check the desktop installation and pairings in your Orca profile. |
| **No native Git workspace · RAM only** | Open a local Git checkout on the paired host. Keep the panel open. It retries the terminal after about a minute. |
| **Monitoring process unavailable · RAM only** | Check that the host can start an Orca terminal with `/bin/sh` and the required [system utilities](configuration.md). |
| **Offline or unable to collect metrics** | Check the connection and select **Refresh**. **Last seen** shows when a sample last succeeded. |
| **–** | The metric is unavailable. A missing reading is different from 0% usage. |
