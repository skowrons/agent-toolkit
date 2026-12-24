# Agent Toolkit

Orca plugins, an independent MCP server and a skill for coordinating agents. Install only the components you need.

**[Installation and permissions](docs/README.md)** · [Shared runtime client](docs/runtime-client.md) · [Contributing](AGENTS.md)

| Component | What it does | Documentation |
| --- | --- | --- |
| [Host Monitor](plugins/host-monitor/README.md) | Track CPU, memory, disks and processes on your computer and paired Orca hosts. | [User guide](docs/host-monitor/user-guide.md) · [Configuration](docs/host-monitor/configuration.md) · [Architecture](docs/host-monitor/architecture.md) |
| [Workspace Handoff](plugins/workspace-handoff/README.md) | Transfer a Codex chat and Git changes between hosts, set a return reminder and compare both copies. | [User guide](docs/workspace-handoff/user-guide.md) · [Configuration](docs/workspace-handoff/configuration.md) · [Architecture](docs/workspace-handoff/architecture.md) |
| [Voice Calls MCP](mcp-servers/voice-calls/README.md) | Let bots ask questions by phone using GPT-Live and SIP, with separate access and shared call limits. | [User guide](docs/voice-calls/user-guide.md) · [Configuration](docs/voice-calls/configuration.md) · [Architecture](docs/voice-calls/architecture.md) |
| [Front Desk](skills/front-desk/SKILL.md) | Collect decisions that need your input and apply your callback rules. | [User guide](docs/front-desk/user-guide.md) · [Configuration](docs/front-desk/configuration.md) · [Architecture](docs/front-desk/architecture.md) |

## Try a callback

Start with the [keyless simulation](docs/voice-calls/user-guide.md) and give a bot the [Front Desk skill](docs/front-desk/user-guide.md). Choose which events wake the bot and which questions warrant a call. Voice Calls checks the contact list, quiet hours and call limits. Only live mode places real calls.

## Development

Use Node.js 24, npm 11 and Git. The plugins and the full check also require Orca Desktop 1.4.312 or later with the `orca` CLI.

```sh
npm ci
npm run check
```

The full check generates local Orca types, checks TypeScript, builds the plugins and MCP server, runs the [tests](tests) and validates the panels and packages in Orca. Installable plugins appear in `dist/host-monitor` and `dist/workspace-handoff`. The server builds to `mcp-servers/voice-calls/build/`.

| Command | Scope |
| --- | --- |
| `node --test tests/docs.test.ts` | Documentation structure and local links. Enough for documentation-only changes. |
| `npm run check:plugins` | Orca types, plugin builds and unit tests |
| `npm run check:mcp` | MCP type checks, builds and tests without Orca |
| `npm run check:skills` | Skill metadata without Orca |

[CI](.github/workflows/check.yml) selects affected components and checks documentation even for text-only changes.

## Integration tests

```sh
npm run test:e2e
```

Install `codex` and Google Chrome, or set `ORCA_TEST_BROWSER` to the absolute path of a Chromium executable. For a nonstandard Orca installation, set `ORCA_CLI_COMMAND` to the CLI under `resources/bin/`.

The tests run sequentially because each isolated Orca profile needs temporary space for its runtime. Host Monitor uses a paired loopback server and a simulated Orca bridge at two panel widths. Handoff tests create disposable home directories, Git repositories, two loopback servers and an isolated pairing per test. Codex talks to a local HTTP stub with fixed responses. The tests inspect the next model request without using a production model, personal accounts or real projects.

Always run the integration tests after changing the runtime client. It accesses version-specific modules inside the installed Orca app. The plugin workers need only Orca and built-in Node modules at runtime.

## Adding components

`plugins/*`, `mcp-servers/*` and `packages/*` are independently versioned npm workspaces. Run `npm pack --workspace=mcp-servers/voice-calls` to create a standalone npm archive. Skills live in `skills/<name>/SKILL.md` and declare their version in `metadata.version`. Keep private configuration, phone numbers and credentials outside the repository.

Each plugin has a manifest and npm scripts. Use [Workspace Handoff](plugins/workspace-handoff/package.json) as a starting point for a worker and panel. [The build script](scripts/build.mjs) bundles `src/worker.ts` into `build/worker.mjs` and copies the manifest, README and panel files. Include any extra panel assets in the package and write the [three documentation pages](AGENTS.md).

`npm run format` formats the source. Generated Orca types, worker bundles and packaged builds stay out of Git.
