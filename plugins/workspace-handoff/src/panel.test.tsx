import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import type { Review } from './protocol'

const hosts = [
  { value: 'local', label: 'This Mac' },
  { value: 'build', label: 'Build server' }
]
const review: Review = {
  ticket: 'test',
  name: 'handoff-123',
  from: 'This Mac',
  to: 'Build server',
  source: '/src',
  destination: '/repo',
  chat: 'Sample chat',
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
            label: 'Sample chat',
            workspace: 'Feature',
            project: 'Project',
            repos: ['api', 'web'],
            updated: 1
          }
        ]
      },
      'handoff.projects': { ok: true, value: [{ value: 'p1', label: 'Project' }] },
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
        assert.deepEqual(input, { ticket: 'test', prompt: 'Run tests' })
        return {
          ok: true,
          value: { state: 'running', progress: { message: 'Transferring data', value: 0.5 } }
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
              host: 'Build server',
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
  await view.select({ label: 'Destination' }, 'build')
  await view.toggle({ label: 'Include new files' })
  await view.press({ text: 'Review handoff' })
  assert.equal(starts, 0)
  assert.ok(view.find({ text: 'Transfer now' }))
  assert.ok(view.find({ text: /own Codex ID/ }))
  await view.type({ label: 'Next task (optional)' }, 'Run tests')
  await view.press({ text: 'Transfer and start' })
  assert.equal(starts, 1)
  await view.press({ text: 'Open in new window' })
  assert.ok(view.find({ text: 'Prepare return' }))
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
  assert.ok(view.find({ label: 'Connect a second host' }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('history tracks the active workspace, comparison, reminder and safe return route', async () => {
  const item: import('./protocol').HistoryItem = {
    id: 'task',
    title: 'Preview',
    project: 'Demo project',
    host: 'Build server',
    workspace: 'handoff-123',
    route: [
      { host: 'This Mac', workspace: 'Feature', at: 10 },
      { host: 'Build server', workspace: 'handoff-123', at: 20 }
    ],
    next: { from: 'build', to: 'local', chat: 'new', repo: 'original' },
    destination: 'This Mac',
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
          project: 'Demo project',
          repos: ['app'],
          updated: 1
        }))
      },
      'handoff.projects': {
        ok: true,
        value: [
          { value: 'other', label: 'Another project' },
          { value: 'original', label: 'Demo project' }
        ]
      },
      'handoff.review': (input) => {
        assert.deepEqual(input, { ...item.next, untracked: false })
        return {
          ok: true,
          value: { ...review, warning: 'Work continued on both sides.' }
        }
      },
      'handoff.forget': { ok: true, value: [] }
    }
  })
  const view = await mount(panel, { host })
  assert.ok(view.find({ text: 'Working' }))
  await view.press({ label: 'Compare last two workspaces' })
  assert.ok(view.find({ text: /previous copy/ }))
  await view.press({ text: 'Set return reminder' })
  assert.ok(view.find({ text: /Reminder set/ }))
  await view.post('handoff.changed', [{ ...item, reminder: 'notified', state: 'ready' }])
  assert.ok(view.find({ text: 'Chat ready' }))
  await view.press({ text: 'Cancel reminder' })
  await view.press({ text: 'Prepare return' })
  await view.press({ text: 'Review handoff' })
  assert.ok(view.find({ text: /both sides/ }))
  await view.press({ text: 'Back' })
  await view.press({ text: 'View history' })
  await view.toggle({ label: /History ·/ })
  await view.press({ text: 'Remove from history' })
  await view.press({ text: 'Remove' })
  assert.ok(view.find({ label: 'Destination' }))
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})
