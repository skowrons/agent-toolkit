import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { alias, stateDirectory, type Client, type Config } from './config.ts'

export const requestSchema = z.strictObject({
  request_id: z.uuid().describe('Stable UUID for this request. Reuse it if a reply is lost.'),
  recipient: alias.describe('Configured contact alias, never a phone number'),
  subject: z.string().trim().min(1).max(100),
  objective: z.string().trim().min(1).max(240),
  context: z.string().trim().max(800).default('')
})
export type CallRequest = z.infer<typeof requestSchema>
export type Progress = 'dialing' | 'ringing' | 'answered' | 'speaking'
export type Outcome = {
  status: 'completed' | 'unanswered' | 'cancelled' | 'timed_out' | 'failed' | 'unconfirmed'
  reply?: string
  seconds?: number
}
export type Dialer = (
  request: CallRequest,
  signal: AbortSignal,
  progress: (state: Progress) => void
) => Promise<Outcome>
type Entry = {
  id: string
  recipient: string
  status: Progress | Outcome['status'] | 'simulated'
  started: number
  seconds: number | null
  fingerprint: string
  cancel: number
}

export function isQuiet(limits: Config['limits'], now: number) {
  const q = limits.quietHours
  if (!q) return false
  const local = new Intl.DateTimeFormat('en-GB', {
    timeZone: limits.timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(now)
  return q.from < q.to ? local >= q.from && local < q.to : local >= q.from || local < q.to
}

type CallResult =
  | (ReturnType<Calls['view']> & { error?: never })
  | { error: string; mode?: string; call_id?: never; status?: never }

const hour = 3600000
// Until finalization is known, protect other processes against dialing over a possibly live call.
// SIP can ring for three minutes and stay connected for two hours.
const quarantine = 125 * 60000

export class Calls {
  private db: DatabaseSync
  private config: Config
  private dial?: Dialer
  private now: () => number
  private running = new Map<string, { controller: AbortController; finished: Promise<void> }>()
  private replies = new Map<string, string>()
  private stopping = false
  constructor(config: Config, dial?: Dialer, now: () => number = Date.now) {
    this.config = config
    this.dial = dial
    this.now = now
    const live = config.mode === 'live'
    if (live && !dial) throw Error('Missing dialer')
    const dir = stateDirectory(config)
    if (live) mkdirSync(dir, { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(live ? join(dir, 'calls.sqlite') : ':memory:')
    this.db.exec(
      'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS calls (' +
        'id TEXT PRIMARY KEY, client TEXT, request TEXT, fingerprint TEXT, recipient TEXT, ' +
        'started INTEGER, status TEXT, seconds REAL, cancel INTEGER DEFAULT 0, ' +
        'hold_until INTEGER, UNIQUE(client, request))'
    )
    this.cleanup()
  }

  private cleanup() {
    const now = this.now()
    this.db
      .prepare('DELETE FROM calls WHERE started < ?')
      .run(now - this.config.limits.historyDays * 24 * hour)
    this.db
      .prepare(
        "UPDATE calls SET status='unconfirmed', hold_until=0 WHERE hold_until>0 AND hold_until<=?"
      )
      .run(now)
  }

  private blocked(now: number) {
    const limits = this.config.limits
    if (isQuiet(limits, now)) return 'quiet_hours'
    if (this.db.prepare('SELECT 1 FROM calls WHERE hold_until>?').get(now)) return 'busy'
    const count = (since: number) =>
      Number(this.db.prepare('SELECT COUNT(*) AS n FROM calls WHERE started>?').get(since)?.n)
    if (count(now - hour) >= limits.maxPerHour) return 'hour_limit'
    if (count(now - 24 * hour) >= limits.maxPer24h) return 'day_limit'
  }

  private lookup(client: Client, id: string) {
    return this.db.prepare('SELECT * FROM calls WHERE client=? AND id=?').get(client.id, id) as
      Entry | undefined
  }
  private view(row: Entry, includeReply = false) {
    return {
      call_id: row.id,
      status: row.status,
      recipient: row.recipient,
      started_at: new Date(row.started).toISOString(),
      seconds: row.seconds,
      ...(row.cancel ? { cancellation_requested: true } : {}),
      ...(includeReply && this.replies.has(row.id)
        ? { caller_transcript: this.replies.get(row.id) }
        : {})
    }
  }

  get(client: Client, id: string) {
    this.cleanup()
    const row = this.lookup(client, id)
    return row ? this.view(row, true) : { error: 'not_found' }
  }
  list(client: Client, limit: number) {
    this.cleanup()
    const rows = this.db
      .prepare('SELECT * FROM calls WHERE client=? ORDER BY started DESC, rowid DESC LIMIT ?')
      .all(client.id, limit)
    return { calls: rows.map((r) => this.view(r as Entry)) }
  }

  request(client: Client, req: CallRequest): CallResult {
    if (this.stopping) return { error: 'shutting_down' }
    if (!client.recipients.includes(req.recipient)) return { error: 'recipient_denied' }
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([req.recipient, req.subject, req.objective, req.context]))
      .digest('hex')
    const id = randomUUID()
    const simulate = this.config.mode === 'simulate'
    // The reservation is durable before the one and only billable POST, even for concurrent stdio processes.
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.cleanup()
      const prev = this.db
        .prepare('SELECT * FROM calls WHERE client=? AND request=?')
        .get(client.id, req.request_id) as Entry | undefined
      if (prev)
        return prev.fingerprint === fingerprint ? this.view(prev) : { error: 'request_id_conflict' }
      const now = this.now()
      const reason = this.blocked(now)
      if (reason) return { error: reason, mode: this.config.mode }
      this.db
        .prepare(
          'INSERT INTO calls(id,client,request,fingerprint,recipient,started,status,hold_until) VALUES(?,?,?,?,?,?,?,?)'
        )
        .run(
          id,
          client.id,
          req.request_id,
          fingerprint,
          req.recipient,
          now,
          simulate ? 'simulated' : 'dialing',
          simulate ? 0 : now + quarantine
        )
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    } finally {
      if (this.db.isTransaction) this.db.exec('COMMIT')
    }
    if (!simulate) {
      const controller = new AbortController()
      const finished = this.run(client, id, req, controller.signal)
        .catch(() => {
          console.error('Could not finalize call. Verify provider status.')
        })
        .finally(() => this.running.delete(id))
      this.running.set(id, { controller, finished })
    }
    return this.get(client, id)
  }

  private async run(client: Client, id: string, req: CallRequest, signal: AbortSignal) {
    const check = setInterval(() => {
      try {
        if (this.lookup(client, id)?.cancel) this.running.get(id)?.controller.abort()
      } catch {
        this.running.get(id)?.controller.abort()
      }
    }, 500)
    let result: Outcome
    try {
      result = await this.dial!(req, signal, (status) => {
        this.db.prepare('UPDATE calls SET status=? WHERE id=?').run(status, id)
      })
    } catch {
      result = { status: 'unconfirmed' }
    } finally {
      clearInterval(check)
    }
    this.db
      .prepare(
        "UPDATE calls SET status=?, seconds=?, hold_until=CASE WHEN ?='unconfirmed' THEN hold_until ELSE 0 END WHERE id=?"
      )
      .run(result.status, result.seconds ?? null, result.status, id)
    const ttl = this.config.limits.replyRetentionMinutes
    if (ttl && result.reply) {
      this.replies.set(id, result.reply)
      setTimeout(() => this.replies.delete(id), ttl * 60000).unref()
    }
    if (client.webhook) {
      // Wake the owning bot only. No conversation or phone number leaves through this channel.
      try {
        const response = await fetch(client.webhook, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
          body: JSON.stringify({ call_id: id, status: result.status })
        })
        await response.body?.cancel()
        if (!response.ok) throw Error()
      } catch {
        console.error('Call notification failed. Use get_call.')
      }
    }
  }

  cancel(client: Client, id: string) {
    this.cleanup()
    const row = this.lookup(client, id)
    if (!row) return { error: 'not_found' }
    if (!['dialing', 'ringing', 'answered', 'speaking'].includes(row.status)) return this.view(row)
    this.db.prepare('UPDATE calls SET cancel=1 WHERE id=? AND client=?').run(id, client.id)
    this.running.get(id)?.controller.abort()
    return this.get(client, id)
  }

  async close() {
    this.stopping = true
    for (const job of this.running.values()) job.controller.abort()
    await Promise.all([...this.running.values()].map((job) => job.finished))
    this.db.close()
  }
}
