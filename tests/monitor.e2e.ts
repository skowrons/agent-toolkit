import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { orcaFleet, runtimeRoot } from '@skowrons/orca-runtime-client'
import { fixture } from './fixture.ts'
import { Remote } from '../plugins/host-monitor/src/remote.ts'

test('monitor reads a paired Orca server and releases its own terminal', async (t) => {
  const f = fixture()
  t.after(f.stop)
  const profile = f.env('local').ORCA_USER_DATA_PATH!
  const fleet = orcaFleet(profile)
  const offer = await f.serve(f.env('remote'))
  const store = createRequire(import.meta.url)(
    join(runtimeRoot(), 'shared/remote-runtime/host-store/runtime-environment-store.js')
  )
  const { id } = await store.addEnvironmentFromPairingCode(profile, {
    name: 'monitor test',
    pairingCode: offer
  })
  const r = await fleet.connect(id)
  const basic = new Remote()
  const fallback = await basic.read(r)
  assert.ok(fallback.ram?.total)
  assert.equal(fallback.cpu, null)
  await basic.close()
  const path = join(f.project('monitor', ['web']), 'web')
  await r.call('repo.add', { path })
  const monitor = new Remote()
  try {
    const first = await monitor.read(r)
    assert.ok(first.ram?.total)
    assert.ok(first.cpu !== null && first.cpu >= 0 && first.cpu <= 100, first.note)
    assert.ok(first.disks.some((d) => d.name === '/'))
    assert.ok(first.processes.length)
    await delay(5500)
    const next = await monitor.read(r)
    assert.ok(next.at > first.at)
    assert.ok(next.cpu !== null)
  } finally {
    await monitor.close()
  }
  const { terminals } = await r.call<{ terminals: { status: string }[] }>('terminal.list', {})
  assert.equal(terminals.filter((t) => t.status === 'running').length, 0)
  assert.equal(f.git(path, 'status', '--porcelain'), '')
})
