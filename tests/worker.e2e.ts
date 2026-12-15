import test from 'node:test'
import assert from 'node:assert/strict'
import { native } from './native.ts'
import { join } from 'node:path'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { sources } from '../plugins/workspace-handoff/src/catalog.ts'
import type { Job, Result, Review, Chat } from '../plugins/workspace-handoff/src/protocol.ts'

test(
  'built plugin, saved pairing, single repo, expired snapshot and no prompt',
  { timeout: 180_000 },
  async () => {
    const n = await native(true)
    const old = process.env.ORCA_USER_DATA_PATH
    try {
      process.env.ORCA_USER_DATA_PATH = n.profile
      const path = '../dist/workspace-handoff/build/worker.mjs'
      const { default: activate } = await import(path)
      const calls = new Map<string, (input: unknown) => Promise<Result<unknown>>>()
      const notices: string[] = []
      activate({
        panels: {
          handle: (name: string, handler: () => Promise<Result<unknown>>) =>
            calls.set(name, handler)
        },
        host: {
          call: async (method: string) => {
            notices.push(method)
          }
        }
      })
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
    } finally {
      if (old === undefined) delete process.env.ORCA_USER_DATA_PATH
      else process.env.ORCA_USER_DATA_PATH = old
      await n.stop()
    }
  }
)
