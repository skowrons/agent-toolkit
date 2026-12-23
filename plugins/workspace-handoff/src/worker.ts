import type { OrcaWorkerApi } from 'orca/worker'
import { orcaFleet, type Fleet } from '@skowrons/orca-runtime-client'
import { setTimeout as delay } from 'node:timers/promises'
import { sources, targets } from './catalog.ts'
import { review, transfer, type Prepared } from './handoff.ts'
import {
  History,
  latest,
  compare,
  completed,
  reminder,
  resolvePlace,
  reviewWarning,
  stateOf,
  type Task
} from './history.ts'
import type { Job, Result } from './protocol.ts'

export async function attempt<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await work() }
  } catch (e) {
    // CLI transport errors can include the connection URI. Neither tokens nor raw
    // transcripts belong in the render tree, notifications, or worker logs.
    const msg = e instanceof Error ? e.message : 'Unbekannter Fehler'
    return {
      ok: false,
      error: msg.replace(/\b(?:https?|wss?|orca):\/\/[^\s]+/gi, '[Host]').slice(0, 800)
    }
  }
}

export function register(orca: OrcaWorkerApi, getFleet: () => Fleet) {
  // Panel requests accept only row identifiers and the preview ticket. No caller
  // may supply a path, a command, a pairing code, or an arbitrary RPC payload.
  let pending: Prepared | undefined
  let current: { ticket: string; job: Job } | undefined
  const running = () => current?.job.state === 'running'
  const guard = () => {
    if (running()) throw new Error('Eine Übergabe läuft bereits.')
  }
  const history = new History(orca.storage)
  const checking = new Set<Task>()
  let disposed = false
  let timer: NodeJS.Timeout | undefined
  function publish() {
    const items = history.items()
    if (!disposed) {
      orca.panels.post('handoff.changed', items)
      const pending = items.filter((t) => t.reminder === 'pending').length
      const ready = items.filter((t) => t.reminder === 'notified' && t.state === 'ready').length
      const notices = items.filter((t) => t.reminder === 'notified').length
      void orca.host
        .call('statusBar.update', {
          id: 'reminders',
          visible: pending + notices > 0,
          text: ready
            ? ready + ' bereit'
            : pending
              ? pending + ' vorgemerkt'
              : notices + ' gemeldet',
          tone: ready ? 'success' : 'neutral',
          tooltip: 'Workspace Handoff · ' + pending + ' vorgemerkt · ' + ready + ' bereit'
        })
        .catch(() => {})
      if (pending && !timer) timer = setInterval(() => refresh(false), 20000)
      if (!pending) {
        clearInterval(timer)
        timer = undefined
      }
    }
    return items
  }
  function refresh(all: boolean) {
    for (const t of history.list()) {
      if (checking.has(t) || (!all && (!t.watch || t.watch.notified))) continue
      checking.add(t)
      void (async () => {
        try {
          const state = await stateOf(getFleet(), t).catch(() => 'unavailable' as const)
          if (disposed || !history.list().includes(t)) return
          const notify = await history.update(t, state)
          publish()
          if (notify && !disposed)
            await orca.host.call('notifications.show', {
              title: 'Übergabe bereit zur Prüfung',
              body: t.project + ' · ' + latest(t).host + ' → ' + t.watch!.host
            })
        } catch {
          orca.log('Vormerkung konnte nicht aktualisiert oder gemeldet werden.')
        } finally {
          checking.delete(t)
        }
      })()
    }
  }
  void history
    .load()
    .then(() => {
      if (disposed) return
      publish()
      refresh(false)
    })
    .catch(() => orca.log('Übergabeverlauf konnte nicht geladen werden.'))
  orca.panels.handle('handoff.history', () =>
    attempt(async () => {
      await history.load()
      refresh(true)
      return history.items()
    })
  )
  orca.panels.handle('handoff.remind', (input) =>
    attempt(async () => {
      guard()
      const build = await reminder(getFleet(), input)
      guard()
      await history.save(build)
      refresh(false)
      return publish()
    })
  )
  orca.panels.handle('handoff.cancel', ({ id }) =>
    attempt(async () => {
      guard()
      await history.remove(id, false)
      refresh(true)
      return publish()
    })
  )
  orca.panels.handle('handoff.forget', ({ id }) =>
    attempt(async () => {
      guard()
      await history.remove(id, true)
      return publish()
    })
  )
  orca.panels.handle('handoff.compare', ({ id }) =>
    attempt(async () => {
      await history.load()
      return compare(getFleet(), history.get(id))
    })
  )
  orca.panels.handle('handoff.openTask', ({ id }) =>
    attempt(async () => {
      await history.load()
      const place = latest(history.get(id))
      await resolvePlace(await getFleet().connect(place.hostId), place)
      return openWorkspace(place)
    })
  )
  orca.panels.handle('handoff.hosts', () =>
    attempt(async () => (await getFleet().hosts()).map((h) => ({ value: h.id, label: h.name })))
  )
  orca.panels.handle('handoff.chats', ({ host }) =>
    attempt(async () => {
      const r = await getFleet().connect(host)
      return (await sources(r)).map((s) => s.chat)
    })
  )
  orca.panels.handle('handoff.projects', ({ host }) =>
    attempt(async () => targets(await getFleet().connect(host)))
  )
  orca.panels.handle('handoff.review', (input) =>
    attempt(async () => {
      guard()
      pending = undefined
      await history.load()
      const prepared = await review(getFleet(), input)
      const warning = await reviewWarning(getFleet(), history.list(), prepared)
      if (warning) prepared.plan.warning = warning
      guard()
      pending = prepared
      return prepared.plan
    })
  )
  orca.panels.handle('handoff.start', ({ ticket, prompt }) =>
    attempt<Job>(async () => {
      // Re-reading the result is safe on reconnect. A ticket can never create two workspaces.
      if (current && current.ticket === ticket) return current.job
      guard()
      if (!pending || ticket !== pending.plan.ticket)
        throw new Error('Vorschau fehlt. Bitte die Übergabe erneut prüfen.')
      const selected = pending
      pending = undefined
      const entry: { ticket: string; job: Job } = {
        ticket,
        job: { state: 'running', progress: { message: 'Übergabe starten', value: 0 } }
      }
      current = entry
      void attempt(async () => {
        if ((await reviewWarning(getFleet(), history.list(), selected)) !== selected.plan.warning)
          throw new Error(
            'Der Vergleich mit der früheren Kopie hat sich geändert. Bitte erneut prüfen.'
          )
        const receipt = await transfer(selected, prompt, (progress) => {
          entry.job = { state: 'running', progress }
        })
        try {
          await history.save((tasks) => completed(tasks, selected, receipt))
          publish()
          refresh(true)
        } catch {
          // A storage error must never make a completed transfer look retryable.
          receipt.historyError = true
        }
        return receipt
      }).then((result) => {
        entry.job = { state: 'done', result }
        void orca.host
          .call('notifications.show', {
            title: result.ok ? 'Workspace übergeben' : 'Übergabe prüfen',
            body: result.ok
              ? result.value.name + ' · ' + result.value.host
              : 'Details im Handoff-Panel.'
          })
          .catch(() => {})
      })
      return entry.job
    })
  )
  orca.panels.handle('handoff.status', ({ ticket }) =>
    attempt<Job>(async () => {
      if (!current || current.ticket !== ticket)
        throw new Error('Keine laufende Übergabe gefunden. Ziel vor dem nächsten Versuch prüfen.')
      const entry = current
      if (entry.job.state === 'running') await delay(850)
      return entry.job
    })
  )
  orca.panels.handle('handoff.open', ({ session }) =>
    attempt(async () => {
      const done = current?.job
      if (done?.state !== 'done' || !done.result.ok || done.result.value.session !== session)
        throw new Error('Ziel bitte direkt in der Orca-Seitenleiste öffnen.')
      return openWorkspace(done.result.value)
    })
  )
  async function openWorkspace(receipt: {
    hostId: string
    workspaceId: string
    instanceId?: string
  }) {
    const desktop = await getFleet().connect('local')
    const hostId =
      receipt.hostId === 'local' ? 'local' : 'runtime:' + encodeURIComponent(receipt.hostId)
    const item = {
      kind: 'workspace',
      hostId,
      workspaceKey: receipt.workspaceId,
      ...(receipt.instanceId ? { instanceId: receipt.instanceId } : {})
    }
    const result = await desktop.call<{ ok: boolean }>('window.claim', {
      item,
      target: 'new-window',
      select: true
    })
    if (!result.ok)
      throw new Error(
        'Orca kann noch kein Fenster öffnen. Bitte den Workspace über die Seitenleiste auswählen.'
      )
    return true
  }
  return () => {
    disposed = true
    clearInterval(timer)
  }
}

let stop: (() => void) | undefined
export function deactivate() {
  stop?.()
  stop = undefined
}
export default function activate(orca: OrcaWorkerApi) {
  let fleet: Fleet | undefined
  stop = register(orca, () => (fleet ??= orcaFleet()))
}
