import { createServer } from 'node:http'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fixture } from './fixture.ts'
import { orcaFleet, runtimeRoot, type Runtime } from '@skowrons/orca-runtime-client'
import { createChat } from '../plugins/workspace-handoff/src/codex.ts'

// Exercise the actual Codex app-server while keeping every model request on loopback.
export async function native(single = false) {
  const f = fixture()
  const inputs: string[] = []
  const model = createServer(async (req, res) => {
    if (req.method !== 'POST' || !req.url?.includes('/responses')) {
      res.writeHead(404)
      res.end()
      return
    }
    const bufs: Buffer[] = []
    for await (const buf of req) bufs.push(buf)
    inputs.push(JSON.stringify(JSON.parse(Buffer.concat(bufs).toString()).input))
    const n = inputs.length
    const id = 'resp_' + n
    const text = 'Orca-fixture-answer-' + n
    const item = {
      type: 'message',
      id: 'msg_' + n,
      role: 'assistant',
      phase: 'final_answer',
      status: 'completed',
      content: [{ type: 'output_text', text, annotations: [] }]
    }
    const events = [
      { type: 'response.created', response: { id, status: 'in_progress', output: [] } },
      {
        type: 'response.output_item.added',
        output_index: 0,
        item: { ...item, status: 'in_progress', content: [] }
      },
      {
        type: 'response.output_text.delta',
        item_id: item.id,
        output_index: 0,
        content_index: 0,
        delta: text
      },
      { type: 'response.output_item.done', output_index: 0, item },
      {
        type: 'response.completed',
        response: {
          id,
          status: 'completed',
          output: [item],
          usage: { input_tokens: 42, output_tokens: 11, total_tokens: 53 }
        }
      }
    ]
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end(
      events.map((e) => 'event: ' + e.type + '\ndata: ' + JSON.stringify(e) + '\n\n').join('')
    )
  })
  await new Promise<void>((r) => model.listen(0, '127.0.0.1', r))
  const url = 'http://127.0.0.1:' + (model.address() as { port: number }).port + '/v1'
  const setup = (name: string) => {
    const vars = f.env(name)
    const home = vars.CODEX_HOME!
    mkdirSync(home)
    vars.OPENAI_BASE_URL = url
    writeFileSync(
      join(home, 'config.toml'),
      `model = "gpt-5.3-codex"
model_provider = "orca_test"
cli_auth_credentials_store = "file"
check_for_update_on_startup = false
[analytics]
enabled = false
[model_providers.orca_test]
name = "OrcaLocalOnly"
base_url = "${url}"
wire_api = "responses"
request_max_retries = 0
stream_max_retries = 0
stream_idle_timeout_ms = 4800
`
    )
    return vars
  }
  async function stop() {
    model.close()
    model.closeAllConnections()
    await f.stop()
  }
  try {
    const local = setup('local'),
      remote = setup('remote')
    const profile = local.ORCA_USER_DATA_PATH!
    const fleet = orcaFleet(profile)
    const [, offer] = await Promise.all([f.serve(local), f.serve(remote)])
    const load = createRequire(join(runtimeRoot(), 'cli/runtime/client.js'))
    const store = load(
      join(runtimeRoot(), 'shared/remote-runtime/host-store/runtime-environment-store.js')
    )
    const { id } = await store.addEnvironmentFromPairingCode(profile, {
      name: 'test server',
      pairingCode: offer
    })
    const reg = async (hostId: string) => {
      const r = await fleet.connect(hostId)
      const members = ['web', 'app', 'api', 'shared']
      const path = f.project('project-' + hostId, members)
      if (single) await r.call('repo.add', { path: join(path, 'web') })
      else
        await r.call('projectGroup.importNested', {
          parentPath: path,
          groupName: 'Handoff test',
          projectPaths: members.map((m) => join(path, m)),
          mode: 'project'
        })
      const { repos } = await r.call<{ repos: { id: string }[] }>('repo.list', {})
      return { r, repo: repos[0].id }
    }
    const a = await reg('local'),
      b = await reg(id)
    const { worktree } = await a.r.call<{ worktree: { id: string; hostId: string; path: string } }>(
      'worktree.create',
      {
        repo: 'id:' + a.repo,
        name: 'source-test',
        setupDecision: 'skip',
        activate: false,
        noParent: true
      }
    )
    const chat = await createChat(a.r, worktree.id, undefined, 'fixture-user-1')
    const page = await waitForAnswer(a.r, chat, 1)
    return { ...f, stop, a, b, fleet, profile, worktree, chat, inputs, page }
  } catch (e) {
    await stop()
    throw e
  }
}

export async function waitForAnswer(r: Runtime, sessionId: string, count: number) {
  for (let i = 0; i < 60; i++) {
    await delay(240)
    const { page } = await r.call<{ page: Record<string, unknown> }>('agentSession.history', {
      sessionId,
      direction: 'tail',
      limit: 32
    })
    if (JSON.stringify(page).includes('Orca-fixture-answer-' + count) && !page.working) return page
  }
  throw new Error('Missing test response for step ' + count)
}
