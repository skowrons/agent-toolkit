import type { OrcaWorkerApi } from 'orca/worker'
import { orcaFleet, type Fleet } from '@skowrons/orca-runtime-client'
import { setTimeout as delay } from 'node:timers/promises'
import { sources, targets } from './catalog.ts'
import { review, transfer, type Prepared } from './handoff.ts'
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
      const prepared = await review(getFleet(), input)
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
      void attempt(() =>
        transfer(selected, prompt, (progress) => {
          entry.job = { state: 'running', progress }
        })
      ).then((result) => {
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
      const receipt = done.result.value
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
    })
  )
}

export default function activate(orca: OrcaWorkerApi) {
  let fleet: Fleet | undefined
  register(orca, () => (fleet ??= orcaFleet()))
}
