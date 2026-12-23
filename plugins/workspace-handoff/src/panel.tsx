import {
  atom,
  Collapsible,
  type PanelContext,
  read,
  set,
  plugin,
  Stack,
  Row,
  Text,
  Heading,
  Badge,
  Button,
  IconButton,
  Select,
  Checkbox,
  Textarea,
  Progress,
  Separator,
  Spinner,
  Callout,
  EmptyState,
  Box,
  Input,
  RelativeTime
} from 'orca'
import type {
  HistoryItem,
  Comparison,
  Reminder,
  Chat,
  Option,
  Receipt,
  Result,
  Review,
  Progress as Step,
  Job
} from './protocol'

const tasks = atom<HistoryItem[]>([])
const browsing = atom(true)
const removing = atom('')
const comparison = atom<{ id: string; result: Comparison } | null>(null)
const hosts = atom<Option[]>([])
const from = atom('local'),
  to = atom('')
const chats = atom<Chat[]>([]),
  projects = atom<Option[]>([])
const query = atom(''),
  chat = atom(''),
  repo = atom('')
const untracked = atom(false),
  prompt = atom('')
const plan = atom<Review | null>(null),
  progress = atom<Step | null>(null),
  receipt = atom<Receipt | null>(null)
const busy = atom(''),
  error = atom(''),
  loaded = atom(false)
const ticket = atom('active-job', '', { persist: 'plugin' })

function value<T>(res: Result<T>) {
  if (!res.ok) throw new Error(res.error)
  return res.value
}
async function run(label: string, work: () => Promise<void>) {
  set(error, '')
  set(busy, label)
  try {
    await work()
  } catch (e) {
    set(error, e instanceof Error ? e.message : 'Orca konnte die Anfrage nicht ausführen.')
  } finally {
    set(busy, '')
  }
}
function reset() {
  set(removing, '')
  set(comparison, null)
  set(loaded, false)
  set(chats, [])
  set(projects, [])
  set(query, '')
  set(chat, '')
  set(repo, '')
  set(plan, null)
  set(receipt, null)
  set(progress, null)
  set(prompt, '')
  set(untracked, false)
  set(error, '')
}
async function reload() {
  reset()
  await run('Hosts laden', async () => {
    set(tasks, value(await plugin.request('handoff.history')))
    const available = value(await plugin.request('handoff.hosts'))
    set(hosts, available)
    if (!available.some((h) => h.value === read(from))) set(from, 'local')
    if (!available.some((h) => h.value === read(to)) || read(to) === read(from)) set(to, '')
  })
  if (read(to) && !read(browsing) && !read(error)) await load()
}

async function load(preferred?: string, preferredRepo?: string) {
  reset()
  set(browsing, false)
  if (!read(to) || !read(from)) return
  await run('Chats und Projekte laden', async () => {
    const [source, target] = await Promise.all([
      plugin.request('handoff.chats', { host: read(from) }, { timeoutMs: 90000 }),
      plugin.request('handoff.projects', { host: read(to) }, { timeoutMs: 90000 })
    ])
    const list = value(source),
      options = value(target)
    set(chats, list)
    set(projects, options)
    if (preferred && !list.some((c) => c.value === preferred))
      throw new Error('Der gespeicherte Chat ist nicht verfügbar. Bitte den Workspace prüfen.')
    if (preferredRepo && !options.some((p) => p.value === preferredRepo))
      throw new Error('Das gespeicherte Zielprojekt ist nicht verfügbar.')
    if (preferred) set(chat, preferred)
    else if (list.length === 1) set(chat, list[0].value)
    if (preferredRepo) set(repo, preferredRepo)
    else if (options.length === 1) set(repo, options[0].value)
    set(loaded, true)
  })
}
async function swap(preferred?: string) {
  const next = read(to)
  set(to, read(from))
  set(from, next)
  await load(preferred)
}
async function preview() {
  await run('Git-Stand prüfen', async () => {
    const review = value(
      await plugin.request(
        'handoff.review',
        {
          from: read(from),
          to: read(to),
          chat: read(chat),
          repo: read(repo),
          untracked: read(untracked)
        },
        { timeoutMs: 120000 }
      )
    )
    set(plan, review)
  })
}

async function follow(id: string, initial?: Job) {
  let job = initial
  while (!job || job.state === 'running') {
    if (job) set(progress, job.progress)
    const result = await plugin.request('handoff.status', { ticket: id })
    if (!result.ok) set(ticket, '')
    job = value(result)
  }
  set(progress, null)
  set(ticket, '')
  set(plan, null)
  set(prompt, '')
  set(receipt, value(job.result))
}
async function start(id: string) {
  if (read(busy)) return
  await run('Übertragung läuft', async () => {
    set(ticket, id)
    const response = await plugin.request('handoff.start', { ticket: id, prompt: read(prompt) })
    if (!response.ok) {
      set(ticket, '')
      set(plan, null)
    }
    await follow(id, value(response))
  })
}
export function setup(ctx: PanelContext) {
  ctx.subscriptions.push(plugin.on('handoff.changed', (items) => set(tasks, items)))
  if (!read(ticket)) {
    void reload()
    return
  }
  void run('Status abrufen', async () => {
    set(tasks, value(await plugin.request('handoff.history')))
    set(hosts, value(await plugin.request('handoff.hosts')))
    await follow(read(ticket))
  })
}

async function showHistory() {
  set(browsing, true)
  await reload()
}
async function remind(next: Reminder) {
  await run('Vormerkung speichern', async () => {
    set(tasks, value(await plugin.request('handoff.remind', next, { timeoutMs: 90000 })))
    reset()
    set(browsing, true)
  })
}
async function prepare(next: Reminder) {
  if (![next.from, next.to].every((id) => read(hosts).some((h) => h.value === id))) {
    set(error, 'Host nicht verbunden. Kopplung prüfen und neu laden.')
    return
  }
  set(from, next.from)
  set(to, next.to)
  await load(next.chat, next.repo)
}
const statusLabels = {
  ready: 'Chat frei',
  working: 'Arbeitet',
  input: 'Braucht Eingabe',
  queued: 'Warteschlange',
  unavailable: 'Nicht erreichbar'
}

function Changes({ result }: { result: Comparison }) {
  const both = result.currentChanged && result.previousChanged
  return (
    <Callout
      tone={result.previousChanged ? 'warning' : 'neutral'}
      title={
        both
          ? 'Beide Arbeitsstände geändert'
          : result.previousChanged
            ? 'Frühere Quelle geändert'
            : result.currentChanged
              ? 'Nur das Ziel geändert'
              : 'Beide Stände unverändert'
      }
    >
      <Text size="xs">
        {result.previous} · {result.previousChanged ? 'geändert' : 'unverändert'}
      </Text>
      <Text size="xs">
        {result.current} · {result.currentChanged ? 'geändert' : 'unverändert'}
      </Text>
      {result.previousChanged ? (
        <Text size="sm">
          Prüfe die frühere Kopie. Die Übergabe führt Änderungen nicht zusammen.
        </Text>
      ) : null}
    </Callout>
  )
}

function TaskCard({ task }: { task: HistoryItem }) {
  const locked = !!read(busy)
  const { id, state, route, next } = task
  const compared = read(comparison)
  const watched = task.reminder !== 'off'
  const first = route.length === 1
  const returning = !first && route[route.length - 2].host === task.destination
  const last = route[route.length - 1]
  return (
    <Box border radius="md" padding="md" gap="sm">
      <Row justify="between" wrap>
        <Text weight="semibold" truncate>
          {task.project}
        </Text>
        <Badge
          tone={
            state === 'input'
              ? 'warning'
              : state === 'working'
                ? 'accent'
                : state === 'ready'
                  ? 'success'
                  : 'neutral'
          }
        >
          {state ? statusLabels[state] : 'Status abrufen'}
        </Badge>
      </Row>
      <Text size="sm">{task.title}</Text>
      <Row justify="between" wrap>
        <Text size="sm" weight="medium" truncate>
          {task.host} · {task.workspace}
        </Text>
        <RelativeTime at={last.at} muted />
      </Row>
      {watched ? (
        <Text size="xs" tone="accent">
          {task.reminder === 'notified' ? 'Bereits gemeldet' : 'Vorgemerkt'} → {task.destination}
        </Text>
      ) : null}
      <Row wrap gap="xs">
        <Button
          size="sm"
          variant="outline"
          icon="open-external"
          disabled={locked}
          onPress={() =>
            run('Fenster öffnen', async () => {
              value(await plugin.request('handoff.openTask', { id }))
            })
          }
        >
          Öffnen
        </Button>
        <Button size="sm" tone="accent" disabled={locked} onPress={() => prepare(next)}>
          {returning ? 'Rückweg vorbereiten' : 'Übergabe vorbereiten'}
        </Button>
      </Row>
      {compared?.id === id ? <Changes result={compared.result} /> : null}
      <Row justify="between" wrap gap="xs">
        {watched ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={locked}
            onPress={() =>
              run('Vormerkung aufheben', async () => {
                set(tasks, value(await plugin.request('handoff.cancel', { id })))
              })
            }
          >
            Vormerkung aufheben
          </Button>
        ) : (
          <Button
            icon="bell"
            variant="ghost"
            size="sm"
            disabled={locked}
            onPress={() => remind(next)}
          >
            Rückgabe vormerken
          </Button>
        )}
        {first ? null : (
          <IconButton
            label="Letzte zwei Stände vergleichen"
            variant="outline"
            size="sm"
            icon="branch"
            disabled={locked}
            onPress={() =>
              run('Git-Stände vergleichen', async () => {
                set(comparison, null)
                const result = value(
                  await plugin.request('handoff.compare', { id }, { timeoutMs: 120000 })
                )
                set(comparison, { id, result })
              })
            }
          />
        )}
      </Row>
      {!first ? (
        <Stack gap="sm">
          <Collapsible
            title={
              'Verlauf · ' +
              route
                .slice(-2)
                .map((p) => p.host)
                .join(' → ')
            }
          >
            <Stack gap="xs">
              {route.map((p, i) => (
                <Row key={String(i)} wrap justify="between">
                  <Text size="xs">
                    {p.host} · {p.workspace}
                  </Text>
                  <RelativeTime at={p.at} muted />
                </Row>
              ))}
            </Stack>
            {read(removing) === id ? (
              <Stack gap="xs">
                <Text size="xs">
                  Verlauf und Vormerkung entfernen? Workspaces und Chats bleiben erhalten.
                </Text>
                <Row wrap>
                  <Button
                    size="sm"
                    tone="danger"
                    disabled={locked}
                    onPress={() =>
                      run('Eintrag entfernen', async () => {
                        set(tasks, value(await plugin.request('handoff.forget', { id })))
                        set(removing, '')
                      })
                    }
                  >
                    Entfernen
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={locked}
                    onPress={() => set(removing, '')}
                  >
                    Abbrechen
                  </Button>
                </Row>
              </Stack>
            ) : (
              <Button size="sm" variant="ghost" disabled={locked} onPress={() => set(removing, id)}>
                Aus Verlauf entfernen
              </Button>
            )}
          </Collapsible>
        </Stack>
      ) : null}
    </Box>
  )
}
function History() {
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>Aufgaben</Heading>
        <IconButton
          icon="refresh"
          label="Status aktualisieren"
          disabled={!!read(busy)}
          onPress={showHistory}
        />
      </Row>
      <Button
        icon="add"
        tone="accent"
        disabled={!!read(busy)}
        onPress={() => {
          reset()
          set(to, '')
          set(from, 'local')
          set(browsing, false)
        }}
      >
        Neue Übergabe
      </Button>
      {read(tasks).map((t) => (
        <TaskCard key={t.id} task={t} />
      ))}
    </Stack>
  )
}
function Route() {
  const disabled = !!read(busy)
  const options = read(hosts)
  return (
    <Stack gap="sm">
      <Row justify="between">
        <Heading>Verbindung</Heading>
        <IconButton
          label="Neu laden"
          icon="refresh"
          variant="ghost"
          onPress={reload}
          disabled={disabled}
        />
      </Row>
      {options.length < 2 ? (
        <EmptyState
          title="Zweiten Host verbinden"
          icon="link"
          description="Kopple deinen Server in Orca und lade die Liste neu."
        />
      ) : (
        <Stack gap="sm">
          <Select
            label="Quelle"
            value={read(from)}
            options={options}
            disabled={disabled}
            onChange={async (id) => {
              if (id === read(to)) set(to, read(from))
              set(from, id)
              await load()
            }}
          />
          <Select
            label="Ziel"
            placeholder="Host wählen"
            value={read(to) || undefined}
            options={options.filter((h) => h.value !== read(from))}
            disabled={disabled}
            onChange={async (id) => {
              set(to, id)
              await load()
            }}
          />
          {read(to) ? (
            <Button size="sm" variant="ghost" disabled={disabled} onPress={() => swap()}>
              Richtung umkehren
            </Button>
          ) : null}
        </Stack>
      )}
    </Stack>
  )
}
function Picker() {
  const disabled = !!read(busy)
  const all = read(chats)
  const matches = all.filter((c) =>
    [c.label, c.workspace, c.project].join(' ').toLowerCase().includes(read(query).toLowerCase())
  )
  const c = all.find((c) => c.value === read(chat))
  if (!all.length)
    return (
      <EmptyState
        title="Keine übertragbaren Chats"
        icon="agent"
        description="Nutze einen nativen Codex-Chat in einem Git-Projekt oder Multi-Repo-Workspace."
      />
    )
  if (!read(projects).length)
    return (
      <EmptyState
        title="Zielprojekt fehlt"
        icon="folder"
        description="Öffne das Git-Projekt oder den Ordner mit denselben Repos einmal auf dem Zielhost."
      />
    )
  return (
    <Stack gap="md">
      <Separator />
      <Row justify="between">
        <Heading>Workspace</Heading>
        <Badge>Codex</Badge>
      </Row>
      {all.length > 8 ? (
        <Input
          label="Chats filtern"
          type="search"
          value={read(query)}
          disabled={disabled}
          onChange={(q) => {
            set(query, q)
            set(chat, '')
          }}
        />
      ) : null}
      <Select
        label="Chat"
        placeholder={matches.length ? 'Chat auswählen' : 'Keine Treffer'}
        disabled={disabled || !matches.length}
        value={read(chat) || undefined}
        options={matches
          .slice(0, 400)
          .map((x) => ({ value: x.value, label: x.workspace + ' · ' + x.label }))}
        onChange={(id) => set(chat, id)}
      />
      {c ? (
        <Stack gap="xs">
          <Row justify="between">
            <Text weight="medium" truncate>
              {c.project}
            </Text>
            {c.updated ? <RelativeTime at={c.updated} muted /> : null}
          </Row>
          <Row wrap gap="xs">
            {c.repos.map((r) => (
              <Badge key={r}>{r}</Badge>
            ))}
          </Row>
        </Stack>
      ) : null}
      <Select
        label="Zielprojekt"
        placeholder="Projekt auswählen"
        value={read(repo) || undefined}
        options={read(projects)}
        disabled={disabled}
        onChange={(id) => set(repo, id)}
      />
      <Checkbox
        label="Neue Dateien mitnehmen"
        checked={read(untracked)}
        disabled={disabled}
        description="Auch unversionierte Dateien übertragen. Git-ignorierte Dateien bleiben hier."
        onChange={(checked) => set(untracked, checked)}
      />
      <Button icon="next" tone="accent" disabled={disabled || !c || !read(repo)} onPress={preview}>
        Übergabe prüfen
      </Button>
      <Button
        icon="bell"
        variant="outline"
        disabled={disabled || !c || !read(repo)}
        onPress={() =>
          remind({ from: read(from), to: read(to), chat: read(chat), repo: read(repo) })
        }
      >
        Übergabe vormerken
      </Button>
      <Text size="xs" muted>
        Du wirst benachrichtigt, sobald der Chat frei ist. Dateien und Folgeauftrag wählst du bei
        der Prüfung.
      </Text>
    </Stack>
  )
}

function Confirm({ review }: { review: Review }) {
  const locked = !!read(busy)
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>Übergabe prüfen</Heading>
        <Badge tone="accent">Codex</Badge>
      </Row>
      <Box background="muted" radius="md" padding="md" gap="xs">
        <Text weight="semibold">{review.chat}</Text>
        <Text size="xs" muted>
          Von {review.from}
        </Text>
        <Text size="sm">{review.source}</Text>
        <Text size="xs" muted>
          Nach {review.to}
        </Text>
        <Text size="sm">{review.destination}</Text>
        <Separator />
        <Text size="xs" muted>
          Neuer Workspace
        </Text>
        <Text weight="medium">{review.name}</Text>
      </Box>
      {review.repos.map((r) => (
        <Stack key={r.name} gap="xs">
          <Row justify="between">
            <Text weight="medium">{r.name}</Text>
            <Badge>{r.head.slice(0, 8)}</Badge>
          </Row>
          <Text muted size="xs">
            {r.staged} im Index · {r.unstaged} geändert · {r.untracked} neu{' '}
            {read(untracked) ? 'inklusive' : 'ausgelassen'}
          </Text>
          {r.files.length ? (
            <Text size="xs" tone={read(untracked) ? 'warning' : 'neutral'}>
              {r.files.join(' · ')}
              {r.untracked > r.files.length ? ' … +' + (r.untracked - r.files.length) : ''}
            </Text>
          ) : null}
        </Stack>
      ))}
      {review.warning ? (
        <Callout title="Arbeitsstände prüfen" tone="warning" icon="warning">
          <Text>{review.warning}</Text>
        </Callout>
      ) : null}
      {review.duplicate ? (
        <Text>Diese Sitzung existiert am Ziel. Die Kopie erhält eine eigene Codex-ID.</Text>
      ) : null}
      <Callout tone="warning" icon="warning" title="Nur an vertrauenswürdige Hosts">
        <Text>
          Der Verlauf und die Dateien können vertrauliche Daten enthalten. Arbeite danach im neuen
          Workspace weiter. Die Quelle bleibt erhalten.
        </Text>
      </Callout>
      <Textarea
        label="Nächste Aufgabe (optional)"
        rows={3}
        value={read(prompt)}
        maxLength={8000}
        disabled={locked}
        placeholder="Leer lassen, um nur den Chat zu öffnen"
        onChange={(text) => set(prompt, text)}
      />
      <Text muted size="xs">
        Bei einem Auftrag gelten die Codex-Rechte und das Konto des Zielhosts.
      </Text>
      <Button
        tone="accent"
        disabled={locked}
        icon={read(prompt).trim() ? 'play' : 'upload'}
        onPress={() => start(review.ticket)}
      >
        {read(prompt).trim() ? 'Übergeben und starten' : 'Jetzt übertragen'}
      </Button>
      <Button
        variant="ghost"
        disabled={locked}
        onPress={() => {
          set(plan, null)
          set(prompt, '')
          set(error, '')
        }}
      >
        Zurück
      </Button>
    </Stack>
  )
}
function Success({ done }: { done: Receipt }) {
  const saved = read(tasks).find((t) => t.next.from === done.hostId && t.next.chat === done.session)
  return (
    <Stack gap="md">
      <Callout title="Workspace übergeben" icon="check" tone="success">
        <Text>
          {done.host} · {done.name}
        </Text>
      </Callout>
      {done.historyError ? (
        <Callout tone="warning" title="Verlauf nicht gespeichert">
          <Text>Die Übertragung war erfolgreich. Merke dir den Ziel-Workspace.</Text>
        </Callout>
      ) : null}
      <Text>
        {done.repositories} Repos · {Math.ceil(done.bytes / 1024)} KiB
      </Text>
      <Text>
        {done.sent
          ? 'Der nächste Auftrag wurde an Codex übergeben.'
          : 'Der Chat ist bereit für deine nächste Nachricht.'}
      </Text>
      <Text muted size="sm">
        Öffne den neuen Workspace unter {done.host}. Die Quelle ist weiterhin vorhanden.
      </Text>
      <Button
        icon="open-external"
        tone="accent"
        disabled={!!read(busy)}
        onPress={() =>
          run('Fenster öffnen', async () => {
            value(await plugin.request('handoff.open', { session: done.session }))
          })
        }
      >
        Im neuen Fenster öffnen
      </Button>
      {saved || read(to) ? (
        <Button
          disabled={!!read(busy)}
          variant="outline"
          onPress={() => (saved ? prepare(saved.next) : swap(done.session))}
        >
          Rückweg vorbereiten
        </Button>
      ) : null}
      {saved && saved.reminder === 'off' ? (
        <Button
          icon="bell"
          variant="ghost"
          disabled={!!read(busy)}
          onPress={() => remind(saved.next)}
        >
          Rückgabe vormerken
        </Button>
      ) : null}
      <Button disabled={!!read(busy)} variant="ghost" onPress={showHistory}>
        Zum Verlauf
      </Button>
    </Stack>
  )
}
export default function Panel() {
  const p = read(plan),
    done = read(receipt),
    step = read(progress)
  return (
    <Stack gap="md">
      {read(error) ? (
        <Callout title="Bitte prüfen" tone="danger" icon="error">
          <Text>{read(error)}</Text>
        </Callout>
      ) : null}
      {read(ticket) ? (
        <Stack gap="sm">
          <Heading>Übergabe</Heading>
          <Progress label={step?.message || 'Verbindung herstellen'} value={step?.value} />
          {read(error) ? (
            <Button onPress={() => run('Status abrufen', () => follow(read(ticket)))}>
              Status abrufen
            </Button>
          ) : null}
        </Stack>
      ) : done ? (
        <Success done={done} />
      ) : p ? (
        <Confirm review={p} />
      ) : read(browsing) && read(tasks).length ? (
        <History />
      ) : (
        <Stack gap="sm">
          {read(tasks).length ? (
            <Button icon="layers" variant="ghost" disabled={!!read(busy)} onPress={showHistory}>
              Zum Verlauf
            </Button>
          ) : null}
          <Route />
          {read(loaded) ? <Picker /> : null}
        </Stack>
      )}
      {read(busy) && !read(ticket) ? <Spinner label={read(busy)} /> : null}
    </Stack>
  )
}
