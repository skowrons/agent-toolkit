import { type ChildProcess, execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

export function fixture() {
  const dir = mkdtempSync('/tmp/orca-fixture-')
  const children: ChildProcess[] = []
  function env(key: string): NodeJS.ProcessEnv {
    const home = join(dir, key)
    mkdirSync(home, { recursive: true })
    return {
      HOME: home,
      ORCA_USER_DATA_PATH: join(home, 'p'),
      ORCA_USER_DATA: join(home, 'p'),
      ORCA_SERVE_RUNTIME: 'orcad',
      SHELL: '/bin/bash',
      LANG: 'en_US.UTF-8',
      PATH: process.env.PATH,
      TMPDIR: home + '/',
      CODEX_HOME: join(home, '.codex'),
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Example',
      GIT_AUTHOR_EMAIL: 'example@example.invalid',
      GIT_COMMITTER_NAME: 'Example',
      GIT_COMMITTER_EMAIL: 'example@example.invalid',
      GIT_ALLOW_PROTOCOL: 'file',
      ORCA_TELEMETRY_DISABLED: '1',
      DO_NOT_TRACK: '1',
      HTTPS_PROXY: 'http://127.0.0.1:1',
      HTTP_PROXY: 'http://127.0.0.1:1',
      NO_PROXY: '127.0.0.1,localhost'
    }
  }
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, {
      cwd,
      env: env('git'),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim()
  function project(name: string, members: string[]) {
    const base = join(dir, name)
    mkdirSync(base)
    for (const member of members) {
      const bare = join(dir, 'seed-' + member)
      try {
        mkdirSync(bare)
        git(bare, 'init', '-b', 'main')
        writeFileSync(join(bare, 'sample'), 'base\n')
        git(bare, 'add', 'sample')
        git(bare, 'commit', '-m', 'init')
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      }
      git(dir, 'clone', bare, join(base, member))
    }
    return base
  }
  async function serve(vars: NodeJS.ProcessEnv) {
    const { createServer } = await import('node:net')
    const socket = createServer()
    await new Promise<void>((r) => socket.listen(0, '127.0.0.1', r))
    const port = (socket.address() as { port: number }).port
    await new Promise<void>((r) => socket.close(() => r()))
    const proc = spawn(
      process.platform === 'darwin' ? 'orca' : 'orca-ide',
      [
        'serve',
        '--bind',
        '127.0.0.1',
        '--pairing-address',
        '127.0.0.1',
        '--port',
        String(port),
        '--refuse-public',
        '--json'
      ],
      { cwd: dir, env: vars, detached: true, stdio: ['ignore', 'pipe', 'ignore'] }
    )
    children.push(proc)
    const timeout = setTimeout(() => proc.kill('SIGTERM'), 90_000)
    try {
      for await (const line of createInterface({ input: proc.stdout })) {
        if (!line.startsWith('{')) continue
        const msg = JSON.parse(line)
        if (msg.result?.pairing?.url) return msg.result.pairing.url as string
        if (msg.pairing?.url) return msg.pairing.url as string
      }
      throw new Error('Isolated Orca runtime did not start')
    } finally {
      clearTimeout(timeout)
    }
  }
  async function stop() {
    for (const p of children) if (p.exitCode === null && !p.signalCode) p.kill('SIGINT')
    for (let i = 0; i < 35 && children.some((p) => p.exitCode === null && !p.signalCode); i++)
      await sleep(100)
    for (const p of children)
      if (p.pid && p.exitCode === null && !p.signalCode)
        try {
          process.kill(-p.pid, 'SIGTERM')
        } catch {}
    // Orca may detach its terminal host. Only clean up processes belonging to this disposable profile.
    const active = () =>
      execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' })
        .split('\n')
        .filter(
          (l) =>
            l.includes(dir + '/') && /daemon-entry|orcad|orca-terminal-host|worker-entry/.test(l)
        )
    for (const line of active())
      try {
        process.kill(Number(line.trim().split(/\s+/)[0]), 'SIGTERM')
      } catch {}
    for (let i = 0; i < 30 && active().length; i++) await sleep(120)
    rmSync(dir, { recursive: true, force: true })
  }
  return { dir, env, project, serve, git, stop }
}
