import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localReading, parse } from '../plugins/host-monitor/src/probe.ts'
import { latest, Remote } from '../plugins/host-monitor/src/remote.ts'
import {
  defaults,
  validPreferences,
  level,
  values,
  summary
} from '../plugins/host-monitor/src/protocol.ts'

test('the fullest local disk wins and bad numbers never become real readings', () => {
  const reading = parse([
    'C 34.6',
    'M 15 20',
    'D 100 8 /Volumes/Dev Drive',
    'D 20 10 /',
    'P 42 17.4 50 Main Job',
    'P 42 17.4 50 Main Job',
    'C 200',
    'M 5 0',
    'D 12 13 /bad',
    'P 1 NaN 5 spam'
  ])
  assert.deepEqual(values(reading), { cpu: 35, ram: 75, disk: 92 })
  assert.equal(reading.disks[0].name, '/Volumes/Dev Drive')
  assert.equal(reading.disks.length, 2)
  assert.deepEqual(reading.processes, [{ pid: 42, cpu: 17.4, rss: 51200, name: 'Main Job' }])
  assert.equal(summary(parse(['M 1 4'])), 'CPU – · RAM 25% · Disk –')
  assert.throws(() => parse(['C -1', 'D NaN 10 /', 'M 2 1']))
})

test('critical thresholds are inclusive, configurable and validated', () => {
  const prefs = defaults()
  assert.ok(validPreferences(prefs))
  assert.equal(level(69, prefs.limits.cpu), 'normal')
  assert.equal(level(70, prefs.limits.cpu), 'warning')
  assert.equal(level(90, prefs.limits.cpu), 'critical')
  assert.equal(level(null, prefs.limits.cpu), 'unknown')
  for (const pair of [
    [80, 80],
    [90, 30],
    [0, 70],
    [80, 101],
    [20.1, 70]
  ]) {
    assert.equal(validPreferences({ ...prefs, limits: { ...prefs.limits, ram: pair } }), false)
  }
  assert.equal(validPreferences({ ...prefs, order: [4] }), false)
})

test('terminal output only uses the most recent complete frame', () => {
  assert.deepEqual(latest(['END 1', 'BEGIN 2', 'C 60', 'END 2', 'BEGIN 3', 'C 40']), {
    seq: 2,
    lines: ['C 60']
  })
  assert.equal(latest(['C 42', 'END 1', 'BEGIN 2', 'C 90', 'END 3']), undefined)
})

test('a late terminal is still closed after the panel has gone away', async () => {
  const remote = new Remote()
  const calls: string[] = []
  const sample = remote.read({
    id: 'remote',
    async call<T>(method: string, params?: Record<string, unknown>) {
      calls.push(method)
      if (method === 'worktree.list')
        return {
          worktrees: [
            { id: 'foreign', hostId: 'ssh:x', path: '/tmp' },
            { id: 'main', hostId: 'local', path: '/main' }
          ]
        } as T
      if (method === 'terminal.create') {
        assert.equal(params?.worktree, 'id:main')
        assert.equal(params?.presentation, 'background')
        await remote.close()
        return { terminal: { handle: 'owned' } } as T
      }
      assert.deepEqual(params, { terminal: 'owned' })
      return {} as T
    }
  })
  await assert.rejects(sample)
  assert.deepEqual(calls, ['worktree.list', 'terminal.create', 'terminal.close'])
})

test('local probe reports system metrics and fits its transport budget', async () => {
  const s = await localReading()
  assert.ok(s.cpu !== null && s.cpu >= 0 && s.cpu <= 100)
  assert.ok(s.ram && s.ram.used > 0 && s.ram.used <= s.ram.total)
  assert.ok(s.disks.some((x) => x.name === '/'))
  assert.ok(s.processes.length > 0 && s.processes.length <= 10)
})
