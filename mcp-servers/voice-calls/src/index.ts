#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { once } from 'node:events'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { Calls } from './calls.ts'
import { ConfigError, contactNames, httpClients, liveSettings, readConfig } from './config.ts'
import { liveDialer } from './live.ts'
import { httpServer, mcpServer } from './mcp.ts'

async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: 'string' },
      http: { type: 'boolean' },
      check: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' }
    }
  })
  if (values.help) {
    console.log(
      'voice-calls-mcp [--config FILE] [--http] [--check]\nDefault: stdio, simulation. Config path: --config or VOICE_CALLS_CONFIG.\n--check validates config and secret availability offline.'
    )
    return
  }
  process.umask(0o077)
  const config = readConfig(values.config ?? process.env.VOICE_CALLS_CONFIG)
  const clients = values.http ? httpClients(config) : undefined
  const dial = config.mode === 'live' ? liveDialer(config, liveSettings(config)) : undefined
  if (values.check) {
    console.log('Configuration OK (' + config.mode + ', ' + (clients ? 'http' : 'stdio') + ')')
    return
  }
  const calls = new Calls(config, dial)
  let stopping = false
  let disconnect: () => void = () => {}
  const stop = async () => {
    if (stopping) return
    stopping = true
    disconnect()
    await calls.close()
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  if (clients && config.http) {
    const server = httpServer(calls, clients, config.mode)
    disconnect = () => {
      server.close()
      server.closeAllConnections()
    }
    server.listen(config.http.port, config.http.host)
    await once(server, 'listening')
    console.error('Voice Calls MCP (' + config.mode + ') listening on port ' + config.http.port)
  } else {
    const server = mcpServer(calls, { id: 'stdio', recipients: contactNames(config) }, config.mode)
    disconnect = () => {
      process.stdin.pause()
      void server.close()
    }
    process.stdin.once('end', stop)
    await server.connect(new StdioServerTransport())
  }
}
main().catch((error) => {
  console.error(
    error instanceof ConfigError
      ? error.message
      : 'Cannot start voice-calls-mcp. Check flags, state directory and port.'
  )
  process.exitCode = 1
})
