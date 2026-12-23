import { createHash, randomUUID } from 'node:crypto'
import { posix } from 'node:path'
import type { Runtime } from '@skowrons/orca-runtime-client'
import { arg, sha, Stage } from './channel.ts'
import type { ChatState } from './protocol.ts'

export type Session = {
  agent: string
  sessionId: string
  filePath: string
  title?: string
  updatedAt?: number
  structuredSession?: { sessionId: string; workspaceId: string }
}
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const rollout = /^rollout-(\d{4})-(\d{2})-(\d{2})T\d{2}-\d{2}-\d{2}-([a-f0-9-]+)\.jsonl$/i
export function rolloutInfo(s: Session) {
  const name = posix.basename(s.filePath)
  const match = rollout.exec(name)
  if (
    !match ||
    !uuid.test(s.sessionId) ||
    match[4] !== s.sessionId ||
    !s.filePath.startsWith('/') ||
    posix.normalize(s.filePath) !== s.filePath ||
    !/\/(?:sessions\/\d{4}\/\d{2}\/\d{2}|archived_sessions)\/[^/]+$/.test(s.filePath)
  )
    throw new Error('Dieser Codex-Chat hat keine eigenständige lokale JSONL-Datei.')
  return { date: match.slice(1, 4).join('/'), name }
}

export async function sessions(r: Runtime) {
  const { sessions } = await r.call<{ sessions: Session[] }>('aiVault.listSessions', {
    unlimited: true,
    force: true
  })
  // Discard previews and other account metadata before retaining a plan.
  return sessions
    .filter((s) => s.agent === 'codex')
    .map(({ agent, sessionId, filePath, title, updatedAt, structuredSession }) => ({
      agent,
      sessionId,
      filePath,
      title,
      updatedAt,
      structuredSession
    }))
}

type Page = {
  liveCursor: { epoch: string; sequence: number }
  working: boolean
  actionablePromptIds?: string[]
  queuedMessages?: unknown[]
  latestTurn?: { status?: string }
  backgroundTasks?: { status?: string }[]
}
export function chatState(page: Page): ChatState {
  if (page.actionablePromptIds?.length) return 'input'
  if (page.queuedMessages?.length) return 'queued'
  if (page.backgroundTasks && !Array.isArray(page.backgroundTasks)) return 'unavailable'
  if (page.working || page.backgroundTasks?.some((t) => t.status === 'running')) return 'working'
  return page.working === false && page.liveCursor?.epoch ? 'ready' : 'unavailable'
}
export function idleCursor(page: Page) {
  if (chatState(page) !== 'ready')
    throw new Error(
      'Bitte zuerst die laufende Codex-Aufgabe beenden und offene Rückfragen oder Warteschlangen klären.'
    )
  return page.liveCursor.epoch + '-' + page.liveCursor.sequence
}
export async function chatPage(r: Runtime, sessionId: string) {
  const res = await r.call<{ ok: boolean; page: Page }>('agentSession.history', {
    sessionId,
    direction: 'tail',
    limit: 4
  })
  if (!res.ok) throw new Error('Der Quellchat ist nicht mehr verfügbar.')
  return res.page
}
export async function stopped(r: Runtime, sessionId: string) {
  return idleCursor(await chatPage(r, sessionId))
}

export async function stageLog(stage: Stage, s: Session) {
  rolloutInfo(s)
  const digest = await stage.run(`
error='Codex-Verlauf fehlt, ist ein Link oder ist größer als 64 MiB'
src=${arg(s.filePath)}
test -f "$src"
test ! -L "$src"
test "$(wc -c < "$src")" -le 67108864
cat "$src" > "$stage/chat"
digest "$stage/chat"`)
  const raw = await stage.read('chat', 64 * 1024 * 1024)
  if (sha(raw) !== digest) throw new Error('Prüfsumme der Codex-Datei stimmt nicht überein.')
  return raw
}

function parseRecord(line: string) {
  try {
    const r = JSON.parse(line)
    if (typeof r?.type === 'string' && typeof r.payload === 'object' && r.payload) return r
  } catch {
    /* Never surface private JSON snippets to the plugin log. */
  }
  throw new Error('Der Codex-Verlauf ist beschädigt oder unvollständig.')
}

// Returning to an existing thread must not replace its file or its Orca journal.
// Change only identity fields. User text, tool outputs, instructions and ordinals stay intact.
export function prepareLog(raw: Buffer, previous: string, next: string) {
  if (!uuid.test(previous) || !uuid.test(next)) throw new Error('Ungültige Codex-ID.')
  const text = new TextDecoder('utf-8', { fatal: true }).decode(raw)
  if (!text.endsWith('\n')) throw new Error('Codex schreibt noch in seine Verlaufsdatei.')
  const lines = text.slice(0, -1).split('\n')
  for (let i = 0; i < lines.length; i++) {
    const record = parseRecord(lines[i])
    const meta = record.type === 'session_meta'
    if (i === 0 && !meta) throw new Error('Sitzungskopf fehlt.')
    if (meta) {
      if (record.payload.id !== previous) throw new Error('Sitzungs-ID passt nicht zur Datei.')
      if (record.payload.history_base || record.payload.attached_thread)
        throw new Error(
          'Dieser Chat verweist auf eine übergeordnete Sitzung. Übergabe gestoppt, damit keine Nachrichten fehlen.'
        )
    }
    if (previous === next) continue
    let changed = false
    for (const key of meta ? ['id', 'session_id', 'thread_id'] : ['thread_id', 'session_id']) {
      if (record.payload[key] === previous) {
        record.payload[key] = next
        changed = true
      }
    }
    if (changed) lines[i] = JSON.stringify(record)
  }
  return previous === next ? raw : Buffer.from(lines.join('\n') + '\n')
}

export async function installLog(stage: Stage, session: Session, id: string, bytes: Buffer) {
  const { date, name } = rolloutInfo(session)
  if (!uuid.test(id)) throw new Error('Ungültige Ziel-ID.')
  await stage.put('incoming', bytes)
  // Hard-link a private temporary file on the same volume. Concurrent imports can
  // never clobber an existing rollout. No account data is read or written here.
  await stage.run(`
error='Die Codex-Datei im Ziel ist unvollständig'
test "$(digest "$stage/incoming")" = ${sha(bytes)}
home="\${CODEX_HOME:-$HOME/.codex}"
error='Codex-Zielprofil oder Sitzung bereits belegt'
test -n "$home"
for f in "$home"/sessions/*/*/*/*-${id}.jsonl* "$home"/archived_sessions/*-${id}.jsonl*; do
  if test -e "$f"; then exit 1; fi
done
dest="$home/sessions/${date}"
mkdir -p "$dest"
temp=$(mktemp "$dest/.handoff.XXXXXXXX")
if ! cat "$stage/incoming" > "$temp" || ! ln "$temp" "$dest/${name.replace(session.sessionId, id)}"; then
  rm -f "$temp"
  exit 1
fi
rm -f "$temp"
`)
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  return (
    '{' +
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
      .join(',') +
    '}'
  )
}
export async function createChat(
  runtime: Runtime,
  workspaceId: string,
  providerId: string | undefined,
  prompt: string
) {
  const sessionId = randomUUID()
  const method = 'agentSession.create'
  const fields = {
    worktree: 'id:' + workspaceId,
    agent: 'codex',
    ...(providerId ? { resumeFrom: { providerSessionId: providerId } } : {}),
    ...(prompt.trim()
      ? {
          firstMessage: {
            clientMessageId: randomUUID(),
            body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: prompt }] }
          }
        }
      : {})
  }
  const envelope = {
    sessionId,
    expectedRuntimeFence: null,
    clientOperationId: Date.now() + '-' + randomUUID().replaceAll('-', ''),
    payloadFingerprint: createHash('sha256')
      .update(canonical({ method, sessionId, fields }))
      .digest('hex')
  }
  const reply = await runtime.call<{
    ok: boolean
    value?: { sessionId: string }
    refusal?: { details?: { reason?: string } }
  }>(method, { envelope, ...fields })
  if (!reply.ok || reply.value?.sessionId !== sessionId) {
    const reason = reply.refusal?.details?.reason
    throw new Error(
      'Orca hat den Zielchat nicht bestätigt. Bitte Codex-Profil und Workspace prüfen.' +
        (reason && /^\w+$/.test(reason) ? ' (' + reason + ')' : '')
    )
  }
  return sessionId
}
