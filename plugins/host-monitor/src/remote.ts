import type { Runtime } from '@skowrons/orca-runtime-client'
import { setTimeout as delay } from 'node:timers/promises'
import { stream, parse } from './probe.ts'
import type { Sample } from './protocol.ts'

type Tree = { id: string; hostId: string; path: string; isBare?: boolean; isArchived?: boolean }
type Session = { runtime: Runtime; handle: string; seq: number; last?: Sample }
type Output = { terminal: { tail: string[]; status: string } }

// terminal.read can return the end of one frame and the start of the next.
export function latest(lines: string[]) {
  for (let end = lines.length - 1; end >= 0; end--) {
    const match = /^END (\d+)$/.exec(lines[end].trim())
    if (!match) continue
    const start = lines.lastIndexOf('BEGIN ' + match[1], end)
    if (start >= 0) return { seq: Number(match[1]), lines: lines.slice(start + 1, end) }
  }
}

export class Remote {
  private session?: Session
  private retryAfter = 0
  private reason = ''
  private closed = false
  async close() {
    this.closed = true
    await this.release()
  }
  private async release() {
    const s = this.session
    this.session = undefined
    if (s) await s.runtime.call('terminal.close', { terminal: s.handle }).catch(() => {})
  }
  private async open(runtime: Runtime) {
    const { worktrees } = await runtime.call<{ worktrees: Tree[] }>('worktree.list', {})
    const tree = worktrees.find(
      (t) => t.hostId === 'local' && t.path.startsWith('/') && !t.isBare && !t.isArchived
    )
    if (!tree) {
      this.reason = 'No native Git workspace'
      return
    }
    if (this.closed) return
    const { terminal } = await runtime.call<{ terminal: { handle: string } }>('terminal.create', {
      worktree: 'id:' + tree.id,
      title: 'Host Monitor',
      presentation: 'background',
      activate: false,
      focus: false,
      command: 'exec /bin/sh -c "$ORCA_MONITOR_JOB"',
      env: { ORCA_MONITOR_JOB: stream }
    })
    if (!terminal?.handle) throw Error()
    this.session = { handle: terminal.handle, runtime, seq: 0 }
    if (this.closed) await this.release()
    return this.session
  }
  private async readFrame(s: Session) {
    const start = Date.now()
    do {
      if (!s.last) await delay(Date.now() === start ? 1150 : 300)
      if (this.closed) throw Error()
      const { terminal } = await s.runtime.call<Output>('terminal.read', {
        terminal: s.handle,
        limit: 128
      })
      const frame = latest(terminal.tail)
      if (frame && frame.seq > s.seq) {
        s.seq = frame.seq
        s.last = { ...parse(frame.lines), at: Date.now() }
        if (frame.seq === 120) await this.release()
        return s.last
      }
      if (terminal.status !== 'running') throw Error()
      if (s.last) {
        if (Date.now() - s.last.at > 12000) throw Error()
        return s.last
      }
    } while (Date.now() - start < 3800)
    throw Error()
  }
  async read(runtime: Runtime): Promise<Sample> {
    if (!this.closed && Date.now() >= this.retryAfter) {
      this.reason = 'Monitoring process unavailable'
      try {
        const session = this.session ?? (await this.open(runtime))
        if (session) return await this.readFrame(session)
      } catch {
        await this.release()
      }
      this.retryAfter = Date.now() + 60000
    }
    if (this.closed) throw Error()
    const { host } = await runtime.call<{ host: { usedMemory: number; totalMemory: number } }>(
      'diagnostics.memory'
    )
    const { usedMemory: used, totalMemory: total } = host
    if (!Number.isFinite(total) || total <= 0 || !(used >= 0 && used <= total)) throw Error()
    return {
      at: Date.now(),
      ram: { used, total },
      cpu: null,
      disks: [],
      processes: [],
      note: this.reason + ' · RAM only'
    }
  }
}
