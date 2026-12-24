import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { httpServer } from '../src/mcp.ts'
import { Calls } from '../src/calls.ts'
import { configSchema } from '../src/config.ts'

function dataOf(result: { structuredContent?: unknown } | Record<string, unknown>) {
  assert.ok(result.structuredContent && typeof result.structuredContent === 'object')
  return result.structuredContent as Record<string, unknown>
}
const client = () => new Client({ name: 'test', version: '1.0' })
const request = () => ({
  name: 'request_call',
  arguments: {
    request_id: randomUUID(),
    recipient: 'owner',
    subject: 'Design',
    objective: 'Pick one'
  }
})
test(
  'stdio boots without keys or config and offers only four tools',
  { timeout: 10000 },
  async (t) => {
    const c = client()
    t.after(() => c.close())
    await c.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [fileURLToPath(new URL('../src/index.ts', import.meta.url))],
        env: {}
      })
    )
    const names = (await c.listTools()).tools.map((tool) => tool.name).sort()
    assert.deepEqual(names, ['cancel_call', 'get_call', 'list_calls', 'request_call'])
    const res = await c.callTool(request())
    const data = dataOf(res)
    assert.ok(data?.status === 'simulated' || data?.error === 'quiet_hours')
    const bad = request()
    bad.arguments.recipient = '+12025550123'
    assert.equal((await c.callTool(bad)).isError, true)
  }
)

test(
  'actual Streamable HTTP clients share limits but not call history',
  { timeout: 10000 },
  async (t) => {
    const calls = new Calls(configSchema.parse({ limits: { quietHours: null } }))
    const clients = new Map(['a', 'b'].map((id) => [id.repeat(40), { id, recipients: ['owner'] }]))
    const server = httpServer(calls, clients, 'simulate')
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const addr = server.address()
    assert.ok(addr && typeof addr === 'object')
    const url = new URL('http://127.0.0.1:' + addr.port + '/mcp')
    const a = client(),
      b = client()
    t.after(async () => {
      await Promise.all([a.close(), b.close()])
      server.close()
      await calls.close()
    })
    const headers = (id: string) => ({ Authorization: 'Bearer ' + id.repeat(40) })
    assert.equal((await fetch(url)).status, 401)
    assert.equal((await fetch(url, { headers: headers('x') })).status, 401)
    assert.equal(
      (await fetch(url, { headers: { ...headers('a'), Origin: 'https://example.invalid' } }))
        .status,
      403
    )
    await a.connect(
      new StreamableHTTPClientTransport(url, { requestInit: { headers: headers('a') } })
    )
    await b.connect(
      new StreamableHTTPClientTransport(url, { requestInit: { headers: headers('b') } })
    )
    const req = request()
    const first = dataOf(await a.callTool(req))
    assert.equal(first.status, 'simulated')
    assert.deepEqual((await a.callTool(req)).structuredContent, first)
    const lookup = { name: 'get_call', arguments: { call_id: first.call_id } }
    assert.deepEqual((await a.callTool(lookup)).structuredContent, first)
    assert.equal(dataOf(await b.callTool(lookup)).error, 'not_found')
    assert.equal(dataOf(await b.callTool(request())).error, 'hour_limit')
    assert.deepEqual(dataOf(await b.callTool({ name: 'list_calls', arguments: {} })).calls, [])
  }
)
