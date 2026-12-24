# Contributing to Agent Toolkit

This monorepo has npm workspaces under `plugins/*`, `mcp-servers/*` and `packages/*`, plus skills under `skills/*`. Write public documentation in English. Address the reader as “you” and use the exact labels shown in the UI. Use fictional examples. Keep real user profile paths, chats, tokens and pairing addresses out of examples.

## Update documentation with each change

Check which pages a change affects and update them alongside the code and tests. Document the behavior that ships. Keep proposals separate.

| When you change | What to cover in `docs/<id>/` |
| --- | --- |
| Controls, labels, results or errors | In `user-guide.md`, walk through a complete task from opening the tool to verifying success. Cover common variations and specific recovery steps. |
| Settings, defaults, environment, permissions, stored data or limits | In `configuration.md`, explain where each setting lives, its default, valid inputs, scope, lifetime and effects. Distinguish user choices from fixed limits. For tools without settings, document prerequisites and per-operation options. |
| Data flow, protocols, storage, dependencies or safeguards | In `architecture.md`, link to the relevant code and tests. For each important decision, explain the problem, how the implementation addresses it and the trade-offs. Use evidence from the code. Avoid attributing motives to past authors. |

- For plugins, use the ID in `plugins/<id>/orca-plugin.json`. For MCP servers and skills, use the component directory name. Create all three pages and link them from the [documentation index](docs/README.md) and [repository README](README.md). Check links and installation examples when you rename or remove a component.
- [The build](scripts/build.mjs) copies `plugins/<id>/README.md` without the documentation directory. Keep packaged READMEs usable on their own. Cover installation, operation, access and data handling. Use absolute GitHub links to the full guides in packaged READMEs and relative links elsewhere in the repository.
- Keep shared installation and approval instructions in [docs/README.md](docs/README.md) and development and build instructions in the repository README. When changing the [runtime client](packages/orca-runtime-client/src/index.ts), review its [documentation](docs/runtime-client.md) and all affected plugin pages.
- Check permissions and entry points against the manifest. Check defaults and limits against the panel, protocol and worker. Verify commands against npm scripts and local CLI help. Keep generated files under `dist/`, `build/` and `.orca/` out of Git.

## Before finishing

1. For documentation changes, run `node --test tests/docs.test.ts` from the repository root. It checks component pages and local links. Review content, examples and diagrams manually as well.
2. For code or package changes, run `npm ci` followed by `npm run check` with Node.js 24, npm 11, Git and Orca Desktop. The full check includes the documentation tests.
3. Always run `npm run test:e2e` when changing the runtime client. The [integration tests](README.md#integration-tests) also require Codex and Chrome or Chromium. Report which checks ran and any that remain outstanding.
