import type { Runtime } from '@skowrons/orca-runtime-client'
import { posix } from 'node:path'
import type { Chat, Option } from './protocol.ts'
import type { Checkout } from './channel.ts'
import { normalizeMembers } from './git.ts'
import { sessions, rolloutInfo, type Session } from './codex.ts'

export type Repo = {
  id: string
  displayName: string
  path: string
  kind?: string
  connectionId?: string
}
type Project = { sourceRepoIds: string[]; members?: { kind: string; sourcePath?: string }[] }
export type Workspace = Checkout & {
  repoId: string
  displayName: string
  isArchived?: boolean
  isBare?: boolean
  isMainWorktree: boolean
  instanceId?: string
  taskFolderMembers?: { kind: string; relativePath: string }[]
}
export async function catalog(r: Runtime) {
  const [{ repos }, { projects }] = await Promise.all([
    r.call<{ repos: Repo[] }>('repo.list', {}),
    r.call<{ projects: Project[] }>('project.list', {})
  ])
  return repos
    .filter((repo) => !repo.connectionId)
    .map((repo) => {
      const project = projects.find((p) => p.sourceRepoIds?.includes(repo.id))
      const paths =
        repo.kind === 'folder'
          ? (project?.members ?? [])
              .filter((m) => m.kind === 'git')
              .map((m) => (m.sourcePath ? posix.relative(repo.path, m.sourcePath) : ''))
          : ['.']
      return { ...repo, paths }
    })
    .filter((repo) => repo.paths.length > 0)
}
export async function targets(r: Runtime): Promise<Option[]> {
  return (await catalog(r)).map((p) => ({ value: p.id, label: p.displayName + ' · ' + p.path }))
}
export function layout(wt: Workspace, paths: string[]) {
  const members = wt.taskFolderMembers
  if (members?.some((m) => m.kind !== 'git'))
    throw new Error('Some members of this task folder have no Git checkout.')
  return normalizeMembers(members?.length ? members.map((m) => m.relativePath) : paths)
}

export async function sources(r: Runtime) {
  const [repos, { worktrees }, rows] = await Promise.all([
    catalog(r),
    r.call<{ worktrees: Workspace[] }>('worktree.list', {}),
    sessions(r)
  ])
  const options: {
    chat: Chat
    session: Session
    wt: Workspace
    members: ReturnType<typeof layout>
  }[] = []
  for (const s of rows) {
    const ref = s.structuredSession
    if (!ref || !s.filePath) continue
    const wt = worktrees.find(
      (w) => w.id === ref.workspaceId && w.hostId === 'local' && !w.isArchived && !w.isBare
    )
    const repo = repos.find((v) => v.id === wt?.repoId)
    if (!wt || !repo) continue
    try {
      rolloutInfo(s)
      const members = layout(wt, repo.paths)
      const chat = {
        value: ref.sessionId,
        label: (s.title?.trim() || 'Codex').slice(0, 120),
        workspace: wt.displayName,
        project: repo.displayName,
        repos: members.map((m) => (m.path === '.' ? repo.displayName : m.name)),
        updated: s.updatedAt || 0
      }
      options.push({ chat, wt, members, session: s })
    } catch {
      /* Unsupported transcript type, or a folder with external members. */
    }
  }
  return options.sort((a, b) => b.chat.updated - a.chat.updated)
}
