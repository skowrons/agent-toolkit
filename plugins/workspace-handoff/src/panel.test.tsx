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
      'handoff.history': { ok: true, value: [] },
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
  const host = mockHost({
    requests: {
      'handoff.history': { ok: true, value: [] },
      'handoff.hosts': { ok: true, value: [hosts[0]] }
    }
  })
  const view = await mount(panel, { host })
  assert.ok(view.find({ label: 'Zweiten Host verbinden' }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('history tracks the active workspace, comparison, reminder and safe return route', async () => {
  const item: import('./protocol').HistoryItem = {
    id: 'task',
    title: 'Vorschau',
    project: 'Kartei',
    host: 'Buildserver',
    workspace: 'handoff-123',
    route: [
      { host: 'Dieser Mac', workspace: 'Feature', at: 10 },
      { host: 'Buildserver', workspace: 'handoff-123', at: 20 }
    ],
    next: { from: 'build', to: 'local', chat: 'new', repo: 'original' },
    destination: 'Dieser Mac',
    reminder: 'off',
    state: 'working'
  }
  const host = mockHost({
    requests: {
      'handoff.history': { ok: true, value: [item] },
      'handoff.hosts': { ok: true, value: hosts },
      'handoff.compare': ({ id }) => {
        assert.equal(id, item.id)
        return {
          ok: true,
          value: {
            previous: 'Feature',
            current: 'handoff-123',
            previousChanged: true,
            currentChanged: true
          }
        }
      },
      'handoff.remind': (input) => {
        assert.deepEqual(input, item.next)
        return { ok: true, value: [{ ...item, reminder: 'pending' }] }
      },
      'handoff.cancel': { ok: true, value: [item] },
      'handoff.chats': {
        ok: true,
        value: ['other', 'new'].map((value) => ({
          value,
          label: value,
          workspace: 'Feature',
          project: 'Kartei',
          repos: ['app'],
          updated: 1
        }))
      },
      'handoff.projects': {
        ok: true,
        value: [
          { value: 'other', label: 'Anderes Projekt' },
          { value: 'original', label: 'Kartei' }
        ]
      },
      'handoff.review': (input) => {
        assert.deepEqual(input, { ...item.next, untracked: false })
        return {
          ok: true,
          value: { ...review, warning: 'Auf beiden Seiten wurde weitergearbeitet.' }
        }
      },
      'handoff.forget': { ok: true, value: [] }
    }
  })
  const view = await mount(panel, { host })
  assert.ok(view.find({ text: 'Arbeitet' }))
  await view.press({ label: 'Letzte zwei Stände vergleichen' })
  assert.ok(view.find({ text: /frühere Kopie/ }))
  await view.press({ text: 'Rückgabe vormerken' })
  assert.ok(view.find({ text: /Vorgemerkt/ }))
  await view.post('handoff.changed', [{ ...item, reminder: 'notified', state: 'ready' }])
  assert.ok(view.find({ text: 'Chat frei' }))
  await view.press({ text: 'Vormerkung aufheben' })
  await view.press({ text: 'Rückweg vorbereiten' })
  await view.press({ text: 'Übergabe prüfen' })
  assert.ok(view.find({ text: /beiden Seiten/ }))
  await view.press({ text: 'Zurück' })
  await view.press({ text: 'Zum Verlauf' })
  await view.toggle({ label: /Verlauf ·/ })
  await view.press({ text: 'Aus Verlauf entfernen' })
  await view.press({ text: 'Entfernen' })
  assert.ok(view.find({ label: 'Ziel' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})
