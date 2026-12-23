import test from 'node:test'
import assert from 'node:assert/strict'
import { native, waitForAnswer } from './native.ts'
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { review, transfer } from '../plugins/workspace-handoff/src/handoff.ts'
import { completed, compare } from '../plugins/workspace-handoff/src/history.ts'
import { sources } from '../plugins/workspace-handoff/src/catalog.ts'

test(
  'two real Orca profiles, four repositories and real Codex with a local Responses stub',
  { timeout: 240_000 },
  async () => {
    const n = await native()
    const { a, b, chat, worktree, inputs, git } = n
    const report = ({ message }: { message: string }) => console.log(message)
    const payload = randomBytes(421_000)
    try {
      const api = join(worktree.path, 'api'),
        web = join(worktree.path, 'web')
      writeFileSync(join(api, 'local'), 'unpushed\n')
      git(api, 'add', 'local')
      git(api, 'commit', '-m', 'unpushed')
      writeFileSync(join(web, 'sample'), 'staged\n')
      git(web, 'add', 'sample')
      writeFileSync(join(web, 'sample'), 'work\n')
      writeFileSync(join(web, 'binary'), payload)
      writeFileSync(join(worktree.path, 'app', '.env'), 'ignored\n')
      git(join(worktree.path, 'app'), 'config', 'core.excludesFile', join(n.dir, 'exclude'))
      writeFileSync(join(n.dir, 'exclude'), '.env\n')
      const p = await review(n.fleet, {
        from: a.r.id,
        to: b.r.id,
        chat,
        repo: b.repo,
        untracked: true
      })
      assert.equal(p.plan.duplicate, false)
      const result = await transfer(p, 'fixture-user-2', report)
      assert.equal(result.thread, p.row.session.sessionId)
      await waitForAnswer(b.r, result.session, 2)
      const there = (await sources(b.r)).find((s) => s.chat.value === result.session)!
      assert.equal(there.session.sessionId, result.thread)
      assert.equal(there.members.length, 4)
      assert.ok(
        inputs[1].includes('fixture-user-1') &&
          inputs[1].includes('Orca-fixture-answer-1') &&
          inputs[1].includes('fixture-user-2')
      )
      assert.ok(inputs[1].includes(there.wt.path))
      assert.ok(!existsSync(join(there.wt.path, 'app', '.env')))
      assert.equal(
        git(join(there.wt.path, 'api'), 'rev-parse', 'HEAD'),
        git(api, 'rev-parse', 'HEAD')
      )
      assert.equal(git(join(there.wt.path, 'web'), 'show', ':sample'), 'staged')
      assert.equal(readFileSync(join(there.wt.path, 'web', 'sample'), 'utf-8'), 'work\n')
      assert.deepEqual(readFileSync(join(there.wt.path, 'web', 'binary')), payload)
      const task = completed([], p, result)
      const before = await compare(n.fleet, task)
      assert.equal(before.currentChanged, false)
      assert.equal(before.previousChanged, false)
      writeFileSync(join(there.wt.path, 'shared', 'sample'), 'on server\n')
      const changed = await compare(n.fleet, task)
      assert.equal(changed.currentChanged, true)
      assert.equal(changed.previousChanged, false)
      const p2 = await review(n.fleet, {
        from: b.r.id,
        to: a.r.id,
        chat: result.session,
        repo: a.repo,
        untracked: true
      })
      assert.equal(p2.plan.duplicate, true)
      const back = await transfer(p2, 'fixture-user-3', report)
      assert.notEqual(back.thread, result.thread)
      const last = await waitForAnswer(a.r, back.session, 3)
      const here = (await sources(a.r)).find((s) => s.chat.value === back.session)!
      assert.equal(here.session.sessionId, back.thread)
      assert.ok(inputs[2].includes(here.wt.path))
      for (const text of [
        'fixture-user-1',
        'Orca-fixture-answer-1',
        'fixture-user-2',
        'Orca-fixture-answer-2',
        'fixture-user-3'
      ]) {
        assert.equal(inputs[2].split(text).length, 2)
        assert.ok(JSON.stringify(last).includes(text))
      }
      assert.equal(readFileSync(join(here.wt.path, 'shared', 'sample'), 'utf-8'), 'on server\n')
      assert.equal(readFileSync(join(worktree.path, 'shared', 'sample'), 'utf-8'), 'base\n')
      for (const path of [here.wt.path, there.wt.path, worktree.path]) {
        assert.ok(!readdirSync(path).some((n) => n.startsWith('.orca-handoff-')))
      }
    } finally {
      await n.stop()
    }
  }
)
