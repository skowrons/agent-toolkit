import { randomUUID } from 'node:crypto'
import type { Fleet, Runtime } from '@skowrons/orca-runtime-client'
import type { StorageApi } from 'orca/host'
import { catalog, layout, sources, type Workspace } from './catalog.ts'
import { sha, Stage, usingStages } from './channel.ts'
import { chatPage, chatState } from './codex.ts'
import { normalizeMembers, sameLayout, snapshot, type Change } from './git.ts'
import type { Prepared } from './handoff.ts'
import type { ChatState, Comparison, HistoryItem, Receipt, Reminder } from './protocol.ts'

type Place = {
  hostId: string
  host: string
  repo: string
  workspaceId: string
  instanceId?: string
  name: string
  session: string
  at: number
  baseline?: { digest: string; untracked: boolean }
}
type Watch = { to: string; host: string; repo: string; notified: boolean }
export type Task = {
  id: string
  title: string
  project: string
  places: Place[]
  watch?: Watch
}

const key = 'handoff.history.v1'
const maxTasks = 20
const maxPlaces = 10
const maxWatches = 8

function isPlace(v: unknown): v is Place {
  if (!v || typeof v !== 'object') return false
  const p = v as Place
  return (
    [p.hostId, p.host, p.repo, p.workspaceId, p.name, p.session].every(
      (s) => typeof s === 'string' && s.length > 0
    ) &&
    Number.isFinite(p.at) &&
    (p.instanceId === undefined || typeof p.instanceId === 'string') &&
    (p.baseline === undefined ||
      (typeof p.baseline?.untracked === 'boolean' && typeof p.baseline.digest === 'string'))
  )
}
function isTask(v: unknown): v is Task {
  if (!v || typeof v !== 'object') return false
  const t = v as Task
  return (
    typeof t.id === 'string' &&
    typeof t.title === 'string' &&
    typeof t.project === 'string' &&
    Array.isArray(t.places) &&
    t.places.length > 0 &&
    t.places.length <= maxPlaces &&
    t.places.every(isPlace) &&
    (t.watch === undefined ||
      (typeof t.watch?.notified === 'boolean' &&
        [t.watch.to, t.watch.host, t.watch.repo].every((s) => typeof s === 'string'))) &&
    (t.places.length > 1 || !!t.watch)
  )
}

export function latest(t: Task) {
  return t.places[t.places.length - 1]
}
function matches(p: Place, s: Reminder) {
  return p.hostId === s.from && p.session === s.chat
}
function active(tasks: Task[], s: Reminder) {
  return tasks.find((t) => matches(latest(t), s))
}

function view(t: Task, state?: ChatState): HistoryItem {
  const here = latest(t)
  const back = t.places.at(-2)!
  const w = t.watch
  return {
    id: t.id,
    project: t.project,
    title: t.title,
    host: here.host,
    workspace: here.name,
    route: t.places.map((p) => ({ host: p.host, workspace: p.name, at: p.at })),
    next: {
      from: here.hostId,
      chat: here.session,
      to: w?.to ?? back.hostId,
      repo: w?.repo ?? back.repo
    },
    destination: w?.host ?? back.host,
    reminder: w ? (w.notified ? 'notified' : 'pending') : 'off',
    ...(state ? { state } : {})
  }
}

function sourcePlace(
  row: Awaited<ReturnType<typeof sources>>[number],
  hostId: string,
  host: string
): Place {
  return {
    hostId,
    host,
    repo: row.wt.repoId,
    workspaceId: row.wt.id,
    name: row.wt.displayName,
    ...(row.wt.instanceId ? { instanceId: row.wt.instanceId } : {}),
    session: row.chat.value,
    at: Date.now()
  }
}

function digest(changes: Change[]) {
  // Keep the Git evidence, never patches, file names or message bodies.
  return sha(
    Buffer.from(JSON.stringify(changes.map((c) => [c.head, c.indexHash, c.workHash, c.untracked])))
  )
}

export function completed(tasks: Task[], p: Prepared, receipt: Receipt): Task {
  const t = active(tasks, p.input)
  const { untracked } = p.input
  const origin = sourcePlace(p.row, p.input.from, p.plan.from)
  origin.at = t ? latest(t).at : origin.at
  origin.baseline = { untracked, digest: digest(p.changes) }
  // Transfer verified HEAD and both patches in the new checkout. Excluded files stayed behind.
  const destination: Place = {
    hostId: receipt.hostId,
    host: receipt.host,
    repo: p.project.id,
    workspaceId: receipt.workspaceId,
    name: receipt.name,
    session: receipt.session,
    at: Date.now(),
    ...(receipt.instanceId ? { instanceId: receipt.instanceId } : {}),
    baseline: {
      untracked,
      digest: digest(untracked ? p.changes : p.changes.map((c) => ({ ...c, untracked: 0 })))
    }
  }
  return {
    id: t?.id ?? randomUUID(),
    title: t?.title ?? p.row.chat.label,
    project: t?.project ?? p.row.chat.project,
    places: [...(t?.places.slice(0, -1) ?? []), origin, destination].slice(-maxPlaces)
  }
}

// Re-resolve the workspace on its host. No command, path or repo layout comes from storage.
export async function resolvePlace(r: Runtime, p: Place) {
  const { worktrees } = await r.call<{ worktrees: Workspace[] }>('worktree.list', {})
  const wt = worktrees.find(
    (w) =>
      w.id === p.workspaceId &&
      w.repoId === p.repo &&
      w.hostId === 'local' &&
      !w.isArchived &&
      !w.isBare &&
      (!p.instanceId || w.instanceId === p.instanceId)
  )
  if (!wt) throw new Error('Workspace nicht mehr verfügbar. Bitte den Host und das Projekt prüfen.')
  return wt
}
async function inspect(fleet: Fleet, p: Place, prepared?: Prepared) {
  if (!p.baseline) throw new Error('Keine Vergleichsdaten für diesen Workspace.')
  if (prepared && matches(p, prepared.input) && p.baseline.untracked === prepared.input.untracked)
    return digest(prepared.changes)
  const r = await fleet.connect(p.hostId)
  const [wt, repos] = await Promise.all([resolvePlace(r, p), catalog(r)])
  const project = repos.find((v) => v.id === p.repo)
  if (!project) throw new Error('Projekt nicht mehr verfügbar.')
  const stage = new Stage(r, wt)
  const { untracked } = p.baseline
  return usingStages([stage], async () =>
    digest(await snapshot(stage, layout(wt, project.paths), untracked))
  )
}

export async function compare(fleet: Fleet, t: Task, prepared?: Prepared): Promise<Comparison> {
  const current = latest(t)
  const previous = t.places.at(-2)
  if (!previous) throw new Error('Noch keine Übergabe zum Vergleichen.')
  const [a, b] = await Promise.all([inspect(fleet, previous), inspect(fleet, current, prepared)])
  return {
    previous: previous.host + ' · ' + previous.name,
    current: current.host + ' · ' + current.name,
    previousChanged: a !== previous.baseline?.digest,
    currentChanged: b !== current.baseline?.digest
  }
}

export async function reviewWarning(fleet: Fleet, tasks: Task[], p: Prepared) {
  const t = active(tasks, p.input)
  if (!t) {
    const older = tasks.find((t) => t.places.some((place) => matches(place, p.input)))
    if (older)
      return (
        'Du hast eine ältere Kopie gewählt. Zuletzt übergeben an ' +
        latest(older).host +
        ' · ' +
        latest(older).name +
        '. Diese Übergabe beginnt einen eigenen Verlauf.'
      )
  }
  if (!t || t.places.length < 2) return
  try {
    const result = await compare(fleet, t, p)
    if (result.previousChanged)
      return (
        (result.currentChanged
          ? 'Auf beiden Seiten wurde weitergearbeitet. '
          : 'Die frühere Quelle hat sich geändert. ') +
        'Änderungen in ' +
        result.previous +
        ' werden nicht zusammengeführt. Prüfe beide Arbeitsstände.'
      )
  } catch {
    return 'Vergleich mit der früheren Quelle nicht möglich. Prüfe beide Arbeitsstände vor der Übergabe.'
  }
}

export async function reminder(fleet: Fleet, s: Reminder) {
  if (!s || s.from === s.to) throw new Error('Zwei unterschiedliche Hosts auswählen.')
  const [hosts, source, target] = await Promise.all([
    fleet.hosts(),
    fleet.connect(s.from),
    fleet.connect(s.to)
  ])
  const [rows, projects] = await Promise.all([sources(source), catalog(target)])
  const row = rows.find((c) => c.chat.value === s.chat)
  const project = projects.find((p) => p.id === s.repo)
  if (!row || !project) throw new Error('Chat oder Zielprojekt nicht gefunden. Bitte neu laden.')
  sameLayout(row.members, normalizeMembers(project.paths))
  const place = sourcePlace(row, s.from, hosts.find((h) => h.id === s.from)!.name)
  const watch = {
    to: s.to,
    host: hosts.find((h) => h.id === s.to)!.name,
    repo: project.id,
    notified: false
  }
  return (tasks: Task[]): Task => {
    const t = active(tasks, s)
    if (!t?.watch && tasks.filter((t) => t.watch).length >= maxWatches)
      throw new Error('Es sind bereits acht Übergaben vorgemerkt.')
    if (!t && tasks.some((t) => t.places.some((p) => matches(p, s))))
      throw new Error(
        'Ältere Kopie gewählt. Bitte den letzten Workspace aus dem Verlauf verwenden.'
      )
    return {
      ...(t ?? {
        id: randomUUID(),
        title: row.chat.label,
        project: row.chat.project,
        places: [place]
      }),
      watch
    }
  }
}

export async function stateOf(fleet: Fleet, t: Task): Promise<ChatState> {
  const p = latest(t)
  const r = await fleet.connect(p.hostId)
  const state = chatState(await chatPage(r, p.session))
  if (state === 'ready' && t.watch && !t.watch.notified) {
    const w = t.watch
    const [wt, projects, sources] = await Promise.all([
      resolvePlace(r, p),
      fleet.connect(w.to).then(catalog),
      catalog(r)
    ])
    const target = projects.find((v) => v.id === w.repo)
    if (!target) return 'unavailable'
    const source = sources.find((v) => v.id === wt.repoId)
    if (!source) return 'unavailable'
    sameLayout(layout(wt, source.paths), normalizeMembers(target.paths))
  }
  return state
}

export class History {
  private storage: Pick<StorageApi, 'get' | 'set'>
  private queue = Promise.resolve()
  private tasks: Task[] = []
  private loaded = false
  private states = new Map<string, ChatState>()
  constructor(storage: Pick<StorageApi, 'get' | 'set'>) {
    this.storage = storage
  }

  async load() {
    if (this.loaded) return
    const data = await this.storage.get(key)
    if (this.loaded) return
    if (
      data !== null &&
      (!Array.isArray(data) ||
        data.length > maxTasks ||
        !data.every(isTask) ||
        data.filter((t) => t.watch).length > maxWatches)
    )
      throw new Error('Gespeicherter Übergabeverlauf ist ungültig.')
    this.tasks = (data as Task[] | null) ?? []
    this.loaded = true
  }
  list() {
    return this.tasks
  }
  items() {
    return this.tasks.map((t) => view(t, this.states.get(t.id)))
  }
  get(id: string) {
    const t = this.tasks.find((t) => t.id === id)
    if (!t) throw new Error('Eintrag nicht mehr verfügbar. Bitte neu laden.')
    return t
  }

  // Serialise panel, transfer and poll writes. Never put an old reminder back after cancellation.
  private change(edit: (tasks: Task[]) => Task[] | undefined) {
    const next = this.queue.then(async () => {
      await this.load()
      const updated = edit(this.tasks)
      if (!updated) return
      await this.storage.set(key, updated)
      for (const old of this.tasks) if (!updated.includes(old)) this.states.delete(old.id)
      this.tasks = updated
    })
    this.queue = next.catch(() => {})
    return next
  }

  save(build: (tasks: Task[]) => Task) {
    return this.change((tasks) => {
      const task = build(tasks)
      const next = [task, ...tasks.filter((t) => t.id !== task.id)]
      if (next.length > maxTasks) {
        let i = next.length - 1
        while (next[i].watch) i--
        next.splice(i, 1)
      }
      return next
    })
  }
  remove(id: string, forget: boolean) {
    return this.change((tasks) => {
      const t = this.get(id)
      if (forget || t.places.length === 1) return tasks.filter((x) => x !== t)
      const { watch, ...kept } = t
      return tasks.map((x) => (x === t ? kept : x))
    })
  }
  async update(t: Task, state: ChatState) {
    if (!this.tasks.includes(t)) return false
    this.states.set(t.id, state)
    if (state !== 'ready' || !t.watch || t.watch.notified) return false
    const notified = { ...t, watch: { ...t.watch, notified: true } }
    await this.change((tasks) =>
      tasks.includes(t) ? tasks.map((x) => (x === t ? notified : x)) : undefined
    )
    if (!this.tasks.includes(notified)) return false
    this.states.set(t.id, state)
    return true
  }
}
