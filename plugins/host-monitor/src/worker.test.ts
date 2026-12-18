import { test, assert, mockHost, mountWorker } from 'orca/testing'
import type { Fleet } from '@skowrons/orca-runtime-client'
const bundle = '../build/worker.mjs'
const { register }: typeof import('./worker') = await import(bundle)
import { defaults } from './protocol'

test('uses the focused runtime for status, persists preferences and rate limits alerts', async () => {
  const notices: unknown[] = []
  const status: { text: string }[] = []
  const host = mockHost({
    results: {
      'workspace.readContext': {
        workspaceId: 'a',
        terminals: [],
        branch: 'main',
        displayName: 'test'
      },
      'workspace.list': {
        workspaces: [
          {
            id: 'a',
            kind: 'worktree',
            path: '/test',
            branch: 'main',
            name: 'test',
            hostId: 'runtime:build'
          }
        ],
        truncated: false,
        statusTruncated: false
      },
      'notifications.show': (v: unknown) => {
        notices.push(v)
        return { ok: true }
      },
      'statusBar.update': (v: { text: string }) => {
        status.push(v)
        return { ok: true }
      }
    }
  })
  let connects = 0
  const fleet: Fleet = {
    async hosts() {
      return [
        { id: 'local', name: 'Locally' },
        { id: 'build', name: 'Build' }
      ]
    },
    async connect(id) {
      ++connects
      return {
        id,
        async call<T>(method: string) {
          if (method === 'worktree.list') return { worktrees: [] } as T
          if (method === 'diagnostics.memory')
            return { host: { usedMemory: 96, totalMemory: 100 } } as T
          throw Error(method)
        }
      }
    }
  }
  let stop: () => Promise<void>
  const worker = await mountWorker(
    {
      default(api) {
        stop = register(api, () => fleet)
      },
      deactivate() {
        return stop()
      }
    },
    { host }
  )
  try {
    const catalog = await worker.request('monitor.list')
    assert.equal(catalog.active, 'build')
    assert.equal(await worker.request('monitor.read', { id: 'unknown' }), null)
    assert.equal(connects, 0)
    const prefs = defaults()
    prefs.notify = true
    assert.ok(await worker.request('monitor.save', prefs))
    for (let i = 0; i < 2; i++)
      assert.equal((await worker.request('monitor.read', { id: 'build' }))?.ram?.used, 96)
    assert.equal(notices.length, 1)
    assert.ok(status.at(-1)?.text.includes('96%'))
    assert.ok(await worker.request('monitor.save', { ...prefs, hidden: ['build'] }))
    assert.equal(await worker.request('monitor.read', { id: 'build' }), null)
    assert.equal(connects, 2)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})
