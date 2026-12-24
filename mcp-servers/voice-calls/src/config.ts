import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { z } from 'zod'

export class ConfigError extends Error {}

export const alias = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/)
const variable = z.string().regex(/^[A-Z_][A-Z_0-9]{0,79}$/)
const number = z.string().regex(/^\+[1-9]\d{6,14}$/)
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
const label = z.string().trim().min(1).max(64)
const clientSchema = z.strictObject({
  tokenEnv: variable,
  recipients: z.array(alias).min(1),
  webhookEnv: variable.optional()
})

export const configSchema = z.strictObject({
  mode: z.enum(['simulate', 'live']).default('simulate'),
  stateDir: z.string().refine(isAbsolute).optional(),
  contacts: z.record(alias, number).default({}),
  http: z
    .strictObject({
      host: z.ipv4().default('127.0.0.1'),
      port: z.int().min(1).max(65535).default(8787),
      clients: z.record(alias, clientSchema)
    })
    .optional(),
  voice: z
    .strictObject({
      model: label.default('gpt-live-1.1'),
      voice: label.default('marin'),
      language: label.default('Deutsch'),
      apiKeyEnv: variable.default('OPENAI_API_KEY')
    })
    .prefault({}),
  sip: z
    .strictObject({
      providerUrl: z
        .string()
        .regex(/^sips:[a-z0-9.-]+\.[a-z]{2,}(?::[1-9]\d{0,4})?(?:;transport=tcp)?$/i),
      callerNumber: number,
      usernameEnv: variable.default('SIP_USERNAME'),
      passwordEnv: variable.default('SIP_PASSWORD')
    })
    .optional(),
  limits: z
    .strictObject({
      timezone: z
        .string()
        .refine((value) => {
          try {
            new Intl.DateTimeFormat('en', { timeZone: value })
            return true
          } catch {
            return false
          }
        })
        .default('UTC'),
      quietHours: z
        .strictObject({ from: time, to: time })
        .refine((q) => q.from !== q.to)
        .nullable()
        .default({ from: '20:00', to: '08:00' }),
      maxPerHour: z.int().min(1).max(60).default(1),
      maxPer24h: z.int().min(1).max(200).default(4),
      maxSeconds: z.int().min(10).max(7200).default(180),
      ringSeconds: z.int().min(5).max(180).default(30),
      replyRetentionMinutes: z.int().min(0).max(1440).default(30),
      historyDays: z.int().min(1).max(90).default(7)
    })
    .prefault({})
})
export type Config = z.infer<typeof configSchema>
export type Client = { id: string; recipients: string[]; webhook?: string }
export type LiveSettings = Config['voice'] & {
  apiKey: string
  trunk: {
    provider_url: string
    caller_number: string
    auth: { type: 'digest'; username: string; password: string }
  }
}

export function readConfig(path?: string): Config {
  let data: unknown = {}
  if (path) {
    try {
      data = JSON.parse(readFileSync(path, 'utf8'))
    } catch {
      throw new ConfigError('Cannot read JSON configuration')
    }
  }
  const parsed = configSchema.safeParse(data)
  if (!parsed.success) {
    const paths = parsed.error.issues.map((i) => i.path.join('.') || 'root')
    throw new ConfigError('Invalid configuration at ' + paths.join(', '))
  }
  const config = parsed.data
  if (config.mode === 'live') {
    if (!config.sip || !Object.keys(config.contacts).length)
      throw new ConfigError('Live mode needs a SIP trunk and at least one contact')
    if (
      /\.invalid(?:[:;]|$)/i.test(config.sip.providerUrl) ||
      [config.sip.callerNumber, ...Object.values(config.contacts)].some((value) =>
        /^\+1\d{3}55501\d{2}$/.test(value)
      )
    )
      throw new ConfigError('Replace the example SIP provider and phone numbers before going live')
  }
  return config
}

export function stateDirectory(config: Config) {
  return (
    config.stateDir ??
    join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'voice-calls')
  )
}

// Secrets are resolved only at launch, never from tool arguments.
function secret(name: string) {
  const file = process.env[name + '_FILE']
  let value = process.env[name]
  if (file) {
    if (value) throw new ConfigError('Set only one source for ' + name)
    try {
      value = readFileSync(file, 'utf8').trimEnd()
    } catch {
      throw new ConfigError('Cannot read secret file for ' + name)
    }
  }
  if (!value?.trim()) throw new ConfigError('Missing secret ' + name)
  return value
}

export function liveSettings(config: Config): LiveSettings {
  const { sip, voice } = config
  if (!sip) throw new ConfigError('Missing SIP configuration')
  return {
    ...voice,
    apiKey: secret(voice.apiKeyEnv),
    trunk: {
      provider_url: sip.providerUrl,
      caller_number: sip.callerNumber,
      auth: { type: 'digest', username: secret(sip.usernameEnv), password: secret(sip.passwordEnv) }
    }
  }
}

export function contactNames(config: Config) {
  const keys = Object.keys(config.contacts)
  return !keys.length && config.mode === 'simulate' ? ['owner'] : keys
}

export function httpClients(config: Config) {
  const clients = new Map<string, Client>()
  for (const [id, entry] of Object.entries(config.http?.clients ?? {})) {
    const token = secret(entry.tokenEnv)
    if (!/^[a-zA-Z0-9._~+\/=-]{32,512}$/.test(token) || clients.has(token))
      throw new ConfigError('Each HTTP client needs a distinct token of at least 32 characters')
    if (entry.recipients.some((name) => !contactNames(config).includes(name)))
      throw new ConfigError('Unknown recipient for client ' + id)
    const webhook =
      entry.webhookEnv && config.mode === 'live' ? secret(entry.webhookEnv) : undefined
    if (webhook && (!URL.canParse(webhook) || new URL(webhook).protocol !== 'https:'))
      throw new ConfigError('Webhooks must use HTTPS')
    clients.set(token, { id: 'http:' + id, recipients: entry.recipients, webhook })
  }
  if (!clients.size)
    throw new ConfigError('HTTP mode needs http.clients with tokenEnv and recipients')
  return clients
}
