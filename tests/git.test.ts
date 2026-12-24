import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
  appendFileSync,
  readdirSync
} from 'node:fs'
import { fixture } from './fixture.ts'
import { Stage, usingStages } from '../plugins/workspace-handoff/src/channel.ts'
import {
  normalizeMembers,
  snapshot,
  syncGit,
  assertUnchanged
} from '../plugins/workspace-handoff/src/git.ts'

function stage(path: string, env: NodeJS.ProcessEnv) {
  return new Stage(
    {
      id: 'local',
      async call<T>(method: string, args?: any): Promise<T> {
        if (method === 'terminal.create') {
          try {
            execFileSync('/bin/sh', ['-c', args.command], {
              cwd: path,
              env: { ...env, ...args.env },
              stdio: 'pipe'
            })
          } catch (e) {
            const d = readdirSync(path).find((n) => n.startsWith('.orca-handoff-'))
            if (d && existsSync(join(path, d, 'errors')))
              console.error(readFileSync(join(path, d, 'errors'), 'utf8'))
            else throw e
          }
          return {} as T
        }
        const p = join(path, args.relativePath)
        if (method === 'files.readChunk') {
          const buf = readFileSync(p)
          const part = buf.subarray(args.offset, args.offset + args.length)
          return {
            contentBase64: part.toString('base64'),
            bytesRead: part.length,
            eof: args.offset + part.length === buf.length
          } as T
        }
        if (method === 'files.writeBase64Chunk') {
          const bytes = Buffer.from(args.contentBase64, 'base64')
          if (args.append) appendFileSync(p, bytes)
          else writeFileSync(p, bytes)
        } else if (method === 'files.delete') rmSync(p, { recursive: true })
        else throw new Error(method)
        return {} as T
      }
    },
    { hostId: 'local', id: 'test', path }
  )
}

test('Git bundle, staged/unstaged split, binary, new and ignored files, stale preview and cleanup', async () => {
  const f = fixture()
  try {
    const a = join(f.project("one's repo", ['project']), 'project')
    const b = join(f.project('two', ['project']), 'project')
    f.git(b, 'switch', '-c', 'handoff-test')
    writeFileSync(join(a, '.gitignore'), 'private\n')
    f.git(a, 'add', '.gitignore')
    f.git(a, 'commit', '-m', 'unpushed')
    writeFileSync(join(a, 'sample'), 'staged\n')
    f.git(a, 'add', 'sample')
    writeFileSync(join(a, 'sample'), 'work\n')
    writeFileSync(join(a, 'private'), 'nothing')
    writeFileSync(join(a, 'new file\nname'), Buffer.from([0, 5, 255]))
    const before = f.git(a, 'status', '--porcelain')
    const members = normalizeMembers(['.'])
    const src = stage(a, f.env('test')),
      dst = stage(b, f.env('test'))
    await usingStages([src, dst], async () => {
      const omit = await snapshot(src, members, false)
      const changes = await snapshot(src, members, true)
      assert.throws(() => assertUnchanged(omit, changes))
      assert.equal(changes[0].untracked, 1)
      assert.equal(changes[0].unstaged, 1)
      assert.equal(changes[0].staged, 1)
      assert.ok((await syncGit(src, dst, members, 'handoff-test', changes, () => {})) > 0)
      await assert.rejects(
        syncGit(src, dst, members, 'handoff-test', changes, () => {}),
        /branch/
      )
    })
    assert.deepEqual(readdirSync(b).sort(), ['.git', '.gitignore', 'new file\nname', 'sample'])
    assert.equal(f.git(b, 'rev-parse', 'HEAD'), f.git(a, 'rev-parse', 'HEAD'))
    assert.equal(f.git(b, 'show', ':sample'), 'staged')
    assert.equal(readFileSync(join(b, 'sample'), 'utf-8'), 'work\n')
    assert.deepEqual(readFileSync(join(b, 'new file\nname')), Buffer.from([0, 5, 255]))
    assert.equal(f.git(a, 'status', '--porcelain'), before)
    assert.equal(f.git(b, 'status', '--porcelain'), before)
  } finally {
    await f.stop()
  }
})
