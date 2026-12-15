import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import type { Review } from './protocol'

const hosts = [
  { value: 'local', label: 'Dieser Mac' },
  { value: 'build', label: 'Buildserver' }
]
const review: Review = {
  ticket: 'test',
  name: 'handoff-123',
  from: 'Dieser Mac',
  to: 'Buildserver',
  source: '/src',
  destination: '/repo',
  chat: 'Ein Chat',
  duplicate: true,
  repos: [
    {
      name: 'api',
      head: 'abcdef123456',
      staged: 1,
      unstaged: 2,
      untracked: 3,
      files: ['note.txt', 'config.yml', 'data.csv']
    }
  ]
}

test('the user reviews the transfer before starting, then sees the receipt', async () => {
  let starts = 0
  const host = mockHost({
    requests: {
      'handoff.hosts': { ok: true, value: hosts },
      'handoff.chats': {
        ok: true,
        value: [
          {
            value: 'chat1',
            label: 'Ein Chat',
            workspace: 'Feature',
            project: 'Projekt',
            repos: ['api', 'web'],
            updated: 1
          }
        ]
      },
      'handoff.projects': { ok: true, value: [{ value: 'p1', label: 'Projekt' }] },
      'handoff.review': (s) => {
        assert.deepEqual(s, {
          from: 'local',
          to: 'build',
          chat: 'chat1',
          repo: 'p1',
          untracked: true
        })
        return { ok: true, value: review }
      },
      'handoff.start': (input) => {
        ++starts
        assert.deepEqual(input, { ticket: 'test', prompt: 'Tests ausführen' })
        return {
          ok: true,
          value: { state: 'running', progress: { message: 'Daten übertragen', value: 0.5 } }
        }
      },
      'handoff.status': {
        ok: true,
        value: {
          state: 'done',
          result: {
            ok: true,
            value: {
              name: review.name,
              host: 'Buildserver',
              session: 'chat2',
              thread: 'id',
              forked: true,
              repositories: 2,
              bytes: 1024,
              sent: true,
              workspaceId: 'test-workspace',
              hostId: 'build'
            }
          }
        }
      },
      'handoff.open': ({ session }) => {
        assert.equal(session, 'chat2')
        return { ok: true, value: true }
      }
    }
  })
  const view = await mount(panel, { host })
  await view.select({ label: 'Ziel' }, 'build')
  await view.toggle({ label: 'Neue Dateien mitnehmen' })
  await view.press({ text: 'Übergabe prüfen' })
  assert.equal(starts, 0)
  assert.ok(view.find({ text: 'Jetzt übertragen' }))
  assert.ok(view.find({ text: /eigene Codex-ID/ }))
  await view.type({ label: 'Nächste Aufgabe (optional)' }, 'Tests ausführen')
  await view.press({ text: 'Übergeben und starten' })
  assert.equal(starts, 1)
  await view.press({ text: 'Im neuen Fenster öffnen' })
  assert.ok(view.find({ text: 'Rückweg vorbereiten' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})
test('unpaired machines need no cloud sign-in', async () => {
  const host = mockHost({ requests: { 'handoff.hosts': { ok: true, value: [hosts[0]] } } })
  const view = await mount(panel, { host })
  assert.ok(view.find({ label: 'Zweiten Host verbinden' }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})
