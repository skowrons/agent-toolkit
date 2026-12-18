export type Host = { id: string; name: string }
export type Capacity = { used: number; total: number }
export type Disk = Capacity & { name: string }
export type Task = { pid: number; name: string; cpu: number; rss: number }
export type Reading = {
  cpu: number | null
  ram: Capacity | null
  disks: Disk[]
  processes: Task[]
  note?: string
}
export type Sample = Reading & { at: number }
export const metrics = ['cpu', 'ram', 'disk'] as const
export type Metric = (typeof metrics)[number]
export const labels = { cpu: 'CPU', ram: 'RAM', disk: 'Disk' }
export type Limits = Record<Metric, [number, number]>
export type Preferences = {
  limits: Limits
  hidden: string[]
  order: string[]
  collapsed: string[]
  notify: boolean
}
export function defaults(): Preferences {
  return {
    limits: { cpu: [70, 90], ram: [75, 90], disk: [80, 90] },
    hidden: [],
    order: [],
    collapsed: [],
    notify: false
  }
}
export function validPreferences(value: unknown): value is Preferences {
  const p = value as Preferences
  return (
    !!p &&
    typeof p.notify === 'boolean' &&
    [p.order, p.hidden, p.collapsed].every(
      (ids) => Array.isArray(ids) && ids.every((id) => typeof id === 'string')
    ) &&
    metrics.every((key) => {
      const v = p.limits?.[key]
      return (
        Array.isArray(v) &&
        v.length === 2 &&
        v.every(Number.isInteger) &&
        v[0] > 0 &&
        v[0] < v[1] &&
        v[1] <= 100
      )
    })
  )
}
export function percent(c: Capacity) {
  return Math.round((100 * c.used) / c.total)
}
export function fullest(disks: Disk[]) {
  return disks.reduce<Disk | undefined>(
    (best, d) => (!best || percent(d) > percent(best) ? d : best),
    undefined
  )
}
export function values(s: Reading) {
  const disk = fullest(s.disks)
  return { cpu: s.cpu, ram: s.ram ? percent(s.ram) : null, disk: disk ? percent(disk) : null }
}
export function level(n: number | null, [warn, critical]: [number, number]) {
  return n === null ? 'unknown' : n >= critical ? 'critical' : n >= warn ? 'warning' : 'normal'
}
export function summary(s: Reading) {
  const v = values(s)
  return metrics.map((k) => labels[k] + ' ' + (v[k] === null ? '–' : v[k] + '%')).join(' · ')
}
export type Catalog = { hosts: Host[]; prefs: Preferences; active: string | null; warning?: string }
declare module 'orca' {
  interface PluginRequests {
    'monitor.list': { output: Catalog }
    'monitor.read': { input: { id: string }; output: Sample | null }
    'monitor.save': { input: Preferences; output: boolean }
  }
}
