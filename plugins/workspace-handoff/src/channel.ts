import type { Runtime } from '@skowrons/orca-runtime-client'
import { randomUUID, createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const block = 384 * 1024
export const maxBytes = 256 * 1024 * 1024
export type Checkout = { id: string; hostId: string; path: string }
export function arg(value: string): string {
  if (/[\0-\x1f\x7f]/.test(value)) throw new Error('Unzulässiges Steuerzeichen im Pfad.')
  return "'" + value.replaceAll("'", "'\\''") + "'"
}

type Chunk = { contentBase64: string; bytesRead: number; eof: boolean }

// Each directory lives only for one operation, outside the repositories in a task folder.
// The command is a fixed program in a terminal environment variable. No chat or file
// content is ever interpolated into a command, sent to the terminal or used as a path.
export class Stage {
  readonly dir = '.orca-handoff-' + randomUUID()
  readonly runtime: Runtime
  readonly wt: Checkout
  private opened = false

  constructor(runtime: Runtime, wt: Checkout) {
    if (wt.hostId !== 'local' || !wt.path.startsWith('/'))
      throw new Error('Bitte einen nativen Orca-Workspace auf macOS oder Linux auswählen.')
    this.runtime = runtime
    this.wt = wt
  }
  private target(name: string) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('Ungültiger Transfername.')
    return { worktree: 'id:' + this.wt.id, relativePath: this.dir + '/' + name }
  }
  private async chunk(name: string, offset: number) {
    const c = await this.runtime.call<Chunk>('files.readChunk', {
      ...this.target(name),
      offset,
      length: block
    })
    const data = Buffer.from(c.contentBase64, 'base64')
    if (data.length !== c.bytesRead || (!data.length && !c.eof))
      throw new Error('Unvollständiger Datenblock.')
    return { data, eof: c.eof }
  }
  async *chunks(name: string, limit = maxBytes) {
    let offset = 0
    while (true) {
      const { data, eof } = await this.chunk(name, offset)
      offset += data.length
      if (offset > limit)
        throw new Error(
          'Größenlimit überschritten. Bitte größere Änderungen zuerst separat synchronisieren.'
        )
      yield data
      if (eof) break
    }
  }
  async read(name: string, limit = 1024 * 1024) {
    const parts: Buffer[] = []
    for await (const data of this.chunks(name, limit)) parts.push(data)
    return Buffer.concat(parts)
  }
  private async append(name: string, data: Buffer, append: boolean) {
    await this.runtime.call('files.writeBase64Chunk', {
      ...this.target(name),
      expectedExecutionHostId: this.wt.hostId,
      contentBase64: data.toString('base64'),
      append
    })
  }
  async put(name: string, data: Buffer) {
    for (let i = 0; i < data.length; i += block)
      await this.append(name, data.subarray(i, i + block), i > 0)
  }
  async relay(name: string, to: Stage, limit: number) {
    let n = 0
    for await (const data of this.chunks(name, limit)) {
      if (data.length) await to.append(name, data, n > 0)
      n += data.length
    }
    return n
  }

  async run(program: string, timeout = 60_000): Promise<string> {
    const marker = 'result-' + randomUUID()
    const script = [
      'set -eu',
      'umask 077',
      'export LC_ALL=C GIT_TERMINAL_PROMPT=0 GIT_OPTIONAL_LOCKS=0',
      'unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES',
      'cd ' + arg(this.wt.path),
      'stage=$PWD/' + this.dir,
      this.opened
        ? 'test -d "$stage" && test ! -L "$stage" || exit 1'
        : 'mkdir "$stage"; printf "*\\n" > "$stage/.gitignore"',
      'result="$stage/' + marker + '"',
      'error=Git',
      'finish() { code=$?; trap - EXIT; if [ "$code" -ne 0 ]; then printf "ERR %s\\n" "$error" > "$result.tmp"; fi; mv "$result.tmp" "$result"; exit "$code"; }',
      'trap finish EXIT',
      'git() { command git -c core.hooksPath=/dev/null -c core.fsmonitor=false -c core.quotePath=true "$@"; }',
      'digest() { if command -v sha256sum >/dev/null; then sha256sum < "$1"; else shasum -a 256 < "$1"; fi | cut -d " " -f 1; }',
      '{',
      program,
      '} > "$result.tmp" 2> "$stage/errors"'
    ].join('\n')
    const { terminal } = await this.runtime.call<{ terminal?: { handle: string } }>(
      'terminal.create',
      {
        worktree: 'id:' + this.wt.id,
        command: 'exec /bin/sh -c "$ORCA_HANDOFF_JOB"',
        env: { ORCA_HANDOFF_JOB: script },
        title: 'Workspace Handoff',
        presentation: 'background',
        activate: false,
        focus: false
      }
    )
    this.opened = true
    try {
      const end = Date.now() + timeout
      for (let ms = 100; Date.now() < end; ms = Math.min(800, ms + 100)) {
        await delay(ms)
        let reply: Buffer
        try {
          reply = await this.read(marker)
        } catch {
          continue
        }
        const content = reply.toString('utf8').trim()
        if (content.startsWith('ERR '))
          throw new Error('Übergabe fehlgeschlagen – ' + content.slice(4, 224))
        return content
      }
      throw new Error(
        'Keine Bestätigung vom Orca-Terminal. Workspace und Terminal prüfen, bevor du es erneut versuchst.'
      )
    } finally {
      // Some hosts keep a terminal tab after the shell exits. Only close our own handle.
      if (terminal?.handle)
        await this.runtime.call('terminal.close', { terminal: terminal.handle }).catch(() => {})
    }
  }
  async clean() {
    if (this.opened)
      await this.runtime.call('files.delete', {
        worktree: 'id:' + this.wt.id,
        expectedExecutionHostId: this.wt.hostId,
        relativePath: this.dir,
        recursive: true
      })
    this.opened = false
  }
}

export function sha(data: Buffer) {
  return createHash('sha256').update(data).digest('hex')
}

export async function usingStages<T>(stages: Stage[], work: () => Promise<T>): Promise<T> {
  let outcome: T
  let failure: unknown
  try {
    outcome = await work()
  } catch (error) {
    failure = error
  }
  const results = await Promise.allSettled(stages.map((s) => s.clean()))
  const dirs = stages
    .filter((_, i) => results[i].status === 'rejected')
    .map((s) => s.wt.path + '/' + s.dir)
  if (dirs.length)
    throw new Error(
      [
        failure instanceof Error
          ? failure.message
          : 'Ausführung abgeschlossen. Vor Wiederholung Ziel prüfen.',
        'Temporäre Daten bitte entfernen',
        ...dirs
      ].join(' · ')
    )
  if (failure) throw failure
  return outcome!
}
