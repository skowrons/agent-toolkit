import {
  defaults,
  validPreferences,
  metrics,
  labels,
  level,
  values,
  summary,
  percent,
  type Host,
  type Sample,
  type Preferences,
  type Metric,
  type Capacity
} from './protocol'

const main = document.querySelector('main')!
const form = document.querySelector('form')!
const footer = document.querySelector('footer')!
const notice = document.querySelector('aside')!
const settings = document.querySelector<HTMLButtonElement>('#settings')!
const refresh = document.querySelector<HTMLButtonElement>('#refresh')!
const rows = new Map<string, Row>()
const pending = new Set<string>()
let hosts: Host[] = []
let active: string | null = null
let prefs = defaults()
let saving = false
let loading = false
let loaded = false
type Point = { at: number; value: ReturnType<typeof values>; drives: Map<string, number> }
type Row = { sample?: Sample | null; points: Point[]; tab?: 'cpu' | 'rss'; last?: number }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = text
  return e
}
function button(cls: string, label: string, action: () => void) {
  const b = el('button', cls, label)
  b.type = 'button'
  b.onclick = action
  return b
}
function message(text = '') {
  notice.hidden = !text
  notice.textContent = text
}
function amount(bytes: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  const i = Math.min(units.length - 1, Math.max(0, Math.floor(Math.log10(bytes || 1) / 3)))
  return (bytes / 1000 ** i).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' ' + units[i]
}
function capacity(c: Capacity) {
  return amount(c.used) + ' / ' + amount(c.total)
}
function ordered() {
  const rank = (id: string) => {
    const index = prefs.order.indexOf(id)
    return index < 0 ? Infinity : index
  }
  return [...hosts].sort((a, b) => rank(a.id) - rank(b.id))
}

function graph(points: Point[], key: Metric, name: string) {
  const chart = el('div', 'graph')
  chart.title = labels[key] + ' · letzte 5 Minuten · 0–100 %'
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  line.setAttribute('viewBox', '0 0 64 20')
  line.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(line.namespaceURI, 'path')
  let d = '',
    previous = 0
  const start = Date.now() - 300000
  for (const p of points) {
    const v = key === 'disk' ? (p.drives.get(name) ?? null) : p.value[key]
    if (p.at < start || v === null) continue
    const x = 1 + ((p.at - start) / 300000) * 62
    d +=
      (p.at - previous > 12000 ? 'M' : 'L') +
      x.toFixed(2) +
      ' ' +
      (19 - 0.18 * v).toFixed(2) +
      'h0.3'
    previous = p.at
  }
  path.setAttribute('d', d)
  line.append(path)
  chart.append(line)
  return chart
}

function meter(key: Metric, name: string, n: number | null, points: Point[], c?: Capacity) {
  const box = el('div', 'meter ' + level(n, prefs.limits[key]))
  const track = el('div', 'track')
  const bar = el('div', 'bar')
  bar.style.width = (n ?? 0) + '%'
  track.append(bar)
  const caption = el('div', 'caption')
  const title = el('strong', 'clip', name)
  title.title = name
  const value = n === null ? '–' : n + ' %'
  caption.append(title, el('span', 'size', c ? capacity(c) : ''), el('b', '', value))
  box.append(caption, track)
  if (points.length) box.append(graph(points, key, name))
  box.title = name + ' · ' + value + (c ? ' · ' + amount(c.total - c.used) + ' frei' : '')
  return box
}

function processes(row: Row, s: Sample) {
  const section = el('section', 'tasks')
  const toggle = button('tasks-toggle', row.tab ? '▾  Top 5 Prozesse' : '▸  Top 5 Prozesse', () => {
    row.tab = row.tab ? undefined : 'cpu'
    render()
  })
  toggle.setAttribute('aria-expanded', String(!!row.tab))
  section.append(toggle)
  if (!row.tab) return section
  const tabs = el('div', 'tabs')
  for (const field of ['cpu', 'rss'] as const) {
    const tab = button('', field === 'cpu' ? 'CPU' : 'RAM', () => {
      row.tab = field
      render()
    })
    tab.setAttribute('aria-pressed', String(field === row.tab))
    tabs.append(tab)
  }
  section.append(tabs)
  const by = row.tab
  for (const task of [...s.processes].sort((a, b) => b[by] - a[by]).slice(0, 5)) {
    const line = el('div', 'task')
    const name = el('span', 'clip', task.name)
    name.title = task.name + ' · PID ' + task.pid
    line.append(
      name,
      el('span', 'pid', String(task.pid)),
      el(
        'strong',
        '',
        by === 'cpu'
          ? task.cpu.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' %'
          : amount(task.rss)
      )
    )
    section.append(line)
  }
  return section
}

function card(host: Host, row: Row) {
  const s = row.sample
  const expanded = !prefs.collapsed.includes(host.id)
  const isActive = active === host.id
  const root = el('article', isActive ? 'active' : '')
  const head = button('host', '', async () => {
    const collapsed = expanded
      ? [...prefs.collapsed, host.id]
      : prefs.collapsed.filter((x) => x !== host.id)
    await save({ ...prefs, collapsed })
  })
  head.setAttribute('aria-expanded', String(expanded))
  head.title = host.name
  const name = el('strong', 'clip', host.name)
  const dot = el('span', 'dot ' + (s ? 'online' : ''))
  dot.setAttribute('aria-label', s ? 'Online' : s === null ? 'Offline' : 'Lädt')
  head.append(dot, name)
  if (host.id === 'local') head.append(el('span', 'tag', 'Lokal'))
  if (isActive) head.append(el('span', 'tag current', 'Aktiv'))
  head.append(el('span', 'arrow', expanded ? '⌃' : '⌄'))
  root.append(head)
  if (!s) {
    const last = row.last ? ' · Zuletzt ' + new Date(row.last).toLocaleTimeString('de-DE') : ''
    root.append(
      el('p', '', s === null ? 'Offline oder Messung fehlgeschlagen' + last : 'Messung läuft …')
    )
    return root
  }
  if (s.note) root.append(el('p', '', s.note))
  if (!expanded) {
    root.append(el('p', 'summary', summary(s)))
    return root
  }
  const v = values(s)
  root.append(
    meter('cpu', 'CPU', s.cpu, row.points),
    meter('ram', 'RAM', v.ram, row.points, s.ram ?? undefined)
  )
  if (!s.disks.length) root.append(meter('disk', 'Disk', null, []))
  for (const d of s.disks) {
    root.append(meter('disk', diskLabel(d.name), percent(d), row.points, d))
  }
  if (s.processes.length) root.append(processes(row, s))
  return root
}

function render() {
  const focus = main.contains(document.activeElement)
    ? (document.activeElement as HTMLElement).dataset.key
    : undefined
  const visible = ordered().filter((h) => !prefs.hidden.includes(h.id))
  main.replaceChildren(
    ...visible.map((h) => {
      const node = card(h, rows.get(h.id)!)
      node.querySelectorAll('button').forEach((b, i) => (b.dataset.key = h.id + '-' + i))
      return node
    })
  )
  if (focus)
    Array.from(main.querySelectorAll('button'))
      .find((b) => b.dataset.key === focus)
      ?.focus({ preventScroll: true })
  if (!visible.length)
    main.append(
      el('p', 'empty', 'Alle Hosts ausgeblendet. In den Einstellungen wieder einblenden.')
    )
  const times = visible.map((h) => rows.get(h.id)?.sample?.at ?? 0)
  const at = Math.max(0, ...times)
  footer.textContent = at
    ? 'Stand ' + new Date(at).toLocaleTimeString('de-DE') + ' · Verlauf 5 Min.'
    : pending.size
      ? 'Aktualisiere …'
      : 'Keine aktuellen Messwerte'
  refresh.disabled = loading || pending.size > 0
}

async function save(next: Preferences) {
  if (saving || !validPreferences(next)) return false
  saving = true
  try {
    if (!(await orca.plugin.request('monitor.save', next))) throw Error()
    prefs = next
    message()
    render()
    return true
  } catch {
    message('Einstellungen konnten nicht gespeichert werden.')
    return false
  } finally {
    saving = false
  }
}
function edit(open: boolean) {
  form.hidden = !open
  settings.setAttribute('aria-expanded', String(open))
  if (!open) return
  const order = form.querySelector('#order')!
  order.replaceChildren()
  for (const h of ordered()) {
    const line = el('div', 'choice')
    const check = el('input')
    check.type = 'checkbox'
    check.value = h.id
    check.checked = !prefs.hidden.includes(h.id)
    const label = el('label')
    label.append(check, el('span', 'clip', h.name))
    const up = button('', '↑', () => {
      if (line.previousElementSibling) order.insertBefore(line, line.previousElementSibling)
    })
    const down = button('', '↓', () => {
      if (line.nextElementSibling) order.insertBefore(line.nextElementSibling, line)
    })
    up.setAttribute('aria-label', h.name + ' nach oben')
    down.setAttribute('aria-label', h.name + ' nach unten')
    line.append(label, up, down)
    order.append(line)
  }
  const grid = form.querySelector('.limits')!
  while (grid.children.length > 3) grid.lastChild!.remove()
  for (const key of metrics) {
    grid.append(el('span', '', labels[key]))
    prefs.limits[key].forEach((n, i) => {
      const input = el('input')
      input.type = 'number'
      input.min = '1'
      input.max = '100'
      input.required = true
      input.name = key + i
      input.value = String(n)
      input.setAttribute('aria-label', labels[key] + (i ? ' kritisch' : ' Warnung'))
      grid.append(input)
    })
  }
  form.querySelector<HTMLInputElement>('[name=notify]')!.checked = prefs.notify
}
settings.onclick = () => edit(form.hidden)
form.querySelector<HTMLButtonElement>('#cancel')!.onclick = () => edit(false)
form.onsubmit = async (e) => {
  e.preventDefault()
  const data = new FormData(form)
  const limits = defaults().limits
  for (const k of metrics) limits[k] = [Number(data.get(k + '0')), Number(data.get(k + '1'))]
  const all = Array.from(form.querySelectorAll<HTMLInputElement>('#order input'))
  const next = {
    ...prefs,
    limits,
    notify: data.has('notify'),
    order: all.map((x) => x.value),
    hidden: all.filter((x) => !x.checked).map((x) => x.value)
  }
  if (!validPreferences(next)) {
    message('Die Warnschwelle muss unter der kritischen Schwelle liegen.')
    return
  }
  if (await save(next)) {
    edit(false)
    void tick()
  }
}

function diskLabel(name: string) {
  return name === '/' ? 'Disk /' : name
}
async function measure(id: string) {
  if (pending.has(id)) return
  pending.add(id)
  const row = rows.get(id)!
  try {
    const sample = await orca.plugin.request('monitor.read', { id }, { timeoutMs: 8000 })
    row.sample = sample
    if (sample && sample.at !== row.last) {
      row.last = sample.at
      row.points = row.points.filter((p) => p.at > sample.at - 300000)
      row.points.push({
        at: sample.at,
        value: values(sample),
        drives: new Map(sample.disks.map((d) => [diskLabel(d.name), percent(d)]))
      })
    }
  } catch {
    row.sample = null
  } finally {
    pending.delete(id)
    render()
  }
}
async function tick() {
  if (loading || saving) return
  loading = true
  refresh.disabled = true
  try {
    const list = await orca.plugin.request('monitor.list', undefined, { timeoutMs: 4000 })
    if (!loaded) {
      prefs = list.prefs
      loaded = true
    }
    hosts = list.hosts
    active = list.active
    if (form.hidden) message(list.warning)
    for (const id of rows.keys()) if (!hosts.some((h) => h.id === id)) rows.delete(id)
    for (const h of hosts) {
      if (!rows.has(h.id)) rows.set(h.id, { points: [] })
      if (!prefs.hidden.includes(h.id)) void measure(h.id)
    }
  } catch {
    message('Host-Liste nicht erreichbar. Erneuter Versuch in 5 Sekunden.')
  } finally {
    loading = false
    if (loaded) render()
    else refresh.disabled = false
  }
}
refresh.onclick = () => void tick()
void tick()
setInterval(() => void tick(), 5000)
