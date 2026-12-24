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
    set(error, e instanceof Error ? e.message : 'Orca could not complete the request.')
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
  await run('Loading hosts', async () => {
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
  await run('Loading chats and projects', async () => {
    const [source, target] = await Promise.all([
      plugin.request('handoff.chats', { host: read(from) }, { timeoutMs: 90000 }),
      plugin.request('handoff.projects', { host: read(to) }, { timeoutMs: 90000 })
    ])
    const list = value(source),
      options = value(target)
    set(chats, list)
    set(projects, options)
    if (preferred && !list.some((c) => c.value === preferred))
      throw new Error('The saved chat is unavailable. Check the workspace.')
    if (preferredRepo && !options.some((p) => p.value === preferredRepo))
      throw new Error('The saved destination project is unavailable.')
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
  await run('Checking Git state', async () => {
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
  await run('Transferring', async () => {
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
  void run('Checking status', async () => {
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
  await run('Saving reminder', async () => {
    set(tasks, value(await plugin.request('handoff.remind', next, { timeoutMs: 90000 })))
    reset()
    set(browsing, true)
  })
}
async function prepare(next: Reminder) {
  if (![next.from, next.to].every((id) => read(hosts).some((h) => h.value === id))) {
    set(error, 'Host disconnected. Check the pairing and reload.')
    return
  }
  set(from, next.from)
  set(to, next.to)
  await load(next.chat, next.repo)
}
const statusLabels = {
  ready: 'Chat ready',
  working: 'Working',
  input: 'Needs input',
  queued: 'Queued',
  unavailable: 'Unreachable'
}

function Changes({ result }: { result: Comparison }) {
  const both = result.currentChanged && result.previousChanged
  return (
    <Callout
      tone={result.previousChanged ? 'warning' : 'neutral'}
      title={
        both
          ? 'Both workspaces changed'
          : result.previousChanged
            ? 'Previous source changed'
            : result.currentChanged
              ? 'Only the destination changed'
              : 'Both workspaces unchanged'
      }
    >
      <Text size="xs">
        {result.previous} · {result.previousChanged ? 'changed' : 'unchanged'}
      </Text>
      <Text size="xs">
        {result.current} · {result.currentChanged ? 'changed' : 'unchanged'}
      </Text>
      {result.previousChanged ? (
        <Text size="sm">Check the previous copy. Handoffs do not merge changes.</Text>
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
          {state ? statusLabels[state] : 'Checking status'}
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
          {task.reminder === 'notified' ? 'Already notified' : 'Reminder set'} → {task.destination}
        </Text>
      ) : null}
      <Row wrap gap="xs">
        <Button
          size="sm"
          variant="outline"
          icon="open-external"
          disabled={locked}
          onPress={() =>
            run('Opening window', async () => {
              value(await plugin.request('handoff.openTask', { id }))
            })
          }
        >
          Open
        </Button>
        <Button size="sm" tone="accent" disabled={locked} onPress={() => prepare(next)}>
          {returning ? 'Prepare return' : 'Prepare handoff'}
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
              run('Cancel reminder', async () => {
                set(tasks, value(await plugin.request('handoff.cancel', { id })))
              })
            }
          >
            Cancel reminder
          </Button>
        ) : (
          <Button
            icon="bell"
            variant="ghost"
            size="sm"
            disabled={locked}
            onPress={() => remind(next)}
          >
            Set return reminder
          </Button>
        )}
        {first ? null : (
          <IconButton
            label="Compare last two workspaces"
            variant="outline"
            size="sm"
            icon="branch"
            disabled={locked}
            onPress={() =>
              run('Comparing Git states', async () => {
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
              'History · ' +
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
                  Remove history and reminder? Your workspaces and chats will stay in place.
                </Text>
                <Row wrap>
                  <Button
                    size="sm"
                    tone="danger"
                    disabled={locked}
                    onPress={() =>
                      run('Removing entry', async () => {
                        set(tasks, value(await plugin.request('handoff.forget', { id })))
                        set(removing, '')
                      })
                    }
                  >
                    Remove
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={locked}
                    onPress={() => set(removing, '')}
                  >
                    Cancel
                  </Button>
                </Row>
              </Stack>
            ) : (
              <Button size="sm" variant="ghost" disabled={locked} onPress={() => set(removing, id)}>
                Remove from history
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
        <Heading>Tasks</Heading>
        <IconButton
          icon="refresh"
          label="Refresh status"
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
        New handoff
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
        <Heading>Connection</Heading>
        <IconButton
          label="Reload"
          icon="refresh"
          variant="ghost"
          onPress={reload}
          disabled={disabled}
        />
      </Row>
      {options.length < 2 ? (
        <EmptyState
          title="Connect a second host"
          icon="link"
          description="Pair your server in Orca and reload the list."
        />
      ) : (
        <Stack gap="sm">
          <Select
            label="Source"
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
            label="Destination"
            placeholder="Select host"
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
              Swap hosts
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
        title="No eligible chats"
        icon="agent"
        description="Use a native Codex chat in a Git project or a multi-repository workspace."
      />
    )
  if (!read(projects).length)
    return (
      <EmptyState
        title="No destination project"
        icon="folder"
        description="Open the Git project or the folder containing the same repositories on the destination host."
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
          label="Filter chats"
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
        placeholder={matches.length ? 'Select chat' : 'No matches'}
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
        label="Destination project"
        placeholder="Select project"
        value={read(repo) || undefined}
        options={read(projects)}
        disabled={disabled}
        onChange={(id) => set(repo, id)}
      />
      <Checkbox
        label="Include new files"
        checked={read(untracked)}
        disabled={disabled}
        description="Transfer untracked files too. Git-ignored files stay on the source host."
        onChange={(checked) => set(untracked, checked)}
      />
      <Button icon="next" tone="accent" disabled={disabled || !c || !read(repo)} onPress={preview}>
        Review handoff
      </Button>
      <Button
        icon="bell"
        variant="outline"
        disabled={disabled || !c || !read(repo)}
        onPress={() =>
          remind({ from: read(from), to: read(to), chat: read(chat), repo: read(repo) })
        }
      >
        Set handoff reminder
      </Button>
      <Text size="xs" muted>
        You’ll be notified when the chat is ready. Choose files and a follow-up task during review.
      </Text>
    </Stack>
  )
}

function Confirm({ review }: { review: Review }) {
  const locked = !!read(busy)
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>Review handoff</Heading>
        <Badge tone="accent">Codex</Badge>
      </Row>
      <Box background="muted" radius="md" padding="md" gap="xs">
        <Text weight="semibold">{review.chat}</Text>
        <Text size="xs" muted>
          From {review.from}
        </Text>
        <Text size="sm">{review.source}</Text>
        <Text size="xs" muted>
          To {review.to}
        </Text>
        <Text size="sm">{review.destination}</Text>
        <Separator />
        <Text size="xs" muted>
          New workspace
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
            {r.staged} staged · {r.unstaged} unstaged · {r.untracked} new{' '}
            {read(untracked) ? 'included' : 'excluded'}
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
        <Callout title="Check both workspaces" tone="warning" icon="warning">
          <Text>{review.warning}</Text>
        </Callout>
      ) : null}
      {review.duplicate ? (
        <Text>This session already exists at the destination. The copy gets its own Codex ID.</Text>
      ) : null}
      <Callout tone="warning" icon="warning" title="Use trusted hosts only">
        <Text>
          The transcript and files may contain sensitive data. Continue in the new workspace after
          the transfer. The source stays in place.
        </Text>
      </Callout>
      <Textarea
        label="Next task (optional)"
        rows={3}
        value={read(prompt)}
        maxLength={8000}
        disabled={locked}
        placeholder="Leave blank to open the chat without sending a task"
        onChange={(text) => set(prompt, text)}
      />
      <Text muted size="xs">
        Codex uses the account and permissions on the destination host for this task.
      </Text>
      <Button
        tone="accent"
        disabled={locked}
        icon={read(prompt).trim() ? 'play' : 'upload'}
        onPress={() => start(review.ticket)}
      >
        {read(prompt).trim() ? 'Transfer and start' : 'Transfer now'}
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
        Back
      </Button>
    </Stack>
  )
}
function Success({ done }: { done: Receipt }) {
  const saved = read(tasks).find((t) => t.next.from === done.hostId && t.next.chat === done.session)
  return (
    <Stack gap="md">
      <Callout title="Workspace transferred" icon="check" tone="success">
        <Text>
          {done.host} · {done.name}
        </Text>
      </Callout>
      {done.historyError ? (
        <Callout tone="warning" title="History not saved">
          <Text>The transfer succeeded. Make a note of the destination workspace.</Text>
        </Callout>
      ) : null}
      <Text>
        {done.repositories} {done.repositories === 1 ? 'repo' : 'repos'} ·{' '}
        {Math.ceil(done.bytes / 1024)} KiB
      </Text>
      <Text>
        {done.sent ? 'Codex received the next task.' : 'The chat is ready for your next message.'}
      </Text>
      <Text muted size="sm">
        Open the new workspace on {done.host}. The source is still available.
      </Text>
      <Button
        icon="open-external"
        tone="accent"
        disabled={!!read(busy)}
        onPress={() =>
          run('Opening window', async () => {
            value(await plugin.request('handoff.open', { session: done.session }))
          })
        }
      >
        Open in new window
      </Button>
      {saved || read(to) ? (
        <Button
          disabled={!!read(busy)}
          variant="outline"
          onPress={() => (saved ? prepare(saved.next) : swap(done.session))}
        >
          Prepare return
        </Button>
      ) : null}
      {saved && saved.reminder === 'off' ? (
        <Button
          icon="bell"
          variant="ghost"
          disabled={!!read(busy)}
          onPress={() => remind(saved.next)}
        >
          Set return reminder
        </Button>
      ) : null}
      <Button disabled={!!read(busy)} variant="ghost" onPress={showHistory}>
        View history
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
        <Callout title="Review required" tone="danger" icon="error">
          <Text>{read(error)}</Text>
        </Callout>
      ) : null}
      {read(ticket) ? (
        <Stack gap="sm">
          <Heading>Handoff</Heading>
          <Progress label={step?.message || 'Connecting'} value={step?.value} />
          {read(error) ? (
            <Button onPress={() => run('Checking status', () => follow(read(ticket)))}>
              Check status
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
              View history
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
