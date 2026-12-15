export type Option = { value: string; label: string }
export type Chat = Option & { workspace: string; project: string; repos: string[]; updated: number }
export type Selection = { from: string; to: string; chat: string; repo: string; untracked: boolean }
export type Review = {
  ticket: string
  name: string
  from: string
  to: string
  source: string
  destination: string
  chat: string
  duplicate: boolean
  repos: {
    name: string
    head: string
    staged: number
    unstaged: number
    untracked: number
    files: string[]
  }[]
}
export type Receipt = {
  name: string
  host: string
  session: string
  thread: string
  forked: boolean
  repositories: number
  bytes: number
  sent: boolean
  hostId: string
  workspaceId: string
  instanceId?: string
}
export type Progress = { message: string; value: number }
export type Result<T> = { ok: true; value: T } | { ok: false; error: string }
export type Job =
  { state: 'running'; progress: Progress } | { state: 'done'; result: Result<Receipt> }

declare module 'orca' {
  interface PluginRequests {
    'handoff.hosts': { output: Result<Option[]> }
    'handoff.chats': { input: { host: string }; output: Result<Chat[]> }
    'handoff.projects': { input: { host: string }; output: Result<Option[]> }
    'handoff.review': { input: Selection; output: Result<Review> }
    'handoff.start': { input: { ticket: string; prompt: string }; output: Result<Job> }
    'handoff.status': { input: { ticket: string }; output: Result<Job> }
    'handoff.open': { input: { session: string }; output: Result<boolean> }
  }
}
