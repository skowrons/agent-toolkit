import test from 'node:test'
import assert from 'node:assert/strict'
import type { JsonValue } from 'orca/host'
import type { Fleet, Runtime } from '@skowrons/orca-runtime-client'
import { History, stateOf, type Task } from '../plugins/workspace-handoff/src/history.ts'
import { chatState } from '../plugins/workspace-handoff/src/codex.ts'

const task: Task = {
  id: 'todo',
  project: 'Demo',
  title: 'Run tests',
  places: [
    {
      hostId: 'local',
      host: 'Source',
      name: 'feature',
      repo: 'a',
      workspaceId: 'workspace',
      instanceId: 'original',
      session: 'chat',
      at: 10
    }
  ],
  watch: { to: 'remote', host: 'Target', repo: 'b', notified: false }
}

function store() {
  let data: JsonValue = null
  return {
    get: async () => structuredClone(data),
    set: async (_key: string, value: JsonValue) => {
      data = structuredClone(value)
    }
  }
}
test('a late poll cannot notify after cancellation, or repeat a notice after restart', async () => {
  const storage = store()
  const db = new History(storage)
  await db.save(() => task)
  assert.equal(await db.update(task, 'queued'), false)
  assert.equal(db.items()[0].state, 'queued')
  const cancelled = db.remove(task.id, false)
  assert.equal(await db.update(task, 'ready'), false)
  await cancelled
  assert.deepEqual(db.items(), [])
  await db.save(() => task)
  assert.deepEqual(await Promise.all([db.update(task, 'ready'), db.update(task, 'ready')]), [
    true,
    false
  ])
  const restored = new History(storage)
  await restored.load()
  assert.equal(restored.items()[0].reminder, 'notified')
  assert.equal(await restored.update(restored.get(task.id), 'ready'), false)
})

test('failed storage writes leave the previous list intact and subsequent writes still work', async () => {
  const storage = store()
  const db = new History(storage)
  await db.save(() => task)
  const set = storage.set
  storage.set = async () => {
    throw new Error('full')
  }
  await assert.rejects(db.remove(task.id, true), /full/)
  assert.equal(db.list().length, 1)
  storage.set = set
  await db.remove(task.id, true)
  assert.equal(db.list().length, 0)
})

test('a scheduled handoff waits for a quiet chat, a matching workspace and a reachable target', async () => {
  const page = { liveCursor: { epoch: 'e', sequence: 1 }, working: false }
  assert.equal(chatState({ ...page, working: true, actionablePromptIds: ['q'] }), 'input')
  assert.equal(chatState({ ...page, queuedMessages: [{}] }), 'queued')
  assert.equal(chatState({ ...page, backgroundTasks: [{ status: 'running' }] }), 'working')
  assert.equal(chatState({ ...page, liveCursor: { epoch: '', sequence: 0 } }), 'unavailable')
  let offline = true
  let instanceId = 'original'
  function runtime(id: string): Runtime {
    return {
      id,
      async call<T>(method: string) {
        switch (method) {
          case 'agentSession.history':
            return { ok: true, page } as T
          case 'worktree.list':
            return {
              worktrees: [{ id: 'workspace', hostId: 'local', repoId: 'a', instanceId }]
            } as T
          case 'project.list':
            return { projects: [] } as T
          case 'repo.list':
            return { repos: [{ id: id === 'local' ? 'a' : 'b' }] } as T
          default:
            throw new Error('Unexpected request ' + method)
        }
      }
    }
  }
  const fleet: Fleet = {
    hosts: async () => [],
    connect: async (id) => {
      if (id === 'remote' && offline) throw new Error('offline')
      return runtime(id)
    }
  }
  page.working = true
  assert.equal(await stateOf(fleet, task), 'working')
  page.working = false
  await assert.rejects(stateOf(fleet, task), /offline/)
  offline = false
  assert.equal(await stateOf(fleet, task), 'ready')
  instanceId = 'replacement'
  await assert.rejects(stateOf(fleet, task), /nicht mehr verfügbar/)
})
