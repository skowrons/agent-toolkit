import { createRequire } from 'node:module'
import { existsSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export type Host = { id: string; name: string }
export interface Runtime {
  readonly id: string
  call<T>(method: string, params?: Record<string, unknown>): Promise<T>
}
export interface Fleet {
  hosts(): Promise<Host[]>
  connect(id: string): Promise<Runtime>
}

// Orca's own CLI owns profile resolution, transport encryption and pairing storage.
// This is the only module that knows its (private) installation layout.
export function runtimeRoot(): string {
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
  const cli = process.env.ORCA_CLI_COMMAND
  const contents = process.execPath.indexOf('.app/Contents/')
  const roots = [
    resources,
    contents < 0 ? null : process.execPath.slice(0, contents) + '.app/Contents/Resources',
    cli && cli.startsWith('/') && existsSync(cli)
      ? resolve(dirname(realpathSync(cli)), '..')
      : null,
    resolve(dirname(process.execPath), '../Resources'),
    join(dirname(process.execPath), 'resources'),
    '/Applications/Orca.app/Contents/Resources',
    '/opt/Orca/resources',
    '/opt/orca/resources'
  ]
  for (const base of roots) {
    if (!base) continue
    const root = join(base, 'app.asar.unpacked/out')
    if (existsSync(join(root, 'cli/runtime/client.js'))) return root
  }
  throw new Error('Orcas Runtime-Client fehlt. Bitte die Desktop-Installation prüfen.')
}

const chatCapabilities = [
  'aiVault.chat-rows.v1',
  'agent-session.structured.v1',
  'agent-session.structured.client-launch-mode.v1',
  'agent-session.structured.resume-history.v1',
  'agentSession.create.message.v1',
  'agent-session.item-detail.v1'
]

export function orcaFleet(profile?: string, root = runtimeRoot()): Fleet {
  const load = createRequire(join(root, 'cli/runtime/client.js'))
  const storeRoot = join(root, 'shared/remote-runtime/host-store')
  const storeMode = load(join(storeRoot, 'runtime-environment-store-execution.js'))
  if (!storeMode.environmentStoreRunsInline()) storeMode.useInlineEnvironmentStoreForCli()
  const { listEnvironments } = load(join(storeRoot, 'runtime-environment-store.js'))
  const data = profile ?? load('./profile/metadata.js').getDefaultUserDataPath()
  const { RuntimeClient } = load('./client.js')
  const { sendRemoteRuntimeRequestOnSocket: request } = load(
    join(root, 'shared/remote-runtime/requests/remote-runtime-request-socket.js')
  )
  const caps = [
    ...load('./connection/websocket-transport.js').CLI_CLIENT_CAPABILITIES,
    ...chatCapabilities
  ]
  async function hosts(): Promise<Host[]> {
    const saved: Host[] = await listEnvironments(data)
    return [
      { id: 'local', name: process.platform === 'darwin' ? 'Dieser Mac' : 'Dieser Rechner' },
      ...saved.map(({ id, name }) => ({ id, name }))
    ]
  }
  return {
    hosts,
    async connect(id) {
      if (!(await hosts()).some((h) => h.id === id))
        throw new Error('Host ist nicht mehr mit Orca verbunden.')
      // Explicit nulls prevent a shell's ORCA_PAIRING_CODE or ORCA_ENVIRONMENT redirecting local calls.
      const client = new RuntimeClient(data, 45_000, null, id === 'local' ? null : id)
      const connection = client.isRemote ? await client.resolveRemote() : null
      return {
        id,
        async call<T>(method: string, params?: Record<string, unknown>): Promise<T> {
          if (
            !connection ||
            !(
              method.startsWith('agentSession.') ||
              method.startsWith('aiVault.') ||
              method.startsWith('session.tabs.')
            )
          ) {
            return (await client.call(method, params)).result
          }
          // The CLI advertises chat support only for agent.read/send. The native methods
          // require an explicit capability handshake over the same paired connection.
          const reply = await request(
            connection,
            method,
            params,
            45_000,
            {},
            undefined,
            undefined,
            caps
          )
          if (!reply.ok) throw new Error(`${method} (${reply.error?.code || 'rpc_error'})`)
          return reply.result
        }
      }
    }
  }
}
