# Install plugins, MCP servers and skills

| Goal | User guide | Settings and limits | Implementation |
| --- | --- | --- | --- |
| Check system usage on a computer or server | [Host Monitor](host-monitor/user-guide.md) | [Hosts, thresholds and alerts](host-monitor/configuration.md) | [Sampling and lifecycle](host-monitor/architecture.md) |
| Continue a Codex chat on another host | [Workspace Handoff](workspace-handoff/user-guide.md) | [Projects, files and next task](workspace-handoff/configuration.md) | [Git transfer, chat and history](workspace-handoff/architecture.md) |
| Ask a question by phone | [Voice Calls MCP](voice-calls/user-guide.md) | [Access, SIP and limits](voice-calls/configuration.md) | [MCP, calls and storage](voice-calls/architecture.md) |
| Collect decisions across agents | [Front Desk](front-desk/user-guide.md) | [Bot rules and access](front-desk/configuration.md) | [Triggers, tools and limits](front-desk/architecture.md) |

## Grant access to the MCP server and skill

- **Voice Calls** runs as a separate process. Start [locally over stdio](voice-calls/user-guide.md) or give bots [separate HTTP credentials](voice-calls/configuration.md#http-access). Enable it only for selected bots. Test your rules in `simulate` mode first. Each authorized request in `live` mode can incur charges.
- **Front Desk** is a [skill for your bot](front-desk/user-guide.md). Copy or link the skill directory into your client's skills directory. Choose the trigger, permitted projects and contact in the bot. You can start with chat only and enable calling later.

## Install the Orca plugins

Install each plugin once on the **desktop where you use the sidebar**. For a local Host Monitor reading, that computer is all you need. Remote access uses existing Orca pairings. SSH alone is insufficient.

### 1. Build the packages

Use Orca Desktop 1.4.312 or later with the `orca` CLI, Git, Node.js 24 and npm 11. Open Orca and enable plugins under **Settings → Plugins** if needed. Run these commands on the desktop. If you already have the repository, start with `npm ci` in its root directory.

```sh
git clone https://github.com/skowrons/agent-toolkit.git
cd agent-toolkit
npm ci
npm run build --workspace=plugins
```

The build creates two standalone directories under `dist/`. You can also use an existing verified build. The examples below assume you are in the repository root.

### 2. Inspect and install

Both plugins run as `trusted-worker` with your account's permissions. Review the source, package contents and requested access before approving each build.

**Host Monitor** reads workspace context and runs system queries. It can start a background terminal on visible paired hosts. [Access details](host-monitor/configuration.md)

```sh
orca plugin inspect ./dist/host-monitor --json
orca plugin install ./dist/host-monitor --json
```

**Workspace Handoff** reads chat and Git data. It can create workspaces and chats on the destination and send a message to Codex. [Access details](workspace-handoff/configuration.md)

```sh
orca plugin inspect ./dist/workspace-handoff --json
orca plugin install ./dist/workspace-handoff --json
```

If Orca returns `approval_required`, review the permissions and fingerprint. If you trust the package, run the command Orca provides with `--approve` for that exact build. For `approval_stale`, inspect the current build again.

### 3. Open and verify

Open a workspace in Orca and select **Host Monitor** or **Workspace Handoff** in the right sidebar.

- In [Host Monitor](host-monitor/user-guide.md), the **Local** card should show readings after the first sample.
- In [Workspace Handoff](workspace-handoff/user-guide.md), look for the host selectors or **Tasks**. **Connect a second host** means you still need a pairing.

If a panel is missing, check its status and plugin key with `orca plugin list --json`. The local builds use `local.host-monitor` and `local.workspace-handoff`.

| Status | Next step |
| --- | --- |
| `running` or `idle` | Open the panel from the CLI if needed, e.g. `orca plugin open local.host-monitor --json`. |
| `pending` | Review the pending approval. |
| `disabled` | Enable the plugin in settings. |
| `errored` | Read the log with a command such as `orca plugin logs local.workspace-handoff --json`. Remove sensitive details before sharing. |
| `invalid` | Inspect the directory again with `orca plugin inspect` and address the reported errors. |

## Update a plugin

Orca copies files when you install from a directory. Rebuild in the original repository, inspect the new build and update the installed plugin. For Host Monitor, run the following commands.

```sh
npm run build --workspace=plugins
orca plugin inspect ./dist/host-monitor --json
orca plugin update local.host-monitor --json
```

For Workspace Handoff, use `./dist/workspace-handoff` and `local.workspace-handoff`. Review any new approval request as you did during installation.

[Repository](../README.md) · [Shared runtime client](runtime-client.md) · [Documentation guidelines](../AGENTS.md)
