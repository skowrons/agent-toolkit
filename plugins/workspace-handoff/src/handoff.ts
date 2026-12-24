import { randomUUID } from 'node:crypto'
import type { Fleet, Runtime } from '@skowrons/orca-runtime-client'
import { catalog, sources, layout, type Workspace } from './catalog.ts'
import { Stage, usingStages } from './channel.ts'
import { createChat, installLog, prepareLog, sessions, stageLog, stopped } from './codex.ts'
import {
  assertUnchanged,
  changedNames,
  normalizeMembers,
  sameLayout,
  snapshot,
  syncGit
} from './git.ts'
import type { Progress, Receipt, Review, Selection } from './protocol.ts'

async function checkHost(runtime: Runtime) {
  const status = await runtime.call<{ capabilities?: string[]; runtimeId?: string }>(
    'status.get',
    {}
  )
  if (
    !status.runtimeId ||
    ![
      'agent-session.structured.v1',
      'agent-session.structured.resume-history.v1',
      'agentSession.create.message.v1'
    ].every((s) => status.capabilities?.includes(s))
  )
    throw new Error(
      'This version of Orca does not support native Codex handoffs. Update both hosts.'
    )
  return status.runtimeId
}

export async function review(fleet: Fleet, input: Selection) {
  if (!input || input.from === input.to || typeof input.untracked !== 'boolean')
    throw new Error('Choose two different hosts.')
  const [hosts, source, target] = await Promise.all([
    fleet.hosts(),
    fleet.connect(input.from),
    fleet.connect(input.to)
  ])
  const ids = await Promise.all([checkHost(source), checkHost(target)])
  if (ids[0] === ids[1])
    throw new Error('The source and destination point to the same Orca instance.')
  const [chats, projects, existing] = await Promise.all([
    sources(source),
    catalog(target),
    sessions(target)
  ])
  const row = chats.find((c) => c.chat.value === input.chat)
  const project = projects.find((p) => p.id === input.repo)
  if (!row || !project)
    throw new Error('Chat or destination project not found. Reload and try again.')
  sameLayout(row.members, normalizeMembers(project.paths))
  const cursor = await stopped(source, input.chat)
  const duplicate = existing.some((s) => s.sessionId === row.session.sessionId)
  const stage = new Stage(source, row.wt)
  const { changes, files } = await usingStages([stage], async () => {
    const changes = await snapshot(stage, row.members, input.untracked)
    return { changes, files: await changedNames(stage, changes) }
  })
  const ticket = randomUUID()
  const plan: Review = {
    ticket,
    name: 'handoff-' + ticket.slice(0, 10),
    from: hosts.find((h) => h.id === source.id)!.name,
    to: hosts.find((h) => h.id === target.id)!.name,
    source: row.wt.path,
    destination: project.path,
    chat: row.chat.label,
    duplicate,
    repos: changes.map(({ head, staged, unstaged, untracked }, i) => ({
      name: row.chat.repos[i],
      head,
      staged,
      unstaged,
      untracked,
      files: files[i]
    }))
  }
  return {
    plan,
    row,
    project,
    input: { ...input },
    changes,
    cursor,
    source,
    target,
    ids,
    expires: Date.now() + 5 * 60_000
  }
}
export type Prepared = Awaited<ReturnType<typeof review>>

export async function transfer(
  p: Prepared,
  prompt: string,
  report: (change: Progress) => void
): Promise<Receipt> {
  if (Date.now() > p.expires) throw new Error('Preview expired. Review the handoff again.')
  if (typeof prompt !== 'string' || prompt.length > 8000)
    throw new Error('The next task cannot exceed 8,000 characters.')
  const { plan, source, target, row, project, input } = p
  const { members, session } = row
  report({ message: 'Checking the source chat and Git state', value: 0.06 })
  const live = await Promise.all([checkHost(source), checkHost(target)])
  if (live.some((id, i) => p.ids[i] !== id))
    throw new Error('Orca restarted. Review the handoff again.')
  async function checkChat() {
    if ((await stopped(source, input.chat)) !== p.cursor)
      throw new Error('The source chat changed. Review the handoff again.')
  }
  await checkChat()
  const src = new Stage(source, row.wt)
  const stages = [src]
  let created = false
  try {
    return await usingStages(stages, async () => {
      const changes = await snapshot(src, members, input.untracked)
      assertUnchanged(p.changes, changes)
      const id = plan.duplicate ? randomUUID() : session.sessionId
      const log = prepareLog(await stageLog(src, session), session.sessionId, id)
      await checkChat()
      report({ message: 'Creating the destination workspace', value: 0.2 })
      const { worktree } = await target.call<{ worktree: Workspace }>('worktree.create', {
        repo: 'id:' + project.id,
        name: plan.name,
        setupDecision: 'skip',
        activate: false,
        noParent: true
      })
      created = true
      if (
        worktree.repoId !== project.id ||
        worktree.isMainWorktree ||
        worktree.path === project.path
      )
        throw new Error('Orca did not report a new checkout.')
      sameLayout(members, layout(worktree, project.paths))
      const dst = new Stage(target, worktree)
      stages.push(dst)
      const support = await target.call<{ supported: boolean }>('agentSession.createSupport', {
        worktree: 'id:' + worktree.id,
        agent: 'codex'
      })
      if (!support.supported) throw new Error('Codex is unavailable in the destination workspace.')
      const total = await syncGit(src, dst, members, plan.name, changes, (i) =>
        report({
          message: `Transferring ${row.chat.repos[i]} (${i + 1}/${members.length})`,
          value: 0.28 + (i * 0.4) / members.length
        })
      )
      report({ message: 'Verifying files at the destination', value: 0.73 })
      const check = await snapshot(dst, members, input.untracked)
      if (
        changes.some(
          (a, i) =>
            a.head !== check[i].head ||
            a.indexHash !== check[i].indexHash ||
            a.workHash !== check[i].workHash
        )
      )
        throw new Error('The destination differs from the source. The chat did not start.')
      assertUnchanged(changes, await snapshot(src, members, input.untracked))
      await checkChat()
      report({ message: 'Transferring the Codex transcript', value: 0.87 })
      await installLog(dst, session, id, log)
      // Remove transient files before the new agent can see them or run git add.
      await Promise.all(stages.map((s) => s.clean()))
      await checkChat()
      report({ message: 'Opening the native chat', value: 0.96 })
      const chat = await createChat(target, worktree.id, id, prompt)
      return {
        name: plan.name,
        host: plan.to,
        thread: id,
        session: chat,
        forked: plan.duplicate,
        hostId: target.id,
        workspaceId: worktree.id,
        ...(worktree.instanceId ? { instanceId: worktree.instanceId } : {}),
        repositories: members.length,
        bytes: log.length + total,
        sent: !!prompt.trim()
      }
    })
  } catch (e) {
    if (!created) throw e
    const reason = e instanceof Error ? e.message : 'Transfer failed.'
    throw new Error(
      reason +
        ' Check destination workspace ' +
        plan.name +
        ' before retrying. The source is unchanged.'
    )
  }
}
