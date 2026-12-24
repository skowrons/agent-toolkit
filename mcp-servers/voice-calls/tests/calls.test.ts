import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setImmediate as tick } from 'node:timers/promises'
import { Calls, isQuiet, requestSchema, type Dialer } from '../src/calls.ts'
import { configSchema, readConfig, httpClients, liveSettings } from '../src/config.ts'

const alice = { id: 'a', recipients: ['owner'] }
const bob = { id: 'b', recipients: ['owner'] }
const request = () => ({
  request_id: randomUUID(),
  recipient: 'owner',
  subject: 'private subject',
  objective: 'private question',
  context: ''
})
function setup(t: TestContext) {
  const stateDir = mkdtempSync(join(tmpdir(), 'voice-test-'))
  t.after(() => rmSync(stateDir, { recursive: true, force: true }))
  return configSchema.parse({
    mode: 'live',
    stateDir,
    contacts: { owner: '+12025550123' },
    limits: { quietHours: null, maxPer24h: 2 }
  })
}

test('configuration fails closed and never prints credentials', (t) => {
  const config = setup(t)
  const path = join(config.stateDir!, 'config.json')
  writeFileSync(path, JSON.stringify({ mode: 'live' }))
  assert.throws(() => readConfig(path), /SIP/)
  for (const field of [
    { apiKey: 'sensitive' },
    { limits: { timezone: 'bad' } },
    { contacts: { owner: 'not a number' } },
    { mode: 'active' }
  ]) {
    writeFileSync(path, JSON.stringify(field))
    assert.throws(
      () => readConfig(path),
      (e) => e instanceof Error && !e.message.includes('sensitive')
    )
  }
  const example = readConfig(fileURLToPath(new URL('../config.example.json', import.meta.url)))
  assert.equal(example.mode, 'simulate')
  assert.equal(example.voice.language, 'English')
  assert.equal(configSchema.parse({}).voice.language, 'English')
  assert.equal(configSchema.parse({ voice: { language: 'French' } }).voice.language, 'French')
  writeFileSync(path, JSON.stringify({ ...example, mode: 'live' }))
  assert.throws(() => readConfig(path), /Replace the example/)
  example.voice.apiKeyEnv = 'TEST_VOICE_CALLS_KEY'
  assert.throws(() => liveSettings(example), /Missing secret/)
  assert.throws(() => httpClients(config), /HTTP/)
  const env = 'TEST_VOICE_CALLS_TOKEN'
  process.env[env] = '1'.repeat(40)
  t.after(() => {
    delete process.env[env]
  })
  const client = { tokenEnv: env, recipients: ['owner'] }
  config.http = { host: '127.0.0.1', port: 8787, clients: { a: client, b: client } }
  assert.throws(() => httpClients(config), /distinct/)
  config.http.clients = { a: { ...client, recipients: ['private'] } }
  assert.throws(() => httpClients(config), /Unknown recipient/)
  assert.equal(requestSchema.safeParse({ ...request(), recipient: '+12025550123' }).success, false)
  assert.equal(requestSchema.safeParse({ ...request(), bypass: true }).success, false)
})

test('quiet hours span midnight, summer time, daytime and exact boundaries', () => {
  const { limits } = configSchema.parse({ limits: { timezone: 'Europe/Berlin' } })
  const check = (at: string) => isQuiet(limits, Date.parse(at))
  assert.equal(check('2026-07-12T18:00Z'), true)
  assert.equal(check('2026-07-12T06:00Z'), false)
  assert.equal(check('2026-12-12T18:00Z'), false)
  assert.equal(check('2026-12-12T06:59Z'), true)
  limits.quietHours = { from: '10:00', to: '11:00' }
  assert.equal(check('2026-12-12T09:30Z'), true)
  assert.equal(check('2026-12-12T10:00Z'), false)
})

test('one reservation across processes, idempotent retries, isolation and cross-process cancellation', async (t) => {
  const config = setup(t)
  let dials = 0
  const dial: Dialer = (_req, signal, progress) =>
    new Promise((resolve) => {
      dials++
      progress('ringing')
      signal.addEventListener('abort', () => resolve({ status: 'cancelled' }))
    })
  const a = new Calls(config, dial),
    b = new Calls(config, dial)
  const req = request()
  const call = a.request(alice, req)
  assert.ok('call_id' in call && call.call_id)
  assert.equal(call.status, 'ringing')
  assert.deepEqual(b.request(alice, req), call)
  assert.deepEqual(a.request(alice, { ...req, objective: 'new' }), { error: 'request_id_conflict' })
  assert.equal(b.request(bob, req).error, 'busy')
  assert.equal(b.request(alice, { ...request(), recipient: 'elsewhere' }).error, 'recipient_denied')
  assert.deepEqual(b.cancel(bob, call.call_id), { error: 'not_found' })
  assert.deepEqual(b.get(bob, call.call_id), { error: 'not_found' })
  assert.equal(b.list(bob, 10).calls.length, 0)
  b.cancel(alice, call.call_id)
  await new Promise((resolve) => setTimeout(resolve, 620))
  assert.equal(a.list(alice, 1).calls[0].status, 'cancelled')
  assert.equal(dials, 1)
  await a.close()
  await b.close()
})

test('rolling limits persist and isolation outlives restart, contents stay in memory', async (t) => {
  const config = setup(t)
  let now = Date.now()
  const dial: Dialer = async () => ({ status: 'completed', seconds: 10, reply: 'private answer' })
  const a = new Calls(config, dial, () => now)
  const first = request()
  const call = a.request(alice, first)
  assert.ok(call.call_id)
  await tick()
  assert.match(JSON.stringify(a.get(alice, call.call_id)), /private answer/)
  assert.doesNotMatch(JSON.stringify(a.list(alice, 10)), /private/)
  await a.close()
  const b = new Calls(config, dial, () => now)
  assert.equal(b.request(alice, first).call_id, call.call_id)
  assert.doesNotMatch(JSON.stringify(b.get(alice, call.call_id)), /private/)
  assert.equal(b.request(bob, request()).error, 'hour_limit')
  now += 3600000
  assert.ok(b.request(bob, request()).call_id)
  await tick()
  now += 3600000
  assert.equal(b.request(alice, request()).error, 'day_limit')
  now += 22 * 3600000
  assert.ok(b.request(alice, request()).call_id)
  await b.close()
  assert.equal(readFileSync(join(config.stateDir!, 'calls.sqlite')).includes('private'), false)
})

test('uncertain creation never retries, quarantine blocks concurrent attempts', async (t) => {
  const config = setup(t)
  let now = Date.now()
  const a = new Calls(
    config,
    async () => {
      throw Error('private credential')
    },
    () => now
  )
  const req = request()
  a.request(alice, req)
  await tick()
  assert.equal(a.request(alice, req).status, 'unconfirmed')
  assert.equal(a.request(bob, request()).error, 'busy')
  now += 125 * 60000
  assert.ok(a.request(bob, request()).call_id)
  assert.equal(a.request(alice, req).status, 'unconfirmed')
  await a.close()
})

test('only the requesting bot is notified, without speech, prompts or phone numbers', async (t) => {
  const config = setup(t)
  config.limits.replyRetentionMinutes = 0
  const client = { ...alice, webhook: 'https://example.invalid/bot-a' }
  const deliveries: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    deliveries.push({
      url,
      method: init.method,
      redirect: init.redirect,
      body: JSON.parse(String(init.body))
    })
    return new Response(null, { status: 204 })
  })
  const calls = new Calls(config, async () => ({ status: 'completed', reply: 'private' }))
  const req = request()
  const { call_id } = calls.request(client, req)
  assert.ok(call_id)
  await tick()
  assert.equal(calls.request(client, req).call_id, call_id)
  assert.doesNotMatch(JSON.stringify(calls.get(client, call_id)), /private/)
  assert.deepEqual(deliveries, [
    {
      url: client.webhook,
      method: 'POST',
      redirect: 'error',
      body: { call_id, status: 'completed' }
    }
  ])
  await calls.close()
})

test('simulation and quiet hours do not touch the provider', async () => {
  for (const quietHours of [null, { from: '12:00', to: '16:00' }]) {
    const config = configSchema.parse({ limits: { quietHours } })
    const calls = new Calls(
      config,
      () => assert.fail(),
      () => Date.parse('2026-12-01T14:00Z')
    )
    const res = calls.request(alice, request())
    if (quietHours) assert.equal(res.error, 'quiet_hours')
    else assert.equal(res.status, 'simulated')
    await calls.close()
  }
})
