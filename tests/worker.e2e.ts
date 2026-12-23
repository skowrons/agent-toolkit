import test from 'node:test'
import assert from 'node:assert/strict'
import { native } from './native.ts'
import { join } from 'node:path'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { sources } from '../plugins/workspace-handoff/src/catalog.ts'
import type {
  Job,
  Result,
  Review,
  Chat,
  HistoryItem,
  Comparison
} from '../plugins/workspace-handoff/src/protocol.ts'

test(
  'built plugin, saved pairing, single repo, expired snapshot and no prompt',
  { timeout: 180_000 },
  async (t) => {
    const n = await native(true)
    const old = process.env.ORCA_USER_DATA_PATH
    try {
      process.env.ORCA_USER_DATA_PATH = n.profile
      const path = '../dist/workspace-handoff/build/worker.mjs'
      const { default: activate, deactivate } = await import(path)
      t.after(() => deactivate())
      const calls = new Map<string, (input: unknown) => Promise<Result<unknown>>>()
      const notices: string[] = []
      let stored: unknown = null
      const api = {
        storage: {
          get: async () => structuredClone(stored),
          set: async (_key: string, data: unknown) => {
            stored = structuredClone(data)
          }
        },
        log: (msg: string) => assert.fail(msg),
        panels: {
          post: () => {},
          handle: (name: string, handler: () => Promise<Result<unknown>>) =>
            calls.set(name, handler)
        },
        host: {
          call: async (method: string) => {
            if (method === 'notifications.show') notices.push(method)
          }
        }
      }
      activate(api)
      async function invoke<T>(name: string, params?: unknown) {
        const response = await calls.get('handoff.' + name)!(params)
        if (!response.ok) throw new Error(response.error)
        return response.value as T
      }
      const finish = async (ticket: string) => {
        let job = await invoke<Job>('start', { ticket, prompt: '' })
        while (job.state === 'running') job = await invoke<Job>('status', { ticket })
        return job.result
      }
      const hosts = await invoke<{ value: string }[]>('hosts')
      assert.deepEqual(
        hosts.map((h) => h.value),
        ['local', n.b.r.id]
      )
      const [chat] = await invoke<Chat[]>('chats', { host: 'local' })
      assert.equal(chat.value, n.chat)
      const select = { chat: n.chat, repo: n.b.repo, from: 'local', to: n.b.r.id, untracked: false }
      const stale = await invoke<Review>('review', select)
      writeFileSync(join(n.worktree.path, 'sample'), 'after review\n')
      const invalid = await finish(stale.ticket)
      assert.equal(invalid.ok, false)
      if (!invalid.ok) assert.match(invalid.error, /geändert/)
      writeFileSync(join(n.worktree.path, 'new'), 'not selected')
      const preview = await invoke<Review>('review', select)
      assert.equal(preview.repos[0].untracked, 1)
      const result = await finish(preview.ticket)
      if (!result.ok) throw new Error(result.error)
      assert.equal(result.value.sent, false)
      assert.deepEqual(await finish(preview.ticket), result)
      assert.equal(n.inputs.length, 1)
      const [dest] = await sources(n.b.r)
      assert.equal(dest.session.sessionId, result.value.thread)
      assert.equal(readFileSync(join(dest.wt.path, 'sample'), 'utf-8'), 'after review\n')
      assert.ok(!existsSync(join(dest.wt.path, 'new')))
      assert.equal(notices.length, 2)
      deactivate()
      activate(api)
      const [task] = await invoke<HistoryItem[]>('history')
      assert.equal(task.route.length, 2)
      assert.equal(task.workspace, preview.name)
      assert.deepEqual(task.next, {
        from: n.b.r.id,
        to: 'local',
        chat: result.value.session,
        repo: n.a.repo
      })
      const before = await invoke<Comparison>('compare', { id: task.id })
      assert.equal(before.currentChanged, false)
      assert.equal(before.previousChanged, false)
      assert.equal((await invoke<HistoryItem[]>('remind', task.next))[0].reminder, 'pending')
      for (let i = 0; i < 50 && notices.length < 3; i++)
        await new Promise((resolve) => setTimeout(resolve, 150))
      assert.equal(notices.length, 3)
      deactivate()
      activate(api)
      assert.equal((await invoke<HistoryItem[]>('history'))[0].reminder, 'notified')
      writeFileSync(join(dest.wt.path, 'sample'), 'on the other host')
      const back = { ...task.next, untracked: false }
      const planned = await invoke<Review>('review', back)
      assert.equal(planned.warning, undefined)
      writeFileSync(join(n.worktree.path, 'sample'), 'edited independently')
      const cancelled = await finish(planned.ticket)
      assert.ok(!cancelled.ok && cancelled.error.includes('Vergleich'))
      const after = await invoke<Comparison>('compare', { id: task.id })
      assert.ok(after.currentChanged && after.previousChanged)
      const warned = await invoke<Review>('review', back)
      assert.match(warned.warning ?? '', /beiden Seiten/)
      const returned = await finish(warned.ticket)
      if (!returned.ok) throw new Error(returned.error)
      const history = await invoke<HistoryItem[]>('history')
      assert.equal(history.length, 1)
      assert.equal(history[0].id, task.id)
      assert.equal(history[0].route.length, 3)
      assert.equal(history[0].next.chat, returned.value.session)
      assert.equal(history[0].reminder, 'off')
      assert.equal(readFileSync(join(n.worktree.path, 'sample'), 'utf-8'), 'edited independently')
      assert.equal(notices.length, 5)
      assert.deepEqual(await invoke('forget', { id: task.id }), [])
      deactivate()
    } finally {
      if (old === undefined) delete process.env.ORCA_USER_DATA_PATH
      else process.env.ORCA_USER_DATA_PATH = old
      await n.stop()
    }
  }
)
