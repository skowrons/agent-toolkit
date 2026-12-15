import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { arg, Stage, usingStages } from '../plugins/workspace-handoff/src/channel.ts'
import {
  createChat,
  idleCursor,
  prepareLog,
  rolloutInfo
} from '../plugins/workspace-handoff/src/codex.ts'
import { normalizeMembers, sameLayout } from '../plugins/workspace-handoff/src/git.ts'
import { review } from '../plugins/workspace-handoff/src/handoff.ts'
import { attempt } from '../plugins/workspace-handoff/src/worker.ts'
import type { Runtime } from '@skowrons/orca-runtime-client'

test('only transfer an idle chat with no queued turns or unresolved approvals', () => {
  const ready = { working: false, liveCursor: { epoch: 'test', sequence: 1 } }
  assert.equal(idleCursor(ready), 'test-1')
  for (const partial of [
    { working: true },
    { queuedMessages: [{}] },
    { actionablePromptIds: ['a'] },
    { backgroundTasks: [{ status: 'running' }] }
  ]) {
    assert.throws(() => idleCursor({ ...ready, ...partial }), /beenden/)
  }
})
test('an independent copy changes IDs without altering message text or tool data', () => {
  const id = randomUUID(),
    next = randomUUID()
  const records = [
    { type: 'session_meta', payload: { id, session_id: id } },
    ...Array.from({ length: 270 }, (_, i) => ({
      type: 'event_msg',
      payload: { thread_id: id, text: `message ${i}, ${id}` }
    })),
    { type: 'response_item', payload: { type: 'function_call_output', output: id } }
  ]
  const raw = Buffer.from(records.map((r) => JSON.stringify(r)).join('\n') + '\n')
  assert.deepEqual(prepareLog(raw, id, id), raw)
  const copy = prepareLog(raw, id, next)
    .toString()
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))
  assert.equal(copy.length, 272)
  assert.equal(copy[0].payload.id, next)
  assert.equal(copy[0].payload.session_id, next)
  assert.equal(copy[1].payload.thread_id, next)
  assert.equal(copy[270].payload.text, 'message 269, ' + id)
  assert.equal(copy.at(-1).payload.output, id)
})
test('reject the wrong transcript, unsupported dependencies, partial records and unrelated paths', () => {
  const id = randomUUID()
  const meta = (fields: object) =>
    Buffer.from(JSON.stringify({ type: 'session_meta', payload: { id, ...fields } }) + '\n')
  assert.throws(
    () => prepareLog(meta({ history_base: { thread_id: randomUUID() } }), id, id),
    /übergeordnete/
  )
  assert.throws(() => prepareLog(meta({ id: randomUUID() }), id, id), /Sitzungs-ID/)
  assert.throws(() => prepareLog(meta({}).subarray(0, -1), id, id), /schreibt/)
  const session = {
    sessionId: id,
    agent: 'codex',
    filePath: `/home/user/.codex/sessions/2026/12/14/rollout-2026-12-14T01-02-03-${id}.jsonl`
  }
  assert.equal(rolloutInfo(session).date, '2026/12/14')
  for (const filePath of [
    '/home/user/.codex/auth.json',
    session.filePath + '.zst',
    session.filePath.replace(id, randomUUID()),
    session.filePath.replace('/sessions/', '/../sessions/')
  ]) {
    assert.throws(() => rolloutInfo({ ...session, filePath }))
  }
})
test('a chat refusal does not fall back to a blank session', async () => {
  let count = 0
  const runtime: Runtime = {
    id: 'local',
    async call<T>(method: string) {
      ++count
      assert.equal(method, 'agentSession.create')
      return { ok: false, refusal: { details: { reason: 'transcriptNotFound' } } } as T
    }
  }
  await assert.rejects(createChat(runtime, 'test', randomUUID(), ''), /transcriptNotFound/)
  assert.equal(count, 1)
})
test('unknown, repeated and escaping repo paths cannot be used in a shell job', () => {
  for (const paths of [
    ['a', 'a'],
    ['../a'],
    ['/private/etc'],
    ['one/../../two'],
    ['a/.git'],
    ['a\nb'],
    []
  ])
    assert.throws(() => normalizeMembers(paths))
  assert.throws(() => sameLayout(normalizeMembers(['one']), normalizeMembers(['two'])))
  assert.equal(arg("test'file"), "'test'\\''file'")
})
test('a host cannot be transferred to itself', async () => {
  const input = { from: 'local', to: 'local', repo: 'a', chat: 'test', untracked: false }
  await assert.rejects(
    review(
      {
        hosts: async () => [],
        connect: async () => {
          throw new Error('unexpected connection')
        }
      },
      input
    ),
    /unterschiedliche/
  )
})
test('failure during cleanup preserves the original error and names the directory', async () => {
  const stage = new Stage(
    {
      id: 'local',
      call: async () => {
        throw Error('unexpected')
      }
    },
    { id: 'a', hostId: 'local', path: '/test' }
  )
  stage.clean = async () => {
    throw new Error('offline')
  }
  await assert.rejects(
    usingStages([stage], async () => {
      throw new Error('transfer failed')
    }),
    /transfer failed.*\/test\/\.orca-handoff-/
  )
})
test('pairing addresses do not appear in UI errors', async () => {
  const r = await attempt(async () => {
    throw new Error('failed orca://pair?secret=test or wss://test.invalid/token')
  })
  assert.deepEqual(r, { ok: false, error: 'failed [Host] or [Host]' })
})
