import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { liveDialer } from '../src/live.ts'
import { configSchema } from '../src/config.ts'

const settings = {
  model: 'gpt-live-1.1',
  voice: 'marin',
  language: 'English',
  apiKeyEnv: 'TEST_KEY',
  apiKey: 'fake',
  trunk: {
    provider_url: 'sips:sip.example.invalid:5061',
    caller_number: '+12025550124',
    auth: { type: 'digest' as const, username: 'example', password: 'fake-password' }
  }
}
const req = {
  request_id: randomUUID(),
  recipient: 'owner',
  subject: 'Private project',
  objective: 'Choose a size',
  context: 'A or B'
}
async function call(t: TestContext) {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  t.after(() => {
    for (const socket of server.clients) socket.terminate()
    server.close()
  })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const config = configSchema.parse({ mode: 'live', contacts: { owner: '+12025550123' } })
  const changes: string[] = []
  const urls: string[] = []
  const events: string[] = []
  const control = new AbortController()
  let attached: Promise<unknown> | undefined
  const dial = liveDialer(config, settings, {
    post: async (url, init) => {
      urls.push(String(url))
      assert.equal(init?.method, 'POST')
      assert.equal(init?.redirect, 'error')
      if (urls.length === 1) {
        const body = JSON.parse(String(init?.body))
        assert.deepEqual(body.transport, {
          type: 'sip',
          destination: config.contacts.owner,
          trunk: settings.trunk
        })
        assert.equal(body.session.model, settings.model)
        assert.ok(!JSON.stringify(body.session).includes(req.subject))
        return Response.json({ session: { id: 'live_test' } }, { status: 201 })
      }
      return new Response(null, { status: 200 })
    },
    attach: (url, headers) => {
      assert.equal(url, 'wss://api.openai.com/v1/live/sessions/live_test/attach')
      assert.equal(headers.Authorization, 'Bearer fake')
      const ws = new WebSocket('ws://127.0.0.1:' + address.port)
      attached = once(ws, 'open')
      return ws
    }
  })
  const connected = once(server, 'connection')
  const result = dial(req, control.signal, (step) => changes.push(step))
  const [socket] = (await connected) as [WebSocket, ...unknown[]]
  await attached
  socket.on('message', (message) => events.push(message.toString()))
  function send(type: string, data: object = {}) {
    socket.send(JSON.stringify({ type, event_id: randomUUID(), ...data }))
  }
  return { urls, events, changes, control, result, send, socket }
}

test(
  'SIP with keypad gate, duplicated and out-of-order events, and final usage',
  { timeout: 5000 },
  async (t) => {
    const c = await call(t)
    c.send('transport.ringing')
    c.send('transport.answered')
    c.send('session.input_transcript.delta', { delta: 'unverified' })
    c.send('transport.dtmf.received', { event: '2' })
    c.send('session.delegation.created', { delegation: { id: 'item_1' } })
    await once(c.socket, 'message')
    assert.doesNotMatch(c.events.join(''), /Private project|Choose a size|fake-password/)
    const ready = once(c.socket, 'message')
    c.send('transport.dtmf.received', { event: '1' })
    c.send('transport.dtmf.received', { event: '1' })
    await ready
    c.send('session.output_transcript.delta', { delta: 'Assistant' })
    c.send('session.input_transcript.delta', { event_id: 'b', start_ms: 200, delta: ' B' })
    c.send('session.input_transcript.delta', { event_id: 'a', start_ms: 100, delta: 'Size' })
    c.send('session.input_transcript.delta', { event_id: 'b', start_ms: 200, delta: ' B' })
    c.send('session.closed', { reason: 'remote_hangup', usage: { seconds: 21.1 } })
    assert.deepEqual(await c.result, { status: 'completed', seconds: 21.1, reply: 'Size B' })
    assert.deepEqual(c.changes, ['ringing', 'answered', 'speaking'])
    assert.deepEqual(c.urls, ['https://api.openai.com/v1/live/sessions'])
    assert.equal(c.events.filter((s) => s.includes('Choose a size')).length, 1)
    assert.doesNotMatch(c.events.join(''), /session.start|fake-password/)
  }
)

test('voicemail hangup before keypad gate has no result', { timeout: 5000 }, async (t) => {
  const c = await call(t)
  c.send('transport.answered')
  c.send('session.input_transcript.delta', { delta: 'Voicemail' })
  c.send('session.closed', { reason: 'remote_hangup' })
  assert.equal((await c.result).status, 'unanswered')
  assert.deepEqual(c.events, [])
})

test('cancellation sends one hangup and consumes session.closed', { timeout: 5000 }, async (t) => {
  const c = await call(t)
  c.control.abort()
  c.control.abort()
  c.send('session.closed', { reason: 'close_requested' })
  assert.equal((await c.result).status, 'cancelled')
  assert.deepEqual(c.urls, [
    'https://api.openai.com/v1/live/sessions',
    'https://api.openai.com/v1/live/sessions/live_test/hangup'
  ])
})

test('ringing and connected calls both have time limits', { timeout: 10000 }, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const answered of [false, true]) {
    const c = await call(t)
    if (answered) {
      c.send('transport.answered')
      c.send('transport.dtmf.received', { event: '1' })
      await once(c.socket, 'message')
    }
    const duration = answered ? 180000 : 30000
    t.mock.timers.tick(duration - 1)
    assert.equal(c.urls.length, 1)
    t.mock.timers.tick(1)
    assert.equal(c.urls.length, 2)
    assert.match(c.urls[1], /hangup$/)
    c.send('session.closed', { reason: 'close_requested' })
    assert.equal((await c.result).status, 'timed_out')
  }
})

test('an aborted, simulated or unknown destination cannot create a paid session', async () => {
  const config = configSchema.parse({ contacts: { owner: '+12025550123' } })
  const dial = liveDialer(config, settings, {
    post: () => assert.fail('unexpected POST'),
    attach: () => assert.fail('unexpected socket')
  })
  const signal = new AbortController().signal
  const progress = () => assert.fail('unexpected progress')
  assert.equal((await dial(req, signal, progress)).status, 'failed')
  config.mode = 'live'
  assert.equal((await dial(req, AbortSignal.abort(), progress)).status, 'cancelled')
  assert.equal((await dial({ ...req, recipient: 'nobody' }, signal, progress)).status, 'failed')
})

test(
  'lost sideband triggers hangup, no re-dial and no invented success',
  { timeout: 5000 },
  async (t) => {
    const c = await call(t)
    c.socket.terminate()
    assert.equal((await c.result).status, 'unconfirmed')
    assert.equal(c.urls.length, 2)
    assert.match(c.urls[1], /hangup$/)
  }
)
