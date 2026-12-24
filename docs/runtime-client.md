# How plugins connect to Orca hosts

[Documentation](README.md) · [Host Monitor](host-monitor/architecture.md) · [Workspace Handoff](workspace-handoff/architecture.md)

Both workers use [`@skowrons/orca-runtime-client`](../packages/orca-runtime-client/src/index.ts). This package connects to the installed Orca runtime. Each plugin chooses the methods to call and validates the results.

```mermaid
flowchart LR
    M[Host Monitor] --> F[orcaFleet]
    H[Workspace Handoff] --> F
    F --> P[Orca profile and pairings]
    F --> C[RuntimeClient]
    C --> L[Local runtime]
    C --> R[Paired runtime]
    F -->|Native chat methods| S[Orca socket with chat capabilities]
    S --> R
```

## Connection sequence

1. **Find the installation.** The worker creates a `Fleet` on first use. `runtimeRoot()` searches Orca's resources, including locations relative to the executable and an existing absolute `ORCA_CLI_COMMAND`. It looks for `app.asar.unpacked/out/cli/runtime/client.js` and loads the corresponding modules from the installed app.
2. **List hosts.** `hosts()` returns `local` first, followed by environments saved in the desktop profile with their IDs and display names. A saved host can be offline. Tests can pass an isolated profile to `orcaFleet(profile)`.
3. **Resolve the destination.** `connect(id)` checks the ID against the list again. Explicit `null` arguments when constructing `RuntimeClient` prevent shell variables such as `ORCA_PAIRING_CODE` and `ORCA_ENVIRONMENT` from redirecting local calls.
4. **Send a request.** `Runtime.call()` delegates local and ordinary remote requests to Orca's client. For remote `agentSession.`, `aiVault.` and `session.tabs.` methods, the adapter advertises additional chat capabilities over the resolved connection. Both paths use a 45-second timeout per runtime call.

## Design trade-offs

| Choice | Benefit | Limitation |
| --- | --- | --- |
| Reuse Orca's pairings and transport | Orca manages connections and credentials. The destination needs no additional plugin service. | You can only select hosts known to the profile. |
| Load internal modules in one place | Both plugins share installation and profile resolution. [The build](../scripts/build.mjs) bundles the adapter into each worker. | Paths, RPC formats and capabilities vary across Orca versions. Type checking cannot establish runtime compatibility. |
| Advertise extra capabilities for remote chat methods | The standard CLI connection advertises the capabilities needed to resume native sessions only on certain agent calls. The dedicated connection allows the chat to resume. | Both runtimes must support these features. Handoff checks support before transferring. |

Manifests declare plugin API access. A `trusted-worker` can also use Node modules and the internal client under your user account. The configuration guides describe the commands each worker runs and the data it touches.

## Verify changes

Run `npm run check` in the repository root and always run `npm run test:e2e` after changing the runtime client. The [fixture](../tests/fixture.ts) starts isolated profiles and local servers. [Host Monitor](../tests/monitor.e2e.ts) checks terminal cleanup, [Handoff](../tests/roundtrip.e2e.ts) checks chat history across runtimes and the [worker test](../tests/worker.e2e.ts) checks saved pairing. See [integration test prerequisites](../README.md#integration-tests).
