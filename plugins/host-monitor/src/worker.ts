import type { OrcaWorkerApi } from 'orca/worker'
import { orcaFleet, type Fleet } from '@skowrons/orca-runtime-client'
import { localReading } from './probe.ts'
import { Remote } from './remote.ts'
import {
  defaults,
  validPreferences,
  metrics,
  labels,
  values,
  summary,
  level,
  type Host,
  type Preferences,
  type Sample
} from './protocol.ts'

type Monitor = {
  remote?: Remote
  pending?: Promise<Sample | null>
  sample?: Sample | null
  expires?: NodeJS.Timeout
  alarm: string[]
  lastAlert: number
}

export function register(api: OrcaWorkerApi, getFleet: () => Fleet) {
  const monitors = new Map<string, Monitor>()
  let hosts: Host[] = []
  let active: string | null = null
  let prefs = defaults()
  let initialized = false
  let paused: NodeJS.Timeout | undefined

  function updateStatus() {
    const selected =
      hosts.find((h) => h.id === active && !prefs.hidden.includes(h.id)) ??
      hosts.find((h) => !prefs.hidden.includes(h.id))
    const s = selected && monitors.get(selected.id)?.sample
    const v = s && values(s)
    const states = v && metrics.map((k) => level(v[k], prefs.limits[k]))
    const tone = states?.includes('critical')
      ? 'danger'
      : states?.includes('warning')
        ? 'warning'
        : 'neutral'
    void api.host
      .call('statusBar.update', {
        id: 'usage',
        visible: !!selected,
        tone,
        text: s ? summary(s) : s === null ? 'Offline' : 'Monitor',
        tooltip: selected
          ? selected.name + ' · ' + (s ? summary(s) : 'Host Monitor')
          : 'Host Monitor'
      })
      .catch(() => {})
  }
  function alert(host: Host, m: Monitor, s: Sample) {
    const v = values(s)
    const high = metrics.filter((k) => level(v[k], prefs.limits[k]) === 'critical')
    if (
      prefs.notify &&
      high.some((k) => !m.alarm.includes(k)) &&
      Date.now() - m.lastAlert >= 300000
    ) {
      m.lastAlert = Date.now()
      void api.host
        .call('notifications.show', {
          title: 'Host Monitor · ' + host.name,
          body:
            high.map((k) => labels[k] + ' ' + v[k] + ' %').join(' · ') + ' · Kritische Auslastung'
        })
        .catch(() => {})
    }
    m.alarm = prefs.notify ? high : []
  }
  async function drop(id: string) {
    const m = monitors.get(id)
    if (!m) return
    monitors.delete(id)
    clearTimeout(m.expires)
    await m.remote?.close()
  }
  async function focusedHost() {
    const ctx = await api.host.call('workspace.readContext')
    if (!ctx?.workspaceId) return null
    const { workspaces } = await api.host.call('workspace.list')
    const current = workspaces.find((w) => w.id === ctx.workspaceId)
    if (!current) return null
    return (
      hosts.find(
        (h) =>
          (h.id === 'local' ? 'local' : 'runtime:' + encodeURIComponent(h.id)) ===
          (current.hostId ?? 'local')
      )?.id ?? null
    )
  }
  function removeUnused() {
    for (const id of monitors.keys())
      if (!hosts.some((h) => h.id === id) || prefs.hidden.includes(id)) void drop(id)
  }
  api.panels.handle('monitor.list', async () => {
    if (!initialized) {
      const saved = await api.storage.get('preferences')
      if (validPreferences(saved)) prefs = saved
      initialized = true
    }
    let warning: string | undefined
    try {
      hosts = await getFleet().hosts()
    } catch {
      hosts = [{ name: 'Dieser Rechner', id: 'local' }]
      warning = 'Orca-Verbindungen nicht verfügbar'
    }
    removeUnused()
    active = await Promise.race([
      focusedHost().catch(() => null),
      new Promise<null>((r) => setTimeout(() => r(null), 800))
    ])
    clearTimeout(paused)
    paused = setTimeout(() => {
      void api.host
        .call('statusBar.update', {
          id: 'usage',
          text: 'Pausiert',
          tooltip: 'Zum Messen Host Monitor öffnen',
          tone: 'neutral'
        })
        .catch(() => {})
    }, 11000)
    updateStatus()
    return { hosts, prefs, active, ...(warning ? { warning } : {}) }
  })
  api.panels.handle('monitor.save', async (input: Preferences) => {
    if (!validPreferences(input)) return false
    await api.storage.set('preferences', input)
    prefs = input
    removeUnused()
    updateStatus()
    return true
  })
  api.panels.handle('monitor.read', async ({ id }, { signal }) => {
    const host = hosts.find((h) => h.id === id)
    if (!host || prefs.hidden.includes(id)) return null
    let state = monitors.get(id)
    if (!state) {
      state = { alarm: [], lastAlert: 0, remote: id === 'local' ? undefined : new Remote() }
      monitors.set(id, state)
    }
    const m = state
    clearTimeout(m.expires)
    m.expires = setTimeout(() => void drop(id), 10000)
    if (m.pending) return m.pending
    async function read(host: Host) {
      try {
        const s = m.remote
          ? await m.remote.read(await getFleet().connect(id))
          : { ...(await localReading()), at: Date.now() }
        if (monitors.get(id) !== m || signal.aborted) return null
        alert(host, m, s)
        m.sample = s
        return s
      } catch {
        m.sample = null
        return null
      } finally {
        m.pending = undefined
        if (monitors.get(id) === m) updateStatus()
      }
    }
    m.pending = read(host)
    return m.pending
  })
  return async () => {
    clearTimeout(paused)
    await Promise.all([...monitors.keys()].map(drop))
  }
}

let stop: (() => Promise<void>) | undefined
export default function activate(api: OrcaWorkerApi) {
  let fleet: Fleet | undefined
  stop = register(api, () => (fleet ??= orcaFleet()))
}
export async function deactivate() {
  await stop?.()
}
